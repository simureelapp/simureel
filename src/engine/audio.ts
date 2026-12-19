import type {
  AudioMode,
  FilterTriggerMode,
  LoadedMusicTrack,
  ScaleType,
} from '../types/simulation';
import type {
  BladeBounceEvent,
  BladeClashEvent,
  BladeLevelUpEvent,
  BladeSliceEvent,
  BounceEvent,
  ShatterEvent,
} from './physics';

// MIDI note arrays spanning multiple octaves for rich ascending progressions
const SCALES: Record<ScaleType, number[]> = {
  'c-major-pentatonic': [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86, 88],
  'minor-pentatonic': [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84],
  'lofi-chill': [53, 57, 60, 64, 67, 69, 71, 72, 76, 79, 81, 84],
  'cyberpunk-synth': [50, 51, 55, 57, 58, 62, 63, 67, 69, 70, 74, 75, 79],
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export interface AudioEngineConfig {
  audioMode: AudioMode;
  scale: ScaleType;
  volume: number;
  muted: boolean;
  musicStartOffset: number;
  muffleFilterEnabled: boolean;
  baseMuffleFreq: number;
  clarityBurstDuration: number;
  filterTriggerMode: FilterTriggerMode;
  keepMusicSfx: boolean;
}

const CLEAR_FREQUENCY_HZ = 20000;
const MUFFLED_GAIN = 0.84;
const CLEAR_BURST_GAIN = 1.05;
const BYPASS_GAIN = 0.94;

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private synthBusGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private mediaStreamDest: MediaStreamAudioDestinationNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private keepAliveOsc: OscillatorNode | null = null;

  // Custom Music Reactive Pipeline
  private musicFilter: BiquadFilterNode | null = null;
  private musicGain: GainNode | null = null;
  private musicFadeGain: GainNode | null = null;
  private musicBuffer: AudioBuffer | null = null;
  private musicSource: AudioBufferSourceNode | null = null;
  private musicTrackInfo: LoadedMusicTrack | null = null;
  private musicIsPlaying = false;
  private musicStartedAtCtxTime = 0;
  private musicOffsetAtStart = 0;
  private musicPausedPosition: number | null = null;

  // Live config
  private audioMode: AudioMode = 'synth';
  private scale: ScaleType = 'c-major-pentatonic';
  private volume = 0.75;
  private muted = false;
  private musicStartOffset = 0;
  private muffleFilterEnabled = true;
  private baseMuffleFreq = 520;
  private clarityBurstDuration = 0.85;
  private filterTriggerMode: FilterTriggerMode = 'shatter';
  private keepMusicSfx = false;
  private noteStep = 0;
  private clarityHoldUntil = 0;
  private lastShatterSoundTime = 0;
  private shatterArpStep = 0;
  private lastBladeSliceTime = 0;
  private bladeSliceStep = 0;
  private lastBladeClashTime = 0;

  public setConfig(cfg: AudioEngineConfig): void {
    const prevMode = this.audioMode;
    const prevMuffleEnabled = this.muffleFilterEnabled;
    const prevBaseFreq = this.baseMuffleFreq;

    this.audioMode = cfg.audioMode;
    this.scale = cfg.scale;
    this.volume = Math.max(0, Math.min(1, cfg.volume));
    this.muted = cfg.muted;
    this.musicStartOffset = Math.max(0, cfg.musicStartOffset);
    this.muffleFilterEnabled = cfg.muffleFilterEnabled;
    this.baseMuffleFreq = Math.max(150, Math.min(1000, cfg.baseMuffleFreq));
    this.clarityBurstDuration = Math.max(0.15, Math.min(2.0, cfg.clarityBurstDuration));
    this.filterTriggerMode = cfg.filterTriggerMode;
    this.keepMusicSfx = cfg.keepMusicSfx;

    this.applyMasterGain();
    this.applySynthBusGate();

    if (prevMode === 'music' && this.audioMode !== 'music') {
      this.stopMusic();
    }

    if (
      this.ctx &&
      this.musicFilter &&
      this.musicGain &&
      (prevMuffleEnabled !== this.muffleFilterEnabled || prevBaseFreq !== this.baseMuffleFreq)
    ) {
      const now = this.ctx.currentTime;
      const targetFreq = this.muffleFilterEnabled ? this.baseMuffleFreq : CLEAR_FREQUENCY_HZ;
      const targetGain = this.muffleFilterEnabled ? MUFFLED_GAIN : BYPASS_GAIN;
      this.musicFilter.frequency.cancelScheduledValues(now);
      this.musicFilter.frequency.setTargetAtTime(targetFreq, now, 0.04);
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setTargetAtTime(targetGain, now, 0.04);
    }
  }

  public resetSequence(): void {
    this.noteStep = 0;
    this.clarityHoldUntil = 0;
    this.lastShatterSoundTime = 0;
    this.shatterArpStep = 0;
    this.lastBladeSliceTime = 0;
    this.bladeSliceStep = 0;
    this.lastBladeClashTime = 0;
  }

  public hasLoadedMusic(): boolean {
    return this.musicBuffer !== null;
  }

  public getLoadedMusicTrack(): LoadedMusicTrack | null {
    return this.musicTrackInfo;
  }

  public async ensureReady(): Promise<void> {
    if (!this.ctx) {
      this.initContext();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Ignore resume rejection if invoked without user gesture
      }
    }
  }

  public getMediaStream(): MediaStream | null {
    if (!this.ctx) {
      this.initContext();
    }
    return this.mediaStreamDest?.stream ?? null;
  }

  public async loadAudioFile(file: File): Promise<LoadedMusicTrack> {
    await this.ensureReady();
    if (!this.ctx) {
      throw new Error('Web Audio API is unavailable in this browser.');
    }

    const arrayBuffer = await file.arrayBuffer();
    const decoded = await this.ctx.decodeAudioData(arrayBuffer);

    this.stopMusic();
    this.musicBuffer = decoded;
    this.musicTrackInfo = {
      name: file.name,
      duration: decoded.duration,
    };
    this.musicPausedPosition = null;
    return this.musicTrackInfo;
  }

  public clearMusicTrack(): void {
    this.stopMusic();
    this.musicBuffer = null;
    this.musicTrackInfo = null;
    this.musicPausedPosition = null;
  }

  public startMusic(explicitOffset?: number): void {
    this.stopMusicSourceOnly();

    if (this.audioMode !== 'music' || !this.musicBuffer || !this.ctx || !this.musicFilter || !this.musicGain) {
      return;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const duration = this.musicBuffer.duration;
    if (duration <= 0.05) return;

    const maxOffset = Math.max(0, duration - 0.1);
    let rawOffset: number;
    if (explicitOffset !== undefined) {
      rawOffset = explicitOffset;
      this.musicPausedPosition = null;
    } else if (this.musicPausedPosition !== null) {
      rawOffset = this.musicPausedPosition;
      this.musicPausedPosition = null;
    } else {
      rawOffset = this.musicStartOffset;
    }

    const safeOffset = Math.max(0, Math.min(maxOffset, rawOffset));
    const loopStart = Math.max(0, Math.min(maxOffset, this.musicStartOffset));

    const source = this.ctx.createBufferSource();
    source.buffer = this.musicBuffer;
    source.loop = true;
    source.loopStart = loopStart;
    source.loopEnd = duration;
    source.connect(this.musicFilter);

    const now = this.ctx.currentTime;
    const restFreq = this.muffleFilterEnabled ? this.baseMuffleFreq : CLEAR_FREQUENCY_HZ;
    const restGain = this.muffleFilterEnabled ? MUFFLED_GAIN : BYPASS_GAIN;

    this.musicFilter.frequency.cancelScheduledValues(now);
    this.musicFilter.frequency.setValueAtTime(restFreq, now);
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setValueAtTime(restGain, now);
    this.resetMusicFade(now);

    source.start(now, safeOffset);

    this.musicSource = source;
    this.musicIsPlaying = true;
    this.musicStartedAtCtxTime = now;
    this.musicOffsetAtStart = safeOffset;
  }

  public restartMusicFromOffset(offsetSeconds?: number): void {
    this.musicPausedPosition = null;
    this.startMusic(offsetSeconds ?? this.musicStartOffset);
  }

  public pauseMusic(): void {
    if (this.musicIsPlaying && this.ctx && this.musicBuffer) {
      const elapsed = Math.max(0, this.ctx.currentTime - this.musicStartedAtCtxTime);
      const duration = this.musicBuffer.duration;
      const loopStart = Math.max(0, Math.min(duration - 0.1, this.musicStartOffset));
      const loopLen = Math.max(0.1, duration - loopStart);
      const pos = this.musicOffsetAtStart + elapsed;
      if (pos >= duration) {
        this.musicPausedPosition = loopStart + ((pos - loopStart) % loopLen);
      } else {
        this.musicPausedPosition = pos;
      }
    }
    this.stopMusicSourceOnly();
  }

  public stopMusic(): void {
    this.musicPausedPosition = null;
    this.stopMusicSourceOnly();
    if (this.ctx) {
      this.resetMusicFade(this.ctx.currentTime);
    }
  }

  public startMusicFadeOut(durationSeconds = 1.8): void {
    if (
      this.audioMode !== 'music' ||
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.musicFadeGain
    ) {
      return;
    }

    const dur = Math.max(0.15, durationSeconds);
    const now = this.ctx.currentTime;
    const param = this.musicFadeGain.gain;

    param.cancelScheduledValues(now);
    const startVal = Math.max(0.0001, Math.min(1, param.value || 1));

    // Smooth equal-power cosine-squared studio fade-out down to 0.0001
    const samples = 64;
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const progress = i / (samples - 1);
      const shaped = Math.cos(progress * Math.PI * 0.5);
      curve[i] = Math.max(0.0001, startVal * shaped * shaped);
    }
    param.setValueCurveAtTime(curve, now, dur);
  }

  private resetMusicFade(atTime: number): void {
    if (!this.musicFadeGain) return;
    this.musicFadeGain.gain.cancelScheduledValues(atTime);
    this.musicFadeGain.gain.setValueAtTime(1, atTime);
  }

  public triggerClarityBurst(holdForever = false): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.musicFilter ||
      !this.musicGain ||
      !this.muffleFilterEnabled
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const freqParam = this.musicFilter.frequency;
    const gainParam = this.musicGain.gain;

    const alreadyClear = now < this.clarityHoldUntil || freqParam.value >= 12000;

    freqParam.cancelScheduledValues(now);
    gainParam.cancelScheduledValues(now);

    if (holdForever) {
      this.clarityHoldUntil = Number.POSITIVE_INFINITY;
      const currentFreq = Math.max(
        100,
        Math.min(CLEAR_FREQUENCY_HZ, freqParam.value || this.baseMuffleFreq)
      );
      const currentGain = Math.max(0.01, gainParam.value || MUFFLED_GAIN);
      freqParam.setValueAtTime(currentFreq, now);
      gainParam.setValueAtTime(currentGain, now);
      freqParam.exponentialRampToValueAtTime(CLEAR_FREQUENCY_HZ, now + 0.04);
      gainParam.linearRampToValueAtTime(CLEAR_BURST_GAIN, now + 0.04);
      return;
    }

    const holdTime = Math.min(0.28, Math.max(0.12, this.clarityBurstDuration * 0.32));

    if (alreadyClear) {
      // Seamless continuous clarity extension while tunneling through multiple rings (zero clicks/ramps)
      const holdEnd = now + holdTime;
      const decayEnd = now + this.clarityBurstDuration;
      this.clarityHoldUntil = holdEnd;

      freqParam.setValueAtTime(CLEAR_FREQUENCY_HZ, now);
      freqParam.setValueAtTime(CLEAR_FREQUENCY_HZ, holdEnd);
      freqParam.exponentialRampToValueAtTime(Math.max(120, this.baseMuffleFreq), decayEnd);

      gainParam.setValueAtTime(CLEAR_BURST_GAIN, now);
      gainParam.setValueAtTime(CLEAR_BURST_GAIN, holdEnd);
      gainParam.linearRampToValueAtTime(MUFFLED_GAIN, decayEnd);
      return;
    }

    const currentFreq = Math.max(
      100,
      Math.min(CLEAR_FREQUENCY_HZ, freqParam.value || this.baseMuffleFreq)
    );
    const currentGain = Math.max(0.01, gainParam.value || MUFFLED_GAIN);

    freqParam.setValueAtTime(currentFreq, now);
    gainParam.setValueAtTime(currentGain, now);

    // Smooth 40ms Butterworth ramp to crystal-clear 20 kHz (zero resonant chirp)
    const attackEnd = now + 0.04;
    const holdEnd = attackEnd + holdTime;
    const decayEnd = attackEnd + this.clarityBurstDuration;
    this.clarityHoldUntil = holdEnd;

    freqParam.exponentialRampToValueAtTime(CLEAR_FREQUENCY_HZ, attackEnd);
    gainParam.linearRampToValueAtTime(CLEAR_BURST_GAIN, attackEnd);

    freqParam.setValueAtTime(CLEAR_FREQUENCY_HZ, holdEnd);
    freqParam.exponentialRampToValueAtTime(Math.max(120, this.baseMuffleFreq), decayEnd);
    gainParam.setValueAtTime(CLEAR_BURST_GAIN, holdEnd);
    gainParam.linearRampToValueAtTime(MUFFLED_GAIN, decayEnd);
  }

  private smoothMuffleAfterBounce(): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.musicFilter ||
      !this.musicGain ||
      !this.muffleFilterEnabled
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    // Only muffle back early if we were holding clarity during a shatter burst (not final escape)
    if (this.clarityHoldUntil === Number.POSITIVE_INFINITY || now >= this.clarityHoldUntil) {
      return;
    }
    this.clarityHoldUntil = now;
    const freqParam = this.musicFilter.frequency;
    const gainParam = this.musicGain.gain;
    freqParam.cancelScheduledValues(now);
    gainParam.cancelScheduledValues(now);
    const currentFreq = Math.max(120, Math.min(CLEAR_FREQUENCY_HZ, freqParam.value || CLEAR_FREQUENCY_HZ));
    const currentGain = Math.max(0.01, gainParam.value || CLEAR_BURST_GAIN);
    freqParam.setValueAtTime(currentFreq, now);
    freqParam.exponentialRampToValueAtTime(Math.max(120, this.baseMuffleFreq), now + 0.65);
    gainParam.setValueAtTime(currentGain, now);
    gainParam.linearRampToValueAtTime(MUFFLED_GAIN, now + 0.65);
  }

  private stopMusicSourceOnly(): void {
    if (this.musicSource) {
      try {
        this.musicSource.onended = null;
        this.musicSource.stop();
        this.musicSource.disconnect();
      } catch {
        // Ignore if already stopped
      }
      this.musicSource = null;
    }
    this.musicIsPlaying = false;
  }

  private initContext(): void {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 18;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.14;
    this.compressor = compressor;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.muted ? 0 : this.volume;
    this.masterGain = masterGain;

    // Dedicated synth/SFX gate bus: hard-muted (0) whenever Custom Music SFX is OFF
    const synthBusGain = ctx.createGain();
    synthBusGain.gain.value =
      this.audioMode === 'music' && !this.keepMusicSfx ? 0 : 1;
    this.synthBusGain = synthBusGain;

    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.88;
    this.dryGain = dryGain;

    // Procedural stereo shimmer reverb for synth voices
    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.28;
    this.reverbSend = reverbSend;

    const convolver = ctx.createConvolver();
    convolver.buffer = this.createReverbImpulse(ctx, 1.35, 2.8);

    const wetFilter = ctx.createBiquadFilter();
    wetFilter.type = 'lowpass';
    wetFilter.frequency.value = 4200;

    dryGain.connect(synthBusGain);
    reverbSend.connect(convolver);
    convolver.connect(wetFilter);
    wetFilter.connect(synthBusGain);
    synthBusGain.connect(masterGain);

    // Custom Music Reactive Low-Pass Filter Bus (flat Q=0.7 Butterworth -> zero chirp)
    const musicFilter = ctx.createBiquadFilter();
    musicFilter.type = 'lowpass';
    musicFilter.Q.value = 0.7;
    musicFilter.frequency.value = this.muffleFilterEnabled
      ? this.baseMuffleFreq
      : CLEAR_FREQUENCY_HZ;
    this.musicFilter = musicFilter;

    const musicGain = ctx.createGain();
    musicGain.gain.value = this.muffleFilterEnabled ? MUFFLED_GAIN : BYPASS_GAIN;
    this.musicGain = musicGain;

    const musicFadeGain = ctx.createGain();
    musicFadeGain.gain.value = 1;
    this.musicFadeGain = musicFadeGain;

    musicFilter.connect(musicGain);
    musicGain.connect(musicFadeGain);
    musicFadeGain.connect(masterGain);

    masterGain.connect(compressor);

    // CRITICAL FOR EXPORT: Route unified audio bus to BOTH live speakers AND MediaStreamDestination
    const mediaStreamDest = ctx.createMediaStreamDestination();
    this.mediaStreamDest = mediaStreamDest;
    compressor.connect(ctx.destination);
    compressor.connect(mediaStreamDest);

    // Silent keepalive so MediaRecorder always receives active audio frames
    const keepAliveOsc = ctx.createOscillator();
    const silentGain = ctx.createGain();
    silentGain.gain.value = 0.00001;
    keepAliveOsc.frequency.value = 20;
    keepAliveOsc.connect(silentGain);
    silentGain.connect(mediaStreamDest);
    keepAliveOsc.start();
    this.keepAliveOsc = keepAliveOsc;

    this.noiseBuffer = this.createNoiseBuffer(ctx, 0.25);
  }

  private applyMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted ? 0 : this.volume;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015);
  }

  private applySynthBusGate(): void {
    if (!this.ctx || !this.synthBusGain) return;
    const target = this.audioMode === 'music' && !this.keepMusicSfx ? 0 : 1;
    this.synthBusGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.01);
  }

  private createReverbImpulse(ctx: AudioContext, duration: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * env;
      }
    }
    return buffer;
  }

  private createNoiseBuffer(ctx: AudioContext, duration: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private playSubtleImpactThud(pan: number, intensity: number, isShatter: boolean): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.dryGain) return;
    const now = this.ctx.currentTime;

    const panner = this.ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-0.6, Math.min(0.6, pan)), now);
    panner.connect(this.dryGain);

    // Very soft, low-frequency subtle thud (zero high-pitched chimes or harsh pops)
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const startFreq = isShatter ? 132 : 104 + intensity * 18;
    const endFreq = isShatter ? 46 : 52;
    const duration = isShatter ? 0.085 : 0.055;

    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(220, now);

    const gain = this.ctx.createGain();
    // -12 dB quieter ultra-subtle thud so optional SFX never overpowers the music
    const peakGain = isShatter ? 0.028 : 0.011 + intensity * 0.008;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(panner);

    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  public playBounce(event: BounceEvent): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.dryGain || !this.reverbSend) {
      return;
    }

    if (this.audioMode === 'music') {
      if (this.filterTriggerMode === 'bounce') {
        this.triggerClarityBurst(false);
      } else {
        // When returning to solid-wall bounces after a tunneling burst, smoothly muffle back down
        this.smoothMuffleAfterBounce();
      }
      if (this.keepMusicSfx) {
        this.playSubtleImpactThud(event.pan, event.intensity, false);
      }
      return;
    }

    const now = this.ctx.currentTime;
    const notes = SCALES[this.scale];
    const progressRatio = event.totalRings > 0 ? event.escapedRings / event.totalRings : 0;

    const registerOffset = Math.floor(progressRatio * Math.max(1, notes.length - 6));
    const windowSize = Math.min(6, notes.length - registerOffset);
    const noteIdx = registerOffset + (this.noteStep % Math.max(1, windowSize));
    this.noteStep++;

    const freq = midiToFreq(notes[Math.min(notes.length - 1, noteIdx)]);
    const amp = 0.14 + event.intensity * 0.16;

    const panner = this.ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, event.pan)), now);
    panner.connect(this.dryGain);
    panner.connect(this.reverbSend);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(amp, now + 0.006);

    if (this.scale === 'cyberpunk-synth') {
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, now);
      osc2.frequency.setValueAtTime(freq * 1.005, now);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 4.2;
      filter.frequency.setValueAtTime(freq * 6, now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(180, freq * 1.2), now + 0.24);

      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(env);
      env.connect(panner);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.3);
      osc2.stop(now + 0.3);
    } else if (this.scale === 'lofi-chill') {
      const fundamental = this.ctx.createOscillator();
      const overtone = this.ctx.createOscillator();
      const overtoneGain = this.ctx.createGain();

      fundamental.type = 'sine';
      overtone.type = 'triangle';
      fundamental.frequency.setValueAtTime(freq, now);
      overtone.frequency.setValueAtTime(freq * 2, now);
      overtoneGain.gain.setValueAtTime(0.22, now);
      overtoneGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

      fundamental.connect(env);
      overtone.connect(overtoneGain);
      overtoneGain.connect(env);
      env.connect(panner);

      fundamental.start(now);
      overtone.start(now);
      fundamental.stop(now + 0.45);
      overtone.stop(now + 0.45);
    } else {
      const osc = this.ctx.createOscillator();
      const sub = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();

      osc.type = 'triangle';
      sub.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      sub.frequency.setValueAtTime(freq * 2, now);
      subGain.gain.setValueAtTime(0.16, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

      osc.connect(env);
      sub.connect(subGain);
      subGain.connect(env);
      env.connect(panner);

      osc.start(now);
      sub.start(now);
      osc.stop(now + 0.35);
      sub.stop(now + 0.35);
    }
  }

  public playShatter(event: ShatterEvent): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.dryGain || !this.reverbSend) {
      return;
    }

    if (this.audioMode === 'music') {
      // On final escape keep full 20kHz clarity during the 1.5s celebration!
      this.triggerClarityBurst(event.isFinal);
      if (this.keepMusicSfx) {
        this.playSubtleImpactThud(event.pan, 1, true);
      }
      return;
    }

    const now = this.ctx.currentTime;
    const notes = SCALES[this.scale];
    const sinceLast = now - this.lastShatterSoundTime;

    // Throttle rapid consecutive shatters (min 45ms) so Hyper-Rings tunneling plays a crisp ascending arpeggio
    if (!event.isFinal && sinceLast < 0.045) {
      return;
    }
    const isRapidTunnel = !event.isFinal && sinceLast < 0.22;
    this.lastShatterSoundTime = now;

    if (isRapidTunnel) {
      this.shatterArpStep++;
    } else {
      this.shatterArpStep = 0;
    }

    const panner = this.ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-0.7, Math.min(0.7, event.pan)), now);
    panner.connect(this.dryGain);
    panner.connect(this.reverbSend);

    if (isRapidTunnel) {
      // Crisp, clean ascending arpeggio bell note (zero clipping during 20-40 ring shred bursts)
      const noteIdx = this.shatterArpStep % notes.length;
      const octaveLift = this.shatterArpStep >= notes.length ? 12 : 0;
      const freq = midiToFreq(Math.min(96, notes[noteIdx] + octaveLift));

      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

      osc.connect(gain);
      gain.connect(panner);
      osc.start(now);
      osc.stop(now + 0.24);
      return;
    }

    const progress = event.totalRings > 1 ? event.ringIndex / (event.totalRings - 1) : 1;
    const rootIdx = Math.min(notes.length - 4, Math.floor(progress * (notes.length - 4)));

    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const bandpass = this.ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.setValueAtTime(2400 + progress * 2200, now);
      bandpass.Q.value = 1.6;

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.0001, now);
      noiseGain.gain.linearRampToValueAtTime(0.22, now + 0.004);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

      noise.connect(bandpass);
      bandpass.connect(noiseGain);
      noiseGain.connect(panner);

      noise.start(now);
      noise.stop(now + 0.13);
    }

    const chordOffsets = event.isFinal ? [0, 1, 2, 3, 4] : [0, 2, 3];
    chordOffsets.forEach((offset, idx) => {
      if (!this.ctx) return;
      const midi = notes[Math.min(notes.length - 1, rootIdx + offset)] + (event.isFinal ? 0 : 12);
      const freq = midiToFreq(midi);
      const start = now + idx * (event.isFinal ? 0.055 : 0.018);
      const duration = event.isFinal ? 1.15 : 0.45;

      const osc = this.ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(event.isFinal ? 0.16 : 0.11, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      osc.connect(gain);
      gain.connect(panner);

      osc.start(start);
      osc.stop(start + duration + 0.03);
    });
  }

  public playBladeBounce(event: BladeBounceEvent): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.dryGain || !this.reverbSend) {
      return;
    }

    if (this.audioMode === 'music') {
      if (this.filterTriggerMode === 'bounce') {
        this.triggerClarityBurst(false);
      } else {
        this.smoothMuffleAfterBounce();
      }
      if (this.keepMusicSfx) {
        this.playSubtleImpactThud(event.pan, event.intensity, false);
      }
      return;
    }

    const now = this.ctx.currentTime;
    const intensity = Math.max(0.25, Math.min(1, event.intensity));
    // Subtle pitch rise across deeper tiers so every layer feels alive
    const tierShift = 1 + Math.min(9, event.tierIndex) * 0.045;
    const fStart = 128 * tierShift;
    const fPeak = (245 + intensity * 38) * tierShift;
    const fRest = 176 * tierShift;

    const panner = this.ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-0.8, Math.min(0.8, event.pan)), now);
    panner.connect(this.dryGain);
    panner.connect(this.reverbSend);

    // Warm elastic trampoline "boing / twang" (pitch-bent sine + triangle body)
    const bodyOsc = this.ctx.createOscillator();
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(fStart, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(fPeak, now + 0.055);
    bodyOsc.frequency.exponentialRampToValueAtTime(fRest, now + 0.24);

    const twangOsc = this.ctx.createOscillator();
    twangOsc.type = 'triangle';
    twangOsc.frequency.setValueAtTime(fStart * 1.5, now);
    twangOsc.frequency.exponentialRampToValueAtTime(fPeak * 1.5, now + 0.05);
    twangOsc.frequency.exponentialRampToValueAtTime(fRest * 1.5, now + 0.2);

    const twangGain = this.ctx.createGain();
    twangGain.gain.setValueAtTime(0.32, now);
    twangGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(1250 + intensity * 550, now);
    filter.frequency.exponentialRampToValueAtTime(380, now + 0.24);

    const env = this.ctx.createGain();
    const peakGain = 0.16 + intensity * 0.13;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peakGain, now + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.27);

    bodyOsc.connect(filter);
    twangOsc.connect(twangGain);
    twangGain.connect(filter);
    filter.connect(env);
    env.connect(panner);

    bodyOsc.start(now);
    twangOsc.start(now);
    bodyOsc.stop(now + 0.29);
    twangOsc.stop(now + 0.29);
  }

  public playBladeSlice(event: BladeSliceEvent): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.dryGain || !this.reverbSend) {
      return;
    }

    if (this.audioMode === 'music') {
      this.triggerClarityBurst(event.isFinal);
      if (this.keepMusicSfx) {
        this.playSubtleImpactThud(event.pan, 1, true);
      }
      return;
    }

    const now = this.ctx.currentTime;
    const sinceLast = now - this.lastBladeSliceTime;

    // 45ms throttle on rapid multi-string bursts to keep audio crisp & clip-free
    if (!event.isFinal && sinceLast < 0.045) {
      return;
    }
    this.lastBladeSliceTime = now;

    if (sinceLast < 0.55) {
      this.bladeSliceStep++;
    } else {
      this.bladeSliceStep = event.tierIndex % 5;
    }

    const panner = this.ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-0.75, Math.min(0.75, event.pan)), now);
    panner.connect(this.dryGain);
    panner.connect(this.reverbSend);

    // 1. Ultra-short high-pass metallic "shing / snip" transient (30ms)
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(4400, now);
      hp.Q.value = 1.1;

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, now);
      nGain.gain.linearRampToValueAtTime(0.11, now + 0.003);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

      noise.connect(hp);
      hp.connect(nGain);
      nGain.connect(panner);
      noise.start(now);
      noise.stop(now + 0.038);
    }

    const snipOsc = this.ctx.createOscillator();
    snipOsc.type = 'sine';
    snipOsc.frequency.setValueAtTime(3200, now);
    snipOsc.frequency.exponentialRampToValueAtTime(5600, now + 0.026);
    const snipGain = this.ctx.createGain();
    snipGain.gain.setValueAtTime(0.0001, now);
    snipGain.gain.linearRampToValueAtTime(0.045, now + 0.003);
    snipGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
    snipOsc.connect(snipGain);
    snipGain.connect(panner);
    snipOsc.start(now);
    snipOsc.stop(now + 0.034);

    // 2. Clean crystal harp / marimba note stepping up the pentatonic scale
    const notes = SCALES[this.scale];
    const noteIdx = this.bladeSliceStep % notes.length;
    const octaveLift = this.bladeSliceStep >= notes.length ? 12 : 0;
    const midi = Math.min(96, notes[noteIdx] + octaveLift);
    const freq = midiToFreq(midi);

    const harpOsc = this.ctx.createOscillator();
    harpOsc.type = 'sine';
    harpOsc.frequency.setValueAtTime(freq, now);

    const overtoneOsc = this.ctx.createOscillator();
    overtoneOsc.type = 'triangle';
    overtoneOsc.frequency.setValueAtTime(freq * 2, now);

    const overtoneGain = this.ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.18, now);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.11);

    const harpEnv = this.ctx.createGain();
    harpEnv.gain.setValueAtTime(0.0001, now);
    harpEnv.gain.linearRampToValueAtTime(0.16, now + 0.005);
    harpEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    harpOsc.connect(harpEnv);
    overtoneOsc.connect(overtoneGain);
    overtoneGain.connect(harpEnv);
    harpEnv.connect(panner);

    harpOsc.start(now);
    overtoneOsc.start(now);
    harpOsc.stop(now + 0.36);
    overtoneOsc.stop(now + 0.36);

    // 3. Final Victory Chime: warm resonant major-9th resolution chord
    if (event.isFinal) {
      const victoryMidis = [60, 64, 67, 71, 74, 84]; // Cmaj9 + octave shimmer
      victoryMidis.forEach((vMidi, idx) => {
        if (!this.ctx) return;
        const start = now + 0.04 + idx * 0.055;
        const vFreq = midiToFreq(vMidi);
        const dur = 1.65;

        const vOsc = this.ctx.createOscillator();
        vOsc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        vOsc.frequency.setValueAtTime(vFreq, start);

        const vGain = this.ctx.createGain();
        vGain.gain.setValueAtTime(0.0001, start);
        vGain.gain.linearRampToValueAtTime(idx === 0 ? 0.14 : 0.1, start + 0.014);
        vGain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

        vOsc.connect(vGain);
        vGain.connect(panner);
        vOsc.start(start);
        vOsc.stop(start + dur + 0.04);
      });
    }
  }

  public playBladeLevelUp(event: BladeLevelUpEvent): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.dryGain || !this.reverbSend) {
      return;
    }

    if (this.audioMode === 'music') {
      this.triggerClarityBurst(false);
      return;
    }

    const now = this.ctx.currentTime;
    const panner = this.ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-0.5, Math.min(0.5, event.pan)), now);
    panner.connect(this.dryGain);
    panner.connect(this.reverbSend);

    // Shimmering 3-note ascending major-9th synth chime (root, 5th, 9th)
    const rootMidi = Math.min(76, 62 + Math.min(8, event.level - 2) * 2);
    const intervals = [0, 7, 14];
    intervals.forEach((semi, idx) => {
      if (!this.ctx) return;
      const start = now + idx * 0.048;
      const freq = midiToFreq(rootMidi + semi);
      const dur = 0.72;

      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      const bell = this.ctx.createOscillator();
      bell.type = 'triangle';
      bell.frequency.setValueAtTime(freq * 2, start);

      const bellGain = this.ctx.createGain();
      bellGain.gain.setValueAtTime(0.2, start);
      bellGain.gain.exponentialRampToValueAtTime(0.0008, start + 0.24);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.14, start + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(env);
      bell.connect(bellGain);
      bellGain.connect(env);
      env.connect(panner);

      osc.start(start);
      bell.start(start);
      osc.stop(start + dur + 0.03);
      bell.stop(start + dur + 0.03);
    });
  }

  public playBladeClash(event: BladeClashEvent): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.dryGain || !this.reverbSend) {
      return;
    }

    if (this.audioMode === 'music') {
      if (this.keepMusicSfx) {
        this.playSubtleImpactThud(event.pan, event.intensity, false);
      }
      return;
    }

    const now = this.ctx.currentTime;
    // 160ms cooldown so triple mid-air clashes stay responsive with zero clipping
    if (now - this.lastBladeClashTime < 0.16) {
      return;
    }
    this.lastBladeClashTime = now;

    const intensity = Math.max(0.4, Math.min(1, event.intensity));
    const panner = this.ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-0.8, Math.min(0.8, event.pan)), now);
    panner.connect(this.dryGain);
    panner.connect(this.reverbSend);

    // 1. Crisp high-pass metallic clash scrape transient (36ms)
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(5600, now);
      hp.Q.value = 1.4;

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, now);
      nGain.gain.linearRampToValueAtTime(0.11 * intensity, now + 0.003);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);

      noise.connect(hp);
      hp.connect(nGain);
      nGain.connect(panner);
      noise.start(now);
      noise.stop(now + 0.044);
    }

    // 2. Shimmering inharmonic steel-sword ring partials
    const partials = [
      { freq: 2180, amp: 0.085, dur: 0.24 },
      { freq: 3410, amp: 0.06, dur: 0.19 },
      { freq: 4920, amp: 0.04, dur: 0.14 },
    ];
    for (const p of partials) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, now);
      osc.frequency.exponentialRampToValueAtTime(p.freq * 0.985, now + p.dur);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(p.amp * intensity, now + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + p.dur);

      osc.connect(gain);
      gain.connect(panner);
      osc.start(now);
      osc.stop(now + p.dur + 0.02);
    }
  }

  public dispose(): void {
    this.stopMusic();
    try {
      this.keepAliveOsc?.stop();
      this.keepAliveOsc?.disconnect();
    } catch {
      // Ignore already stopped
    }
    this.keepAliveOsc = null;
    this.musicFilter?.disconnect();
    this.musicGain?.disconnect();
    this.musicFadeGain?.disconnect();
    this.synthBusGain?.disconnect();
    this.compressor?.disconnect();
    this.masterGain?.disconnect();
    this.dryGain?.disconnect();
    this.reverbSend?.disconnect();
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close();
    }
    this.ctx = null;
    this.mediaStreamDest = null;
    this.musicFilter = null;
    this.musicGain = null;
    this.musicFadeGain = null;
    this.synthBusGain = null;
    this.musicBuffer = null;
  }
}

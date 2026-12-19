import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { PreviewStage } from './components/PreviewStage';
import { ProModal } from './components/ProModal';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { AudioEngine, type AudioEngineConfig } from './engine/audio';
import { PhysicsEngine, type SimulationStats } from './engine/physics';
import {
  detectBestRecordingFormat,
  triggerDownload,
  VideoRecorder,
} from './engine/recorder';
import { CanvasRenderer } from './engine/renderer';
import {
  BLADE_STRINGS_PER_TIER,
  DEFAULT_CONFIG,
  FREE_MAX_BLADE_TIERS,
  FREE_MAX_HYPER_RINGS,
  PRESETS,
  type BallSkinConfig,
  type ExportQuality,
  type LoadedMusicTrack,
  type PresetId,
  type SimulationConfig,
} from './types/simulation';
import {
  fetchServerEntitlement,
  type ProFeatureReason,
} from './utils/pro';

function generateRandomSeed(): number {
  return Math.floor(1000 + Math.random() * 9000);
}

function toAudioConfig(cfg: SimulationConfig): AudioEngineConfig {
  return {
    audioMode: cfg.audioMode,
    scale: cfg.scale,
    volume: cfg.volume,
    muted: cfg.muted,
    musicStartOffset: cfg.musicStartOffset,
    muffleFilterEnabled: cfg.muffleFilterEnabled,
    baseMuffleFreq: cfg.baseMuffleFreq,
    clarityBurstDuration: cfg.clarityBurstDuration,
    filterTriggerMode: cfg.filterTriggerMode,
    keepMusicSfx: cfg.keepMusicSfx,
  };
}

export function App() {
  const [config, setConfig] = useState<SimulationConfig>(DEFAULT_CONFIG);
  const [activePreset, setActivePreset] = useState<PresetId | null>(null);
  const [exportQuality, setExportQuality] = useState<ExportQuality>('720p');
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [loadedMusic, setLoadedMusic] = useState<LoadedMusicTrack | null>(null);
  const [isDecodingAudio, setIsDecodingAudio] = useState<boolean>(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  // SimuReel Pro server-signed entitlement state (verified via HttpOnly cookie, never plain localStorage)
  const [isPro, setIsPro] = useState<boolean>(false);
  const [savedLicenseKey, setSavedLicenseKey] = useState<string | null>(null);
  const [proModalOpen, setProModalOpen] = useState<boolean>(false);
  const [proModalReason, setProModalReason] = useState<ProFeatureReason>('general');

  const [stats, setStats] = useState<SimulationStats>({
    escapedRings: 0,
    totalRings:
      DEFAULT_CONFIG.simulationMode === 'blade-strings'
        ? DEFAULT_CONFIG.bladeTiers * DEFAULT_CONFIG.stringsPerTier
        : DEFAULT_CONFIG.ringCount,
    bounceCount: 0,
    elapsedTime: 0,
    escapedAll: false,
    completed: false,
    winnerName: null,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const configRef = useRef<SimulationConfig>(config);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const isRecordingRef = useRef<boolean>(isRecording);
  const isProRef = useRef<boolean>(isPro);
  const exportQualityRef = useRef<ExportQuality>(exportQuality);
  const recordStartMsRef = useRef<number>(0);
  const recFrameCountRef = useRef<number>(0);
  const recLastFrameMsRef = useRef<number>(0);
  const recMaxFrameMsRef = useRef<number>(0);
  const recDropFramesRef = useRef<number>(0);
  const toastTimeoutRef = useRef<number | null>(null);

  const engineRef = useRef<PhysicsEngine | null>(null);
  const rendererRef = useRef<CanvasRenderer | null>(null);
  const audioRef = useRef<AudioEngine | null>(null);
  const recorderRef = useRef<VideoRecorder | null>(null);

  const exportFormatLabel = useMemo(() => {
    const fmt = detectBestRecordingFormat();
    return fmt.extension.toUpperCase();
  }, []);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  useEffect(() => {
    isProRef.current = isPro;
  }, [isPro]);

  useEffect(() => {
    exportQualityRef.current = exportQuality;
  }, [exportQuality]);

  // Verify cryptographically signed server entitlement on load (never increments Gumroad uses)
  useEffect(() => {
    let cancelled = false;
    void fetchServerEntitlement().then((entitlement) => {
      if (cancelled) return;
      isProRef.current = entitlement.active;
      setIsPro(entitlement.active);
      setSavedLicenseKey(entitlement.keyHint);
      if (entitlement.active) {
        exportQualityRef.current = '1080p';
        setExportQuality('1080p');
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const showToast = useCallback((message: string) => {
    setExportMessage(message);
    if (toastTimeoutRef.current !== null) {
      window.clearTimeout(toastTimeoutRef.current);
    }
    toastTimeoutRef.current = window.setTimeout(() => {
      setExportMessage(null);
      toastTimeoutRef.current = null;
    }, 6500);
  }, []);

  const openProModal = useCallback((reason: ProFeatureReason = 'general') => {
    setProModalReason(reason);
    setProModalOpen(true);
  }, []);

  const handleProActivated = useCallback(
    (licenseKey: string) => {
      isProRef.current = true;
      setIsPro(true);
      setSavedLicenseKey(licenseKey);
      exportQualityRef.current = '1080p';
      setExportQuality('1080p');
      showToast('SimuReel Pro unlocked!');
    },
    [showToast]
  );

  const handleSelectExportQuality = useCallback(
    (nextQuality: ExportQuality) => {
      if (nextQuality === '1080p' && !isProRef.current) {
        openProModal('hd-export');
        return;
      }
      exportQualityRef.current = nextQuality;
      setExportQuality(nextQuality);
    },
    [openProModal]
  );

  const stopRecordingAndDownload = useCallback(async () => {
    const recorder = recorderRef.current;
    if (!recorder || !isRecordingRef.current) return;

    const wallSec = Math.max(0.1, (performance.now() - recordStartMsRef.current) / 1000);
    const simSec = Math.max(0.1, engineRef.current?.elapsedTime ?? wallSec);
    const ratio = wallSec / simSec;
    const avgFps = recFrameCountRef.current / wallSec;
    const maxFrameMs = recMaxFrameMsRef.current;
    const dropFrames = recDropFramesRef.current;

    const canvas = canvasRef.current;
    if (canvas) {
      canvas.dataset.avgFps = avgFps.toFixed(1);
      canvas.dataset.wallSec = wallSec.toFixed(2);
      canvas.dataset.simSec = simSec.toFixed(2);
      canvas.dataset.wallSimRatio = ratio.toFixed(3);
      canvas.dataset.maxFrameMs = maxFrameMs.toFixed(1);
      canvas.dataset.dropFrames = String(dropFrames);
    }
    console.info(
      `[SimuReel Perf] wall=${wallSec.toFixed(2)}s sim=${simSec.toFixed(2)}s ratio=${ratio.toFixed(3)} avgFps=${avgFps.toFixed(1)} maxFrame=${maxFrameMs.toFixed(1)}ms drops(>34ms)=${dropFrames}`
    );

    isRecordingRef.current = false;
    setIsRecording(false);
    setRecordingSeconds(0);

    const result = await recorder.stop();
    if (result) {
      triggerDownload(result);
      showToast(`Exported ${result.filename} (${avgFps.toFixed(0)} FPS • ${ratio.toFixed(2)}×)`);
    } else {
      showToast('Recording stopped (no video data captured)');
    }
  }, [showToast]);

  // Initialize engines once and clean up cleanly on unmount
  useEffect(() => {
    const audio = new AudioEngine();
    audio.setConfig(toAudioConfig(configRef.current));
    audioRef.current = audio;

    const renderer = new CanvasRenderer();
    rendererRef.current = renderer;

    const recorder = new VideoRecorder();
    recorderRef.current = recorder;

    const engine = new PhysicsEngine(configRef.current, {
      onBounce: (event) => {
        audio.playBounce(event);
      },
      onShatter: (event) => {
        audio.playShatter(event);
      },
      onBladeBounce: (event) => {
        audio.playBladeBounce(event);
      },
      onBladeSlice: (event) => {
        audio.playBladeSlice(event);
      },
      onBladeLevelUp: (event) => {
        audio.playBladeLevelUp(event);
      },
      onBladeClash: (event) => {
        audio.playBladeClash(event);
      },
      onOutroFadeStart: (fadeDuration) => {
        audio.startMusicFadeOut(fadeDuration);
      },
      onEscapeHoldComplete: () => {
        if (isRecordingRef.current) {
          void stopRecordingAndDownload();
        }
        audio.stopMusic();
        isPlayingRef.current = false;
        setIsPlaying(false);
      },
    });
    engineRef.current = engine;

    const unlockAudio = () => {
      void audio.ensureReady();
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });

    let rafId = 0;
    let lastTimestamp = performance.now();
    let hudAccumulator = 0;
    let wasEscaped = false;

    const tick = (now: number) => {
      const rawFrameMs = now - lastTimestamp;
      const dt = Math.min(rawFrameMs / 1000, 0.05);
      lastTimestamp = now;

      if (isRecordingRef.current) {
        recFrameCountRef.current += 1;
        if (recLastFrameMsRef.current > 0) {
          const frameMs = now - recLastFrameMsRef.current;
          if (frameMs > recMaxFrameMsRef.current) {
            recMaxFrameMsRef.current = frameMs;
          }
          if (frameMs > 34) {
            recDropFramesRef.current += 1;
          }
        }
        recLastFrameMsRef.current = now;
      }

      if (isPlayingRef.current) {
        engine.update(dt);
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        const activeCfg = configRef.current;
        const renderCfg =
          !isProRef.current && (!activeCfg.showWatermark || !activeCfg.showOutroCta)
            ? { ...activeCfg, showWatermark: true, showOutroCta: true }
            : activeCfg;
        renderer.render(ctx, engine, renderCfg);
      }

      // Decouple React HUD re-renders from the exact victory transition frame & throttle while recording
      const justTriggeredVictory = engine.escapedAll && !wasEscaped;
      wasEscaped = engine.escapedAll;

      hudAccumulator += dt;
      const hudInterval = isRecordingRef.current ? 0.22 : 0.08;
      if (hudAccumulator >= hudInterval && !justTriggeredVictory) {
        hudAccumulator = 0;
        setStats(engine.getStats());
        if (isRecordingRef.current) {
          setRecordingSeconds((performance.now() - recordStartMsRef.current) / 1000);
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      if (toastTimeoutRef.current !== null) {
        window.clearTimeout(toastTimeoutRef.current);
      }
      recorder.abort();
      audio.dispose();
    };
  }, [stopRecordingAndDownload]);

  // Keep AudioEngine synced whenever audio settings change
  useEffect(() => {
    audioRef.current?.setConfig({
      audioMode: config.audioMode,
      scale: config.scale,
      volume: config.volume,
      muted: config.muted,
      musicStartOffset: config.musicStartOffset,
      muffleFilterEnabled: config.muffleFilterEnabled,
      baseMuffleFreq: config.baseMuffleFreq,
      clarityBurstDuration: config.clarityBurstDuration,
      filterTriggerMode: config.filterTriggerMode,
      keepMusicSfx: config.keepMusicSfx,
    });
  }, [
    config.audioMode,
    config.scale,
    config.volume,
    config.muted,
    config.musicStartOffset,
    config.muffleFilterEnabled,
    config.baseMuffleFreq,
    config.clarityBurstDuration,
    config.filterTriggerMode,
    config.keepMusicSfx,
  ]);

  const handleUpdateConfig = useCallback(
    <K extends keyof SimulationConfig>(key: K, value: SimulationConfig[K]) => {
      if (
        (key === 'showWatermark' || key === 'showOutroCta') &&
        value === false &&
        !isProRef.current
      ) {
        openProModal('watermark');
        return;
      }

      let resolvedValue = value;
      if (
        key === 'ringCount' &&
        configRef.current.simulationMode === 'hyper-rings' &&
        !isProRef.current &&
        (value as number) > FREE_MAX_HYPER_RINGS
      ) {
        openProModal('hyper-rings-cap');
        if (configRef.current.ringCount >= FREE_MAX_HYPER_RINGS) {
          return;
        }
        resolvedValue = FREE_MAX_HYPER_RINGS as SimulationConfig[K];
      }

      if (
        key === 'bladeCount' &&
        !isProRef.current &&
        (value as number) > 1
      ) {
        openProModal((value as number) === 3 ? 'blade-royale' : 'blade-race');
        return;
      }

      if (
        key === 'bladeTiers' &&
        !isProRef.current &&
        (value as number) > FREE_MAX_BLADE_TIERS
      ) {
        openProModal('blade-tiers-cap');
        if (configRef.current.bladeTiers >= FREE_MAX_BLADE_TIERS) {
          return;
        }
        resolvedValue = FREE_MAX_BLADE_TIERS as SimulationConfig[K];
      }

      if (
        key === 'stringsPerTier' &&
        !isProRef.current &&
        (value as number) > BLADE_STRINGS_PER_TIER
      ) {
        openProModal('blade-tiers-cap');
        if (configRef.current.stringsPerTier >= BLADE_STRINGS_PER_TIER) {
          return;
        }
        resolvedValue = BLADE_STRINGS_PER_TIER as SimulationConfig[K];
      }

      void audioRef.current?.ensureReady();

      setConfig((prev) => {
        const next = { ...prev, [key]: resolvedValue };

        // Smart defaults when toggling between 1 Blade (Solo), 2 Blades (Race), and 3 Blades (Battle Royale)
        if (key === 'bladeCount') {
          if (resolvedValue === 3) {
            next.bladePalette = 'cyber-frost';
            next.bladeTiers = 9;
            next.stringsPerTier = 10;
            next.trailLength = 9;
            next.gravity = 1480;
            next.hookText = 'GOLD vs. PURPLE vs. GREEN — Who cuts #{strings}? ⚔️';
          } else if (resolvedValue === 2) {
            next.bladePalette = 'inferno-race';
            next.bladeTiers = 6;
            next.stringsPerTier = 10;
            next.trailLength = 9;
            next.gravity = 1480;
            next.hookText = 'CYAN vs. RED — Who cuts string #{strings}? ⚔️';
          } else {
            next.bladePalette = 'neon-classic';
            next.stringsPerTier = BLADE_STRINGS_PER_TIER;
            next.gravity = 1320;
            if (!isProRef.current) {
              next.bladeTiers = Math.min(FREE_MAX_BLADE_TIERS, next.bladeTiers);
            }
            next.hookText = 'Can the blade cut all {strings} strings? ⚔️';
          }
        }

        // Smart defaults when switching between Classic, Hyper-Rings, and Blade vs. Strings
        if (key === 'simulationMode') {
          if (resolvedValue === 'blade-strings') {
            next.bladeCount = isProRef.current ? prev.bladeCount : 1;
            next.bladeTiers = isProRef.current
              ? Math.max(FREE_MAX_BLADE_TIERS, prev.bladeTiers)
              : FREE_MAX_BLADE_TIERS;
            next.stringsPerTier =
              next.bladeCount >= 2 ? 10 : BLADE_STRINGS_PER_TIER;
            next.gravity = next.bladeCount >= 2 ? 1480 : 1320;
            next.bounciness = 1.0;
            next.outroDuration = 6.0;
            next.showCenterCounter = true;
            next.centerCounterMode = 'remaining-rings';
            next.audioMode = 'synth';
            next.hookText =
              next.bladeCount === 3
                ? 'GOLD vs. PURPLE vs. GREEN — Who cuts #{strings}? ⚔️'
                : next.bladeCount === 2
                  ? 'CYAN vs. RED — Who cuts string #{strings}? ⚔️'
                  : 'Can the blade cut all {strings} strings? ⚔️';
            audioRef.current?.stopMusic();
          } else if (resolvedValue === 'hyper-rings') {
            if (isProRef.current) {
              if (next.ringCount < 50) next.ringCount = 300;
              next.gapSize = 48;
            } else {
              next.ringCount = FREE_MAX_HYPER_RINGS;
              next.gapSize = 44;
            }
            next.showCenterCounter = true;
            next.centerCounterMode = 'remaining-rings';
            if (prev.simulationMode === 'blade-strings') {
              next.hookText = 'Can it shred {rings} rings? 🔊';
            }
          } else {
            if (next.ringCount > 30) next.ringCount = 12;
            next.gapSize = 54;
            if (prev.simulationMode === 'blade-strings') {
              next.hookText = 'Will it destroy {rings} rings?';
            }
          }
        }

        configRef.current = next;
        const engine = engineRef.current;
        const audio = audioRef.current;

        if (audio) {
          audio.setConfig(toAudioConfig(next));
        }

        if (engine) {
          if (
            key === 'simulationMode' ||
            key === 'ringCount' ||
            key === 'bladeCount' ||
            key === 'bladeTiers' ||
            key === 'stringsPerTier' ||
            key === 'seed' ||
            key === 'ballCount'
          ) {
            engine.reset(next);
            audio?.resetSequence();
            if (next.audioMode === 'music' && isPlayingRef.current) {
              audio?.restartMusicFromOffset(next.musicStartOffset);
            }
            setStats(engine.getStats());
          } else {
            engine.syncLiveConfig(next);
          }
        }

        if (key === 'audioMode') {
          if (value === 'music') {
            if (prev.outroDuration <= 2.0) {
              next.outroDuration = 5.5;
              engine?.syncLiveConfig(next);
            }
            if (isPlayingRef.current && audio?.hasLoadedMusic()) {
              audio.restartMusicFromOffset(next.musicStartOffset);
            }
          } else if (value === 'synth') {
            if (prev.outroDuration === 5.5) {
              next.outroDuration = 2.0;
              engine?.syncLiveConfig(next);
            }
            audio?.stopMusic();
          }
        } else if (
          key === 'musicStartOffset' &&
          next.audioMode === 'music' &&
          isPlayingRef.current &&
          audio?.hasLoadedMusic()
        ) {
          audio.restartMusicFromOffset(value as number);
        }

        return next;
      });

      if (
        key !== 'volume' &&
        key !== 'muted' &&
        key !== 'audioMode' &&
        key !== 'musicStartOffset' &&
        key !== 'muffleFilterEnabled' &&
        key !== 'baseMuffleFreq' &&
        key !== 'clarityBurstDuration' &&
        key !== 'filterTriggerMode' &&
        key !== 'keepMusicSfx'
      ) {
        setActivePreset(null);
      }
    },
    [openProModal]
  );

  const handleUpdateBall = useCallback(
    (index: number, patch: Partial<BallSkinConfig>) => {
      void audioRef.current?.ensureReady();

      setConfig((prev) => {
        const nextBalls = prev.balls.map((ball, i) =>
          i === index ? { ...ball, ...patch } : ball
        );
        const next: SimulationConfig = { ...prev, balls: nextBalls };
        configRef.current = next;
        engineRef.current?.syncLiveConfig(next);
        return next;
      });
    },
    []
  );

  const handleUploadAudio = useCallback(
    async (file: File) => {
      if (!isProRef.current) {
        openProModal('custom-music');
        return;
      }

      const audio = audioRef.current;
      if (!audio) return;

      setIsDecodingAudio(true);
      setAudioError(null);
      try {
        const track = await audio.loadAudioFile(file);
        setLoadedMusic(track);
        setConfig((prev) => {
          const next: SimulationConfig = {
            ...prev,
            audioMode: 'music',
            musicStartOffset: 0,
            outroDuration: prev.outroDuration <= 2.0 ? 5.5 : prev.outroDuration,
          };
          configRef.current = next;
          audio.setConfig(toAudioConfig(next));
          engineRef.current?.syncLiveConfig(next);
          if (isPlayingRef.current && !engineRef.current?.completed) {
            audio.restartMusicFromOffset(0);
          }
          return next;
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to decode audio file.';
        setAudioError(msg);
      } finally {
        setIsDecodingAudio(false);
      }
    },
    [openProModal]
  );

  const handleClearAudio = useCallback(() => {
    audioRef.current?.clearMusicTrack();
    setLoadedMusic(null);
    setAudioError(null);
    setConfig((prev) => {
      const next = { ...prev, musicStartOffset: 0 };
      configRef.current = next;
      return next;
    });
  }, []);

  const handleApplyPreset = useCallback(
    (presetId: PresetId) => {
      const preset = PRESETS.find((p) => p.id === presetId);
      if (!preset) return;

      if (preset.proRequired && !isProRef.current) {
        const reason: ProFeatureReason =
          preset.id === 'blade-royale-90'
            ? 'blade-royale'
            : preset.id === 'blade-race-80'
              ? 'blade-race'
              : preset.id === 'blade-strings'
                ? 'blade-tiers-cap'
                : 'hyper-rings-cap';
        openProModal(reason);
        return;
      }

      void audioRef.current?.ensureReady();

      setConfig((prev) => {
        const next: SimulationConfig = {
          ...prev,
          ...preset.config,
        };
        configRef.current = next;
        engineRef.current?.reset(next);
        audioRef.current?.resetSequence();
        if (next.audioMode === 'music' && audioRef.current?.hasLoadedMusic()) {
          audioRef.current.restartMusicFromOffset(next.musicStartOffset);
        }
        if (engineRef.current) {
          setStats(engineRef.current.getStats());
        }
        return next;
      });
      setActivePreset(presetId);
      isPlayingRef.current = true;
      setIsPlaying(true);
    },
    [openProModal]
  );

  const handleTogglePlay = useCallback(() => {
    if (isRecordingRef.current) return;
    void audioRef.current?.ensureReady();

    const engine = engineRef.current;
    const audio = audioRef.current;
    const cfg = configRef.current;

    if (isPlayingRef.current) {
      audio?.pauseMusic();
      isPlayingRef.current = false;
      setIsPlaying(false);
    } else {
      if (engine?.completed) {
        engine.reset(cfg);
        audio?.resetSequence();
        setStats(engine.getStats());
        if (cfg.audioMode === 'music') {
          audio?.restartMusicFromOffset(cfg.musicStartOffset);
        }
      } else if (cfg.audioMode === 'music') {
        audio?.startMusic();
      }
      isPlayingRef.current = true;
      setIsPlaying(true);
    }
  }, []);

  const handleReset = useCallback(() => {
    if (isRecordingRef.current) return;
    void audioRef.current?.ensureReady();

    const engine = engineRef.current;
    const audio = audioRef.current;
    const cfg = configRef.current;
    if (engine) {
      engine.reset(cfg);
      audio?.resetSequence();
      setStats(engine.getStats());
    }
    if (cfg.audioMode === 'music') {
      audio?.restartMusicFromOffset(cfg.musicStartOffset);
    }
    isPlayingRef.current = true;
    setIsPlaying(true);
  }, []);

  const handleRandomizeSeed = useCallback(() => {
    if (isRecordingRef.current) return;
    void audioRef.current?.ensureReady();

    const newSeed = generateRandomSeed();
    setConfig((prev) => {
      const next = { ...prev, seed: newSeed };
      configRef.current = next;
      engineRef.current?.reset(next);
      audioRef.current?.resetSequence();
      if (next.audioMode === 'music') {
        audioRef.current?.restartMusicFromOffset(next.musicStartOffset);
      }
      if (engineRef.current) {
        setStats(engineRef.current.getStats());
      }
      return next;
    });
    isPlayingRef.current = true;
    setIsPlaying(true);
  }, []);

  const handleStartRecord = useCallback(async () => {
    const canvas = canvasRef.current;
    const engine = engineRef.current;
    const renderer = rendererRef.current;
    const audio = audioRef.current;
    const recorder = recorderRef.current;
    if (!canvas || !engine || !renderer || !audio || !recorder) return;

    await audio.ensureReady();
    const cfg = configRef.current;
    const isProUser = isProRef.current;
    const effectiveQuality: ExportQuality = isProUser ? exportQualityRef.current : '720p';
    const clampedRingCount =
      !isProUser && cfg.simulationMode === 'hyper-rings'
        ? Math.min(cfg.ringCount, FREE_MAX_HYPER_RINGS)
        : cfg.ringCount;
    const clampedBladeTiers =
      !isProUser && cfg.simulationMode === 'blade-strings'
        ? Math.min(cfg.bladeTiers, FREE_MAX_BLADE_TIERS)
        : cfg.bladeTiers;
    const clampedStringsPerTier =
      !isProUser && cfg.simulationMode === 'blade-strings'
        ? Math.min(cfg.stringsPerTier, BLADE_STRINGS_PER_TIER)
        : cfg.stringsPerTier;
    const clampedBladeCount: 1 | 2 | 3 = !isProUser ? 1 : cfg.bladeCount;
    const exportCfg = !isProUser
      ? {
          ...cfg,
          ringCount: clampedRingCount,
          bladeCount: clampedBladeCount,
          bladeTiers: clampedBladeTiers,
          stringsPerTier: clampedStringsPerTier,
          showWatermark: true,
          showOutroCta: true,
        }
      : cfg;
    audio.setConfig(toAudioConfig(exportCfg));
    audio.resetSequence();

    engine.reset(exportCfg);
    setStats(engine.getStats());

    const ctx = canvas.getContext('2d');
    if (ctx) {
      renderer.render(ctx, engine, exportCfg);
    }

    try {
      const audioStream = audio.getMediaStream();
      recorder.start(canvas, audioStream, effectiveQuality, (result) => {
        isRecordingRef.current = false;
        setIsRecording(false);
        setRecordingSeconds(0);
        if (result) {
          triggerDownload(result);
          showToast(`Exported ${result.filename}`);
        }
      });

      if (exportCfg.audioMode === 'music') {
        audio.restartMusicFromOffset(exportCfg.musicStartOffset);
      }

      recordStartMsRef.current = performance.now();
      recFrameCountRef.current = 0;
      recLastFrameMsRef.current = 0;
      recMaxFrameMsRef.current = 0;
      recDropFramesRef.current = 0;
      isRecordingRef.current = true;
      setIsRecording(true);
      setRecordingSeconds(0);
      setExportMessage(null);
      isPlayingRef.current = true;
      setIsPlaying(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to start video recording';
      showToast(message);
    }
  }, [showToast]);

  // Keyboard shortcuts (Space = Play/Pause, R = Reset, S = Randomize)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (proModalOpen) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.code === 'Space') {
        event.preventDefault();
        handleTogglePlay();
      } else if (event.key === 'r' || event.key === 'R') {
        event.preventDefault();
        handleReset();
      } else if (event.key === 's' || event.key === 'S') {
        event.preventDefault();
        handleRandomizeSeed();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRandomizeSeed, handleReset, handleTogglePlay, proModalOpen]);

  const effectiveExportQuality: ExportQuality = isPro ? exportQuality : '720p';

  return (
    <div className="h-[100dvh] w-screen flex flex-col bg-[#09090b] text-zinc-100 overflow-hidden">
      <TopBar
        isRecording={isRecording}
        recordingSeconds={recordingSeconds}
        exportMessage={exportMessage}
        exportFormatLabel={exportFormatLabel}
        exportQuality={effectiveExportQuality}
        isPro={isPro}
        onSelectExportQuality={handleSelectExportQuality}
        onOpenPro={() => openProModal('general')}
        onStartRecord={() => void handleStartRecord()}
        onStopRecord={() => void stopRecordingAndDownload()}
      />

      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        <Sidebar
          config={config}
          activePreset={activePreset}
          disabled={isRecording}
          isPro={isPro}
          loadedMusic={loadedMusic}
          isDecodingAudio={isDecodingAudio}
          audioError={audioError}
          onRequirePro={openProModal}
          onUpdateConfig={handleUpdateConfig}
          onUpdateBall={handleUpdateBall}
          onApplyPreset={handleApplyPreset}
          onUploadAudio={(file) => void handleUploadAudio(file)}
          onClearAudio={handleClearAudio}
        />

        <PreviewStage
          canvasRef={canvasRef}
          stats={stats}
          isPlaying={isPlaying}
          isRecording={isRecording}
          exportQuality={effectiveExportQuality}
          simulationMode={config.simulationMode}
          seed={config.seed}
          onTogglePlay={handleTogglePlay}
          onReset={handleReset}
          onRandomizeSeed={handleRandomizeSeed}
        />
      </div>

      <ProModal
        open={proModalOpen}
        isPro={isPro}
        savedKey={savedLicenseKey}
        reason={proModalReason}
        onClose={() => setProModalOpen(false)}
        onActivated={handleProActivated}
      />
      <Analytics />
    </div>
  );
}

export default App;

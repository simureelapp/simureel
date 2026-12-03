import {
  BLADE_STRINGS_PER_TIER,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  DEFAULT_BALL_SKINS,
  getBladeTierColor,
  getRingColor,
  type BallSkinType,
  type SimulationConfig,
} from '../types/simulation';

export const CENTER_X = CANVAS_WIDTH / 2;
export const CENTER_Y = Math.round(CANVAS_HEIGHT * 0.515); // 989px — leaves clean room for top hook text
export const BLADE_LEFT_X = 48;
export const BLADE_RIGHT_X = CANVAS_WIDTH - 48; // 1032px
export const DEFAULT_OUTRO_DURATION = 2.0; // seconds after final ring breaks
const OUTRO_BURST_INTERVAL = 1.2; // periodic celebratory spark bursts during outro
const BLADE_FIRST_STRING_Y = 720;
const BLADE_STRING_SPACING = 24;
const BLADE_TIER_GAP = 56;
const BLADE_BASE_LENGTH = 172;

const FIXED_DT = 1 / 240;
const MAX_FRAME_DT = 0.05;
const MAX_SPEED = 2350;
const MIN_BOUNCE_SPEED = 320;
const BOUNCE_SOUND_COOLDOWN = 0.036; // seconds
const MAX_HYPER_PARTICLES = 250;
const MAX_CLASSIC_PARTICLES = 600;
const HYPER_INNER_RADIUS = 110;
const HYPER_RING_GROWTH = 1.038; // ~3.8% radial step -> crisp separated CD grooves & big 15-50 ring highway bursts

export interface Ring {
  id: number;
  radius: number;
  thickness: number;
  angle: number; // center angle of the gap in radians
  angularVelocity: number; // rad/s
  baseSpeedFactor: number;
  direction: 1 | -1;
  gapAngle: number; // radians
  color: string;
  glowColor: string;
  hue: number;
  broken: boolean;
  flash: number; // 0..1 bounce impact highlight
}

export interface TrailPoint {
  x: number;
  y: number;
  radius: number;
}

export interface Ball {
  id: number;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string; // assigned neon color (solid fill, glow, border, trail)
  skinType: BallSkinType;
  emoji: string;
  imageDataUrl: string | null;
  trail: TrailPoint[];
  hitFlash: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  kind: 'spark' | 'shard' | 'confetti';
  rotation: number;
  vRot: number;
  length: number;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
  lineWidth: number;
}

export interface BounceEvent {
  bounceCount: number;
  escapedRings: number;
  totalRings: number;
  pan: number; // -1..1
  intensity: number; // 0..1
  ringHue: number;
}

export interface ShatterEvent {
  ringIndex: number;
  escapedRings: number;
  totalRings: number;
  pan: number;
  isFinal: boolean;
  ringHue: number;
}

export interface ElasticString {
  id: number;
  tierIndex: number;
  indexInTier: number;
  y: number;
  color: string;
  glowColor: string;
  hue: number;
  bendY: number;
  bendVel: number;
  bendX: number;
  cut: boolean;
  cutX: number;
  cutTime: number;
  leftWhipY: number;
  rightWhipY: number;
  leftWhipVel: number;
  rightWhipVel: number;
  flash: number;
}

export interface BladeTrailSample {
  tipX: number;
  tipY: number;
  baseX: number;
  baseY: number;
  color: string;
}

export interface NeonBlade {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number; // radians; 0 = right, +PI/2 = straight down
  angularVelocity: number; // rad/s
  baseLength: number;
  length: number;
  level: number;
  color: string;
  glowColor: string;
  hue: number;
  hitFlash: number;
  levelUpPulse: number;
  trail: BladeTrailSample[];
}

export interface LevelUpBanner {
  level: number;
  color: string;
  timer: number;
  maxTimer: number;
}

export interface BladeBounceEvent {
  pan: number;
  intensity: number;
  stringHue: number;
  tierIndex: number;
  remainingStrings: number;
  totalStrings: number;
}

export interface BladeSliceEvent {
  stringIndex: number;
  cutStrings: number;
  totalStrings: number;
  tierIndex: number;
  pan: number;
  isFinal: boolean;
  stringHue: number;
  comboCount: number;
}

export interface BladeLevelUpEvent {
  level: number;
  tierIndex: number;
  pan: number;
  color: string;
}

export interface PhysicsCallbacks {
  onBounce?: (event: BounceEvent) => void;
  onShatter?: (event: ShatterEvent) => void;
  onBladeBounce?: (event: BladeBounceEvent) => void;
  onBladeSlice?: (event: BladeSliceEvent) => void;
  onBladeLevelUp?: (event: BladeLevelUpEvent) => void;
  onOutroFadeStart?: (fadeDurationSeconds: number) => void;
  onEscapeHoldComplete?: () => void;
}

export interface SimulationStats {
  escapedRings: number;
  totalRings: number;
  bounceCount: number;
  elapsedTime: number;
  escapedAll: boolean;
  completed: boolean;
  winnerName: string | null;
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeAngle(angle: number): number {
  const twoPi = Math.PI * 2;
  let a = angle % twoPi;
  if (a < 0) a += twoPi;
  return a;
}

function shortestAngleDiff(a: number, b: number): number {
  const twoPi = Math.PI * 2;
  let diff = (a - b) % twoPi;
  if (diff > Math.PI) diff -= twoPi;
  if (diff < -Math.PI) diff += twoPi;
  return diff;
}

export class PhysicsEngine {
  public rings: Ring[] = [];
  public balls: Ball[] = [];
  public elasticStrings: ElasticString[] = [];
  public blade: NeonBlade | null = null;
  public particles: Particle[] = [];
  public shockwaves: Shockwave[] = [];
  public activeRingIndex = 0;
  public activeStringIndex = 0;
  public cutStringsCount = 0;
  public bounceCount = 0;
  public elapsedTime = 0;
  public escapedAll = false;
  public escapeHoldTimer = 0;
  public completed = false;
  public winner: Ball | null = null;
  public screenShake = 0;
  public counterValue = 0;
  public counterPop = 0;
  public cameraScale = 1;
  public targetCameraScale = 1;
  public cameraY = 0;
  public targetCameraY = 0;
  public levelUpBanner: LevelUpBanner | null = null;

  private config: SimulationConfig;
  private callbacks: PhysicsCallbacks;
  private rng: () => number;
  private accumulator = 0;
  private trailTimer = 0;
  private bounceAudioCooldown = 0;
  private bladeBounceCooldown = 0;
  private bladeSliceCombo = 0;
  private timeSinceLastBladeSlice = 0;
  private completionNotified = false;
  private counterFloat = 0;
  private clarityCountdownTimeLeft = 0;
  private clarityCountdownRate = 0;
  private outroBurstTimer = 0;
  private outroFadeTriggered = false;
  private timeSinceLastShatter = 0;

  constructor(config: SimulationConfig, callbacks: PhysicsCallbacks = {}) {
    this.config = { ...config, balls: config.balls.map((b) => ({ ...b })) };
    this.callbacks = callbacks;
    this.rng = createMulberry32(config.seed);
    this.reset(config);
  }

  public setCallbacks(callbacks: PhysicsCallbacks): void {
    this.callbacks = callbacks;
  }

  public syncLiveConfig(nextConfig: SimulationConfig): void {
    const prev = this.config;
    this.config = { ...nextConfig, balls: nextConfig.balls.map((b) => ({ ...b })) };

    // Live-sync ball skins, labels, colors, and trail lengths without resetting run
    for (let i = 0; i < this.balls.length; i++) {
      const ball = this.balls[i];
      const skin = nextConfig.balls[i] ?? DEFAULT_BALL_SKINS[i % DEFAULT_BALL_SKINS.length];
      ball.name = skin.name;
      ball.color = skin.color;
      ball.skinType = skin.skinType;
      ball.emoji = skin.emoji;
      ball.imageDataUrl = skin.imageDataUrl;

      if (nextConfig.trailLength < ball.trail.length) {
        ball.trail = ball.trail.slice(ball.trail.length - nextConfig.trailLength);
      }
      if (!nextConfig.growOnBounce && prev.ballSize !== nextConfig.ballSize) {
        ball.radius = nextConfig.ballSize;
      }
    }

    const gapRad = (nextConfig.gapSize * Math.PI) / 180;
    const isHyper = nextConfig.simulationMode === 'hyper-rings';
    for (let i = 0; i < this.rings.length; i++) {
      const ring = this.rings[i];
      const rc = getRingColor(nextConfig.colorTheme, i, this.rings.length, isHyper);
      ring.color = rc.stroke;
      ring.glowColor = rc.glow;
      ring.hue = rc.hue;
      ring.gapAngle = gapRad;
      ring.angularVelocity = ring.baseSpeedFactor * nextConfig.rotationSpeed * ring.direction;
    }

    // Live-sync Blade vs. Strings tier colors & trail length
    if (nextConfig.simulationMode === 'blade-strings' && this.elasticStrings.length > 0) {
      const totalTiers = Math.max(1, Math.min(10, Math.round(nextConfig.bladeTiers)));
      for (const s of this.elasticStrings) {
        const tc = getBladeTierColor(nextConfig.colorTheme, s.tierIndex, totalTiers);
        s.color = tc.stroke;
        s.glowColor = tc.glow;
        s.hue = tc.hue;
      }
      if (this.blade) {
        const activeTier = Math.min(totalTiers - 1, Math.max(0, this.blade.level - 1));
        const tc = getBladeTierColor(nextConfig.colorTheme, activeTier, totalTiers);
        this.blade.color = tc.stroke;
        this.blade.glowColor = tc.glow;
        this.blade.hue = tc.hue;
        if (nextConfig.trailLength < this.blade.trail.length) {
          this.blade.trail = this.blade.trail.slice(this.blade.trail.length - nextConfig.trailLength);
        }
      }
    }

    // Live-sync center counter mode or custom starting value
    if (
      prev.centerCounterMode !== nextConfig.centerCounterMode ||
      prev.customCountdownStart !== nextConfig.customCountdownStart
    ) {
      const remainingItems =
        nextConfig.simulationMode === 'blade-strings'
          ? Math.max(0, this.elasticStrings.length - this.cutStringsCount)
          : Math.max(0, this.rings.length - this.activeRingIndex);
      this.counterFloat =
        nextConfig.centerCounterMode === 'remaining-rings'
          ? remainingItems
          : Math.max(0, Math.round(nextConfig.customCountdownStart));
      this.counterValue = Math.round(this.counterFloat);
      this.clarityCountdownTimeLeft = 0;
      this.clarityCountdownRate = 0;
      this.counterPop = 0.65;
    }
  }

  public reset(nextConfig?: SimulationConfig): void {
    if (nextConfig) {
      this.config = { ...nextConfig, balls: nextConfig.balls.map((b) => ({ ...b })) };
    }
    const cfg = this.config;
    this.rng = createMulberry32(cfg.seed);

    this.particles = [];
    this.shockwaves = [];
    this.activeRingIndex = 0;
    this.activeStringIndex = 0;
    this.cutStringsCount = 0;
    this.bounceCount = 0;
    this.elapsedTime = 0;
    this.escapedAll = false;
    this.escapeHoldTimer = 0;
    this.completed = false;
    this.winner = null;
    this.completionNotified = false;
    this.accumulator = 0;
    this.trailTimer = 0;
    this.bounceAudioCooldown = 0;
    this.bladeBounceCooldown = 0;
    this.bladeSliceCombo = 0;
    this.timeSinceLastBladeSlice = 0;
    this.screenShake = 0;
    this.levelUpBanner = null;
    this.outroBurstTimer = 0;
    this.outroFadeTriggered = false;
    this.timeSinceLastShatter = 0;
    this.clarityCountdownTimeLeft = 0;
    this.clarityCountdownRate = 0;
    this.counterPop = 0;

    if (cfg.simulationMode === 'blade-strings') {
      this.rings = [];
      this.balls = [];
      this.cameraScale = 1;
      this.targetCameraScale = 1;
      this.elasticStrings = this.buildElasticStrings(cfg);
      this.blade = this.createInitialBlade(cfg);
      this.cameraY = 0;
      this.targetCameraY = 0;
      this.counterFloat =
        cfg.centerCounterMode === 'remaining-rings'
          ? this.elasticStrings.length
          : Math.max(0, Math.round(cfg.customCountdownStart));
      this.counterValue = Math.round(this.counterFloat);
      return;
    }

    this.elasticStrings = [];
    this.blade = null;
    this.cameraY = 0;
    this.targetCameraY = 0;
    this.rings = this.buildRings(cfg);
    this.cameraScale = this.computeTargetCameraScale(cfg, 0);
    this.targetCameraScale = this.cameraScale;
    this.balls = this.createInitialBalls(cfg, this.rings[0]);
    this.counterFloat =
      cfg.centerCounterMode === 'remaining-rings'
        ? this.rings.length
        : Math.max(0, Math.round(cfg.customCountdownStart));
    this.counterValue = Math.round(this.counterFloat);
  }

  public getStats(): SimulationStats {
    const isBlade = this.config.simulationMode === 'blade-strings';
    return {
      escapedRings: isBlade ? this.cutStringsCount : this.activeRingIndex,
      totalRings: isBlade ? this.elasticStrings.length : this.rings.length,
      bounceCount: this.bounceCount,
      elapsedTime: this.elapsedTime,
      escapedAll: this.escapedAll,
      completed: this.completed,
      winnerName: this.winner ? this.winner.name : null,
    };
  }

  private computeTargetCameraScale(cfg: SimulationConfig, activeIdx: number): number {
    if (cfg.simulationMode !== 'hyper-rings' || this.rings.length === 0) {
      return 1;
    }
    const clampedIdx = Math.min(activeIdx, this.rings.length - 1);
    const activeRadius = this.rings[clampedIdx].radius;
    const remaining = Math.max(0, this.rings.length - activeIdx);
    // Keep innermost active ring framed at ~210px screen radius (showing ~40+ crisp CD rings),
    // smoothly expanding up to ~385px over the final 25 rings for a dramatic finale!
    const finaleT = remaining < 25 ? 1 - remaining / 25 : 0;
    const desiredActiveScreenR = 210 + finaleT * 175;
    return desiredActiveScreenR / Math.max(1, activeRadius);
  }

  private buildRings(cfg: SimulationConfig): Ring[] {
    const gapRad = (cfg.gapSize * Math.PI) / 180;
    const basePhase = this.rng() * Math.PI * 2;
    const rings: Ring[] = [];

    if (cfg.simulationMode === 'hyper-rings') {
      const count = Math.max(50, Math.min(500, Math.round(cfg.ringCount)));
      let radius = HYPER_INNER_RADIUS;

      // Rigid "Spinning CD" with ONE aligned wide pie-slice highway radiating straight outward.
      // All rings rotate at the exact same angular velocity, with a tiny organic ±0.05 rad (±3°)
      // soundwave jitter along the highway edge while keeping the corridor wide open.
      const sharedSpeedFactor = 0.92;
      const sharedDirection: 1 | -1 = 1;

      for (let i = 0; i < count; i++) {
        // Crisp thin stroke (~1.25% of radius -> ~2.6px–4.5px on screen with clear dark gaps)
        const thickness = Math.max(2.2, radius * 0.0125);
        const organicJitter = (this.rng() - 0.5) * 0.1; // ±0.05 radians (±2.86°)
        const startAngle = normalizeAngle(basePhase + organicJitter);
        const rc = getRingColor(cfg.colorTheme, i, count, true);

        rings.push({
          id: i,
          radius,
          thickness,
          angle: startAngle,
          angularVelocity: sharedSpeedFactor * cfg.rotationSpeed * sharedDirection,
          baseSpeedFactor: sharedSpeedFactor,
          direction: sharedDirection,
          gapAngle: gapRad,
          color: rc.stroke,
          glowColor: rc.glow,
          hue: rc.hue,
          broken: false,
          flash: 0,
        });

        radius *= HYPER_RING_GROWTH;
      }

      return rings;
    }

    const count = Math.max(3, Math.min(30, Math.round(cfg.ringCount)));
    const minRadius = count > 20 ? 92 : count > 14 ? 105 : 118;
    const maxRadius = 472;
    const step = count > 1 ? (maxRadius - minRadius) / (count - 1) : 0;
    const thickness = Math.max(6.5, Math.min(13, step * 0.34 || 12));

    for (let i = 0; i < count; i++) {
      const t = count > 1 ? i / (count - 1) : 0;
      const radius = minRadius + i * step;
      const direction: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const harmonicVariation = 0.16 * Math.sin(i * 1.35 + basePhase);
      const baseSpeedFactor = 0.72 + (1 - t) * 0.52 + harmonicVariation;
      const startAngle = normalizeAngle(
        basePhase + i * 0.62 + (this.rng() - 0.5) * 0.55
      );
      const rc = getRingColor(cfg.colorTheme, i, count);

      rings.push({
        id: i,
        radius,
        thickness,
        angle: startAngle,
        angularVelocity: baseSpeedFactor * cfg.rotationSpeed * direction,
        baseSpeedFactor,
        direction,
        gapAngle: gapRad,
        color: rc.stroke,
        glowColor: rc.glow,
        hue: rc.hue,
        broken: false,
        flash: 0,
      });
    }

    return rings;
  }

  private createInitialBalls(cfg: SimulationConfig, innerRing?: Ring): Ball[] {
    const count = Math.max(1, Math.min(4, Math.round(cfg.ballCount)));
    const innerLimit = innerRing ? innerRing.radius - innerRing.thickness * 0.5 : 112;
    const isHyper = cfg.simulationMode === 'hyper-rings';
    const worldScale = isHyper ? 1 / Math.max(1e-9, this.cameraScale) : 1;
    const radius = isHyper
      ? Math.max(11, Math.min(26, cfg.ballSize * 0.9)) * worldScale
      : cfg.ballSize;
    const balls: Ball[] = [];

    if (count === 1) {
      const skin = cfg.balls[0] ?? DEFAULT_BALL_SKINS[0];
      const launchSign = this.rng() < 0.5 ? -1 : 1;
      const angle =
        launchSign > 0
          ? -0.45 + (this.rng() - 0.5) * 0.5
          : Math.PI + 0.45 + (this.rng() - 0.5) * 0.5;
      const initialSpeed = (340 + this.rng() * 140) * worldScale;
      const jitterX = (this.rng() - 0.5) * 18 * worldScale;
      const jitterY = (-16 + (this.rng() - 0.5) * 16) * worldScale;

      balls.push({
        id: 0,
        name: skin.name,
        x: CENTER_X + jitterX,
        y: CENTER_Y + jitterY,
        vx: Math.cos(angle) * initialSpeed,
        vy: Math.sin(angle) * initialSpeed,
        radius,
        color: skin.color,
        skinType: skin.skinType,
        emoji: skin.emoji,
        imageDataUrl: skin.imageDataUrl,
        trail: [],
        hitFlash: 0,
      });
      return balls;
    }

    // Multi-ball spawn: symmetrically distributed inside innermost ring with seeded offsets
    const maxSafeOrbit = Math.max(8, innerLimit - radius - 8);
    const idealOrbit = radius * (count === 2 ? 1.25 : 1.55);
    const spawnOrbit = Math.min(maxSafeOrbit, idealOrbit);
    const baseSpawnAngle = this.rng() * Math.PI * 2;

    for (let i = 0; i < count; i++) {
      const skin = cfg.balls[i] ?? DEFAULT_BALL_SKINS[i % DEFAULT_BALL_SKINS.length];
      const slotAngle = baseSpawnAngle + (i / count) * Math.PI * 2;
      const posX = CENTER_X + Math.cos(slotAngle) * spawnOrbit;
      const posY = CENTER_Y + Math.sin(slotAngle) * spawnOrbit;

      // Launch each ball outward/tangentially with slight seeded variation so they race independently
      const launchAngle = slotAngle + 0.55 + (this.rng() - 0.5) * 0.65;
      const initialSpeed = (350 + this.rng() * 150) * worldScale;

      balls.push({
        id: i,
        name: skin.name,
        x: posX,
        y: posY,
        vx: Math.cos(launchAngle) * initialSpeed,
        vy: Math.sin(launchAngle) * initialSpeed,
        radius,
        color: skin.color,
        skinType: skin.skinType,
        emoji: skin.emoji,
        imageDataUrl: skin.imageDataUrl,
        trail: [],
        hitFlash: 0,
      });
    }

    return balls;
  }

  public update(rawDt: number): void {
    const dt = Math.min(Math.max(rawDt, 0), MAX_FRAME_DT);
    this.accumulator += dt;

    let steps = 0;
    const maxSubsteps = 16;

    while (this.accumulator >= FIXED_DT && steps < maxSubsteps) {
      this.stepPhysics(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps++;
    }

    // Record per-ball or blade motion trail at ~120Hz cadence
    this.trailTimer += dt;
    if (this.trailTimer >= 1 / 120) {
      this.trailTimer = 0;
      if (this.config.simulationMode === 'blade-strings' && this.blade) {
        const maxTrail = Math.max(0, Math.min(36, this.config.trailLength));
        if (maxTrail > 0) {
          const b = this.blade;
          const cos = Math.cos(b.angle);
          const sin = Math.sin(b.angle);
          b.trail.push({
            tipX: b.x + cos * (b.length * 0.56),
            tipY: b.y + sin * (b.length * 0.56),
            baseX: b.x - cos * (b.length * 0.14),
            baseY: b.y - sin * (b.length * 0.14),
            color: b.color,
          });
          while (b.trail.length > maxTrail) {
            b.trail.shift();
          }
        } else if (this.blade.trail.length > 0) {
          this.blade.trail.length = 0;
        }
      } else {
        for (const ball of this.balls) {
          if (this.config.trailLength > 0) {
            ball.trail.push({
              x: ball.x,
              y: ball.y,
              radius: ball.radius,
            });
            while (ball.trail.length > this.config.trailLength) {
              ball.trail.shift();
            }
          } else if (ball.trail.length > 0) {
            ball.trail.length = 0;
          }
        }
      }
    }

    this.updateEffects(dt);
  }

  private buildElasticStrings(cfg: SimulationConfig): ElasticString[] {
    const tiers = Math.max(1, Math.min(10, Math.round(cfg.bladeTiers || 6)));
    const perTier = Math.max(4, Math.min(12, Math.round(cfg.stringsPerTier || BLADE_STRINGS_PER_TIER)));
    const strings: ElasticString[] = [];
    let y = BLADE_FIRST_STRING_Y;
    let id = 0;

    for (let t = 0; t < tiers; t++) {
      const tc = getBladeTierColor(cfg.colorTheme, t, tiers);
      for (let i = 0; i < perTier; i++) {
        strings.push({
          id: id++,
          tierIndex: t,
          indexInTier: i,
          y,
          color: tc.stroke,
          glowColor: tc.glow,
          hue: tc.hue,
          bendY: 0,
          bendVel: 0,
          bendX: CENTER_X,
          cut: false,
          cutX: CENTER_X,
          cutTime: 0,
          leftWhipY: 0,
          rightWhipY: 0,
          leftWhipVel: 0,
          rightWhipVel: 0,
          flash: 0,
        });
        y += BLADE_STRING_SPACING;
      }
      y += BLADE_TIER_GAP;
    }

    return strings;
  }

  private createInitialBlade(cfg: SimulationConfig): NeonBlade {
    const tiers = Math.max(1, Math.min(10, Math.round(cfg.bladeTiers || 6)));
    const tc = getBladeTierColor(cfg.colorTheme, 0, tiers);
    const dir = this.rng() < 0.5 ? -1 : 1;
    return {
      x: CENTER_X + (this.rng() - 0.5) * 140,
      y: 430,
      vx: dir * (130 + this.rng() * 120),
      vy: 90,
      angle: Math.PI * 0.5 + dir * (0.55 + this.rng() * 0.65),
      angularVelocity: -dir * (3.6 + this.rng() * 2.4),
      baseLength: BLADE_BASE_LENGTH,
      length: BLADE_BASE_LENGTH,
      level: 1,
      color: tc.stroke,
      glowColor: tc.glow,
      hue: tc.hue,
      hitFlash: 0,
      levelUpPulse: 0,
      trail: [],
    };
  }

  private stepBladeStringsPhysics(dt: number): void {
    const blade = this.blade;
    if (!blade) return;

    if (!this.completed) {
      this.elapsedTime += dt;
    }
    if (!this.escapedAll) {
      this.timeSinceLastBladeSlice += dt;
    }
    if (this.bladeBounceCooldown > 0) {
      this.bladeBounceCooldown = Math.max(0, this.bladeBounceCooldown - dt);
    }
    if (blade.hitFlash > 0) {
      blade.hitFlash = Math.max(0, blade.hitFlash - dt * 6);
    }
    if (blade.levelUpPulse > 0) {
      blade.levelUpPulse = Math.max(0, blade.levelUpPulse - dt * 1.8);
    }
    if (this.levelUpBanner) {
      this.levelUpBanner.timer -= dt;
      if (this.levelUpBanner.timer <= 0) {
        this.levelUpBanner = null;
      }
    }

    // 1. Update elastic string harmonic oscillators & severed whip recoil
    const stiffness = 220;
    const damping = 10.5;
    for (let i = 0; i < this.elasticStrings.length; i++) {
      const s = this.elasticStrings[i];
      if (s.flash > 0) {
        s.flash = Math.max(0, s.flash - dt * 5.2);
      }
      if (s.cut) {
        if (s.cutTime < 0.7) {
          s.cutTime += dt;
          s.leftWhipVel += (-180 * s.leftWhipY - 9 * s.leftWhipVel) * dt;
          s.rightWhipVel += (-180 * s.rightWhipY - 9 * s.rightWhipVel) * dt;
          s.leftWhipY += s.leftWhipVel * dt;
          s.rightWhipY += s.rightWhipVel * dt;
        }
      } else if (Math.abs(s.bendY) > 0.05 || Math.abs(s.bendVel) > 0.05) {
        s.bendVel += (-stiffness * s.bendY - damping * s.bendVel) * dt;
        s.bendY += s.bendVel * dt;
        s.bendX += (CENTER_X - s.bendX) * Math.min(1, dt * 4.2);
      } else {
        s.bendY = 0;
        s.bendVel = 0;
      }
    }

    // 2. Integrate blade rigid-body motion
    const gravity = Math.max(450, this.config.gravity);
    const gravityScale = this.escapedAll ? 0.28 : 1;
    blade.vy += gravity * gravityScale * dt;
    blade.x += blade.vx * dt;
    blade.y += blade.vy * dt;
    blade.angle = normalizeAngle(blade.angle + blade.angularVelocity * dt);

    // Subtle aerodynamic damping on extreme spin only
    const maxOmega = 12.2;
    if (Math.abs(blade.angularVelocity) > maxOmega) {
      blade.angularVelocity = Math.sign(blade.angularVelocity) * maxOmega;
    }

    // 3. Side wall bounces (x = BLADE_LEFT_X and x = BLADE_RIGHT_X)
    const tipOffset = blade.length * 0.56;
    const hiltOffset = blade.length * 0.44;
    const cosA = Math.cos(blade.angle);
    const sinA = Math.sin(blade.angle);
    let tipX = blade.x + cosA * tipOffset;
    let tipY = blade.y + sinA * tipOffset;
    let hiltX = blade.x - cosA * hiltOffset;
    let hiltY = blade.y - sinA * hiltOffset;

    const minX = Math.min(tipX, hiltX);
    const maxX = Math.max(tipX, hiltX);
    const leftBound = BLADE_LEFT_X + 12;
    const rightBound = BLADE_RIGHT_X - 12;

    if (minX < leftBound) {
      blade.x += leftBound - minX;
      blade.vx = Math.max(150, Math.abs(blade.vx) * 0.86);
      blade.angularVelocity += (sinA >= 0 ? -1.4 : 1.4);
      blade.hitFlash = Math.max(blade.hitFlash, 0.45);
      this.spawnBounceSparks(BLADE_LEFT_X + 4, blade.y, 1, 0, blade.color, 0.42);
      tipX = blade.x + cosA * tipOffset;
      hiltX = blade.x - cosA * hiltOffset;
    } else if (maxX > rightBound) {
      blade.x -= maxX - rightBound;
      blade.vx = -Math.max(150, Math.abs(blade.vx) * 0.86);
      blade.angularVelocity += (sinA >= 0 ? 1.4 : -1.4);
      blade.hitFlash = Math.max(blade.hitFlash, 0.45);
      this.spawnBounceSparks(BLADE_RIGHT_X - 4, blade.y, -1, 0, blade.color, 0.42);
      tipX = blade.x + cosA * tipOffset;
      hiltX = blade.x - cosA * hiltOffset;
    }

    // 4. Slice vs. Trampoline Bounce against active strings
    if (!this.escapedAll && this.activeStringIndex < this.elasticStrings.length && blade.vy > 0) {
      let checks = 0;
      const maxChecks = 6;

      while (
        !this.escapedAll &&
        this.activeStringIndex < this.elasticStrings.length &&
        checks < maxChecks
      ) {
        checks++;
        const s = this.elasticStrings[this.activeStringIndex];
        if (s.cut) {
          this.activeStringIndex++;
          continue;
        }

        const cA = Math.cos(blade.angle);
        const sA = Math.sin(blade.angle);
        tipX = blade.x + cA * tipOffset;
        tipY = blade.y + sA * tipOffset;
        hiltX = blade.x - cA * hiltOffset;
        hiltY = blade.y - sA * hiltOffset;

        const lowestY = Math.max(tipY, hiltY, blade.y + 18);
        const stringHitY = s.y + Math.max(0, s.bendY * 0.25);
        if (lowestY < stringHitY - 4) {
          break;
        }

        const tipAngleDiff = Math.abs(shortestAngleDiff(blade.angle, Math.PI * 0.5));
        const sliceConeRad = (58 * Math.PI) / 180;
        const isTipFirst = tipAngleDiff <= sliceConeRad && tipY >= hiltY - 12 && tipY >= s.y - 8;
        const canSlice = isTipFirst && blade.vy > 180;

        if (canSlice) {
          this.sliceElasticString(s, blade, tipX);
          continue;
        }

        // Trampoline bounce (flat, sideways, handle-first, or too slow to cut)
        if (this.bladeBounceCooldown <= 0) {
          this.handleBladeTrampolineBounce(s, blade, tipX, tipY, hiltX, hiltY, lowestY, gravity);
        }
        break;
      }
    } else if (this.escapedAll) {
      // Keep blade gracefully floating & flipping inside visible screen during 6s Victory Outro
      const topLimit = this.cameraY + 340;
      const bottomLimit = this.cameraY + 1460;
      if (blade.y < topLimit) {
        blade.y = topLimit;
        blade.vy = Math.abs(blade.vy) * 0.82;
      } else if (blade.y > bottomLimit) {
        blade.y = bottomLimit;
        blade.vy = -Math.max(360, Math.abs(blade.vy) * 0.88);
        blade.angularVelocity = (blade.angularVelocity >= 0 ? 1 : -1) * Math.max(3.4, Math.abs(blade.angularVelocity));
      }
    }

    // 5. Smooth vertical camera follow (frames soaring blade flips AND upcoming colorful string tiers)
    const activeString =
      this.elasticStrings[Math.min(this.activeStringIndex, Math.max(0, this.elasticStrings.length - 1))];
    const baseStringCamY = activeString ? Math.max(0, activeString.y - 860) : this.cameraY;
    const bladeTopPull = blade.y - 430;
    const bladeBottomPull = blade.y - 1220;
    let desiredCamY = baseStringCamY;
    if (bladeTopPull < desiredCamY) {
      desiredCamY = Math.max(0, bladeTopPull);
    } else if (bladeBottomPull > desiredCamY) {
      desiredCamY = bladeBottomPull;
    }
    this.targetCameraY = Math.max(0, desiredCamY);
    const camLerp = 1 - Math.pow(1 - 0.095, dt * 60);
    this.cameraY += (this.targetCameraY - this.cameraY) * camLerp;

    // 6. Track configurable Outro Duration & celebratory spark bursts after final string snaps
    if (this.escapedAll && !this.completed) {
      this.escapeHoldTimer += dt;
      this.outroBurstTimer += dt;

      if (this.outroBurstTimer >= OUTRO_BURST_INTERVAL) {
        this.outroBurstTimer -= OUTRO_BURST_INTERVAL;
        this.spawnBladeOutroPulseBurst();
      }

      const outroTarget = Math.max(1.5, this.config.outroDuration || 6.0);
      const fadeDuration = Math.min(1.8, outroTarget * 0.65);
      if (
        !this.outroFadeTriggered &&
        this.escapeHoldTimer >= Math.max(0, outroTarget - fadeDuration)
      ) {
        this.outroFadeTriggered = true;
        this.callbacks.onOutroFadeStart?.(fadeDuration);
      }

      if (this.escapeHoldTimer >= outroTarget) {
        this.completed = true;
        if (!this.completionNotified) {
          this.completionNotified = true;
          this.callbacks.onEscapeHoldComplete?.();
        }
      }
    }
  }

  private sliceElasticString(s: ElasticString, blade: NeonBlade, tipX: number): void {
    const cutX = Math.max(BLADE_LEFT_X + 24, Math.min(BLADE_RIGHT_X - 24, tipX));
    s.cut = true;
    s.cutX = cutX;
    s.cutTime = 0;
    s.leftWhipY = s.bendY;
    s.rightWhipY = s.bendY;
    s.leftWhipVel = -(220 + Math.abs(blade.vy) * 0.22);
    s.rightWhipVel = -(220 + Math.abs(blade.vy) * 0.22);
    s.flash = 1;

    this.cutStringsCount++;
    this.bladeSliceCombo++;
    this.timeSinceLastBladeSlice = 0;

    while (
      this.activeStringIndex < this.elasticStrings.length &&
      this.elasticStrings[this.activeStringIndex].cut
    ) {
      this.activeStringIndex++;
    }

    // Natural slicing drag: lets fast vertical dives slice 2-5 strings in a burst before slowing/deflecting
    blade.vy = blade.vy * 0.80 - 44;
    blade.vx *= 0.94;
    const tiltTorque = Math.sin(blade.angle - Math.PI * 0.5) * 3.1;
    blade.angularVelocity += tiltTorque + (this.rng() - 0.5) * 2.1;
    blade.hitFlash = 0.85;

    const totalStrings = this.elasticStrings.length;
    const remainingStrings = Math.max(0, totalStrings - this.cutStringsCount);
    const isFinal = remainingStrings === 0;
    const pan = Math.max(-0.85, Math.min(0.85, (cutX - CENTER_X) / (CANVAS_WIDTH * 0.45)));

    // Update counter
    if (this.config.centerCounterMode === 'remaining-rings') {
      this.counterFloat = remainingStrings;
      this.counterValue = remainingStrings;
      this.counterPop = 1;
    } else if (isFinal) {
      this.counterFloat = 0;
      this.counterValue = 0;
      this.counterPop = 1;
    } else {
      const targetDecrease = this.counterFloat / Math.max(1, remainingStrings + 1);
      this.counterFloat = Math.max(0, this.counterFloat - targetDecrease);
      this.counterValue = Math.round(this.counterFloat);
      this.counterPop = 0.85;
    }

    // Crisp horizontal neon slice sparks at cut point
    const sparkCount = isFinal ? 36 : 16;
    for (let i = 0; i < sparkCount; i++) {
      const goRight = i % 2 === 0;
      const baseAngle = goRight ? 0 : Math.PI;
      const angle = baseAngle + (this.rng() - 0.5) * 1.35;
      const speed = 180 + this.rng() * 540;
      const maxLife = 0.28 + this.rng() * 0.36;
      this.pushParticle({
        x: cutX,
        y: s.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        size: 3 + this.rng() * 4.5,
        color: i % 3 === 0 ? '#ffffff' : s.color,
        alpha: 1,
        life: maxLife,
        maxLife,
        kind: i % 4 === 0 ? 'shard' : 'spark',
        rotation: angle,
        vRot: (this.rng() - 0.5) * 14,
        length: 12 + this.rng() * 14,
      });
    }

    this.screenShake = Math.max(this.screenShake, isFinal ? 12 : 3.2);

    // Check Tier Completion -> LEVEL UP evolution!
    if (!isFinal) {
      const nextString = this.elasticStrings[this.activeStringIndex];
      if (nextString && nextString.tierIndex > s.tierIndex) {
        const totalTiers = Math.max(1, Math.min(10, Math.round(this.config.bladeTiers || 6)));
        const nextTierColor = getBladeTierColor(
          this.config.colorTheme,
          nextString.tierIndex,
          totalTiers
        );
        blade.level += 1;
        blade.length = blade.baseLength * Math.min(1.48, 1 + (blade.level - 1) * 0.06);
        blade.color = nextTierColor.stroke;
        blade.glowColor = nextTierColor.glow;
        blade.hue = nextTierColor.hue;
        blade.levelUpPulse = 1;
        this.levelUpBanner = {
          level: blade.level,
          color: nextTierColor.stroke,
          timer: 1.45,
          maxTimer: 1.45,
        };
        this.screenShake = Math.max(this.screenShake, 7.5);

        this.shockwaves.push({
          x: blade.x,
          y: blade.y,
          radius: 36,
          maxRadius: 420,
          color: nextTierColor.stroke,
          alpha: 0.95,
          lineWidth: 6,
        });

        for (let i = 0; i < 28; i++) {
          const a = (i / 28) * Math.PI * 2 + (this.rng() - 0.5) * 0.15;
          const spd = 220 + this.rng() * 460;
          const life = 0.45 + this.rng() * 0.45;
          this.pushParticle({
            x: blade.x,
            y: blade.y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            size: 3.5 + this.rng() * 4.5,
            color: i % 3 === 0 ? '#ffffff' : nextTierColor.stroke,
            alpha: 1,
            life,
            maxLife: life,
            kind: 'spark',
            rotation: a,
            vRot: 0,
            length: 0,
          });
        }

        this.callbacks.onBladeLevelUp?.({
          level: blade.level,
          tierIndex: nextString.tierIndex,
          pan,
          color: nextTierColor.stroke,
        });
      }
    }

    this.callbacks.onBladeSlice?.({
      stringIndex: s.id,
      cutStrings: this.cutStringsCount,
      totalStrings,
      tierIndex: s.tierIndex,
      pan,
      isFinal,
      stringHue: s.hue,
      comboCount: this.bladeSliceCombo,
    });

    if (isFinal) {
      this.escapedAll = true;
      this.escapeHoldTimer = 0;
      this.outroBurstTimer = 0;
      this.outroFadeTriggered = false;
      blade.vy = -520;
      blade.angularVelocity = (blade.angularVelocity >= 0 ? 1 : -1) * 5.8;
      this.spawnBladeVictoryBurst(blade);
    }
  }

  private handleBladeTrampolineBounce(
    s: ElasticString,
    blade: NeonBlade,
    tipX: number,
    tipY: number,
    hiltX: number,
    hiltY: number,
    lowestY: number,
    gravity: number
  ): void {
    const rawContactX = hiltY > tipY ? hiltX : tipX;
    const contactX = Math.max(BLADE_LEFT_X + 36, Math.min(BLADE_RIGHT_X - 36, rawContactX));
    const impactSpeed = Math.abs(blade.vy);

    // Push blade cleanly above the string
    const penetration = lowestY - (s.y - 2);
    if (penetration > 0) {
      blade.y -= penetration;
    }

    // Stretch string like an elastic trampoline & send sympathetic ripple to adjacent strings
    s.bendX = contactX;
    s.bendY = Math.min(126, Math.max(s.bendY + 42, 54 + impactSpeed * 0.052));
    s.bendVel = Math.max(s.bendVel, 540 + impactSpeed * 0.44);
    s.flash = 1;

    for (let offset = 1; offset <= 2; offset++) {
      const neighbor = this.elasticStrings[this.activeStringIndex + offset];
      if (neighbor && !neighbor.cut && neighbor.tierIndex === s.tierIndex) {
        const factor = offset === 1 ? 0.24 : 0.1;
        neighbor.bendX = contactX;
        neighbor.bendY = Math.min(48, neighbor.bendY + s.bendY * factor);
        neighbor.bendVel += s.bendVel * factor;
      }
    }

    // Launch blade high back into the air with consistent exciting bounce apex
    const bounceMult = Math.max(0.84, Math.min(1.16, this.config.bounciness));
    const targetApex = (360 + this.rng() * 115) * bounceMult;
    const minLaunchVy = Math.sqrt(2 * gravity * targetApex);
    blade.vy = -Math.max(minLaunchVy, Math.min(minLaunchVy * 1.24, impactSpeed * 0.94 + 340));

    // Lively horizontal dance across the screen with gentle center return
    const centerPull = (CENTER_X - blade.x) * 0.58;
    blade.vx = Math.max(
      -420,
      Math.min(420, blade.vx * 0.7 + centerPull + (this.rng() - 0.5) * 280)
    );

    // Lively rotational spin + anti-stall tip-alignment assist after > 2.3s without a cut
    this.bladeSliceCombo = 0;
    const flightTime = Math.max(0.45, (-2 * blade.vy) / gravity);
    if (this.timeSinceLastBladeSlice >= 2.3) {
      const spinDir = this.rng() < 0.5 ? 1 : -1;
      const desiredEndAngle = Math.PI * 0.5 + (this.rng() - 0.5) * 0.24;
      const rawDelta = shortestAngleDiff(desiredEndAngle, blade.angle);
      const totalRot = rawDelta + spinDir * Math.PI * 2;
      blade.angularVelocity = Math.max(-10.5, Math.min(10.5, totalRot / flightTime));
    } else {
      const torqueSign = (contactX - blade.x) >= 0 ? -1 : 1;
      const spinSpeed = 4.6 + this.rng() * 4.8;
      blade.angularVelocity = torqueSign * spinSpeed;
    }

    blade.hitFlash = 0.85;
    this.bounceCount++;
    this.bladeBounceCooldown = 0.055;
    this.screenShake = Math.max(this.screenShake, 2.2);

    const intensity = Math.min(1, impactSpeed / 1150);
    const pan = Math.max(-0.85, Math.min(0.85, (contactX - CENTER_X) / (CANVAS_WIDTH * 0.45)));
    this.spawnBounceSparks(contactX, s.y + 18, 0, -1, s.color, Math.max(0.45, intensity));

    this.callbacks.onBladeBounce?.({
      pan,
      intensity: Math.max(0.35, intensity),
      stringHue: s.hue,
      tierIndex: s.tierIndex,
      remainingStrings: Math.max(0, this.elasticStrings.length - this.cutStringsCount),
      totalStrings: this.elasticStrings.length,
    });
  }

  private spawnBladeVictoryBurst(blade: NeonBlade): void {
    const burstCount = 120;
    for (let i = 0; i < burstCount; i++) {
      const angle = this.rng() * Math.PI * 2;
      const speed = 220 + this.rng() * 760;
      const tc = getBladeTierColor(this.config.colorTheme, i % 8, 8);
      const maxLife = 0.95 + this.rng() * 0.9;
      this.particles.push({
        x: i % 3 === 0 ? CENTER_X : blade.x,
        y: i % 3 === 0 ? this.cameraY + CENTER_Y : blade.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 140,
        size: 4 + this.rng() * 6.5,
        color: i % 5 === 0 ? '#ffffff' : i % 2 === 0 ? blade.color : tc.stroke,
        alpha: 1,
        life: maxLife,
        maxLife,
        kind: i % 2 === 0 ? 'confetti' : 'spark',
        rotation: this.rng() * Math.PI * 2,
        vRot: (this.rng() - 0.5) * 12,
        length: 12 + this.rng() * 14,
      });
    }

    this.shockwaves.push({
      x: blade.x,
      y: blade.y,
      radius: 40,
      maxRadius: 560,
      color: '#ffffff',
      alpha: 0.95,
      lineWidth: 7,
    });
    this.shockwaves.push({
      x: CENTER_X,
      y: this.cameraY + CENTER_Y,
      radius: 90,
      maxRadius: 720,
      color: blade.color,
      alpha: 0.85,
      lineWidth: 5,
    });
  }

  private spawnBladeOutroPulseBurst(): void {
    const blade = this.blade;
    if (!blade) return;
    const count = 26;
    for (let i = 0; i < count; i++) {
      const angle = this.rng() * Math.PI * 2;
      const speed = 150 + this.rng() * 420;
      const tc = getBladeTierColor(this.config.colorTheme, Math.floor(this.rng() * 8), 8);
      const maxLife = 0.65 + this.rng() * 0.65;
      const fromCenter = i % 3 === 0;
      this.particles.push({
        x: fromCenter ? CENTER_X + (this.rng() - 0.5) * 280 : blade.x,
        y: fromCenter ? this.cameraY + CENTER_Y + (this.rng() - 0.5) * 160 : blade.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 70,
        size: 3 + this.rng() * 4.5,
        color: i % 4 === 0 ? '#ffffff' : i % 2 === 0 ? blade.color : tc.stroke,
        alpha: 0.9,
        life: maxLife,
        maxLife,
        kind: i % 3 === 0 ? 'confetti' : 'spark',
        rotation: this.rng() * Math.PI * 2,
        vRot: (this.rng() - 0.5) * 10,
        length: 9 + this.rng() * 10,
      });
    }

    this.shockwaves.push({
      x: CENTER_X,
      y: this.cameraY + CENTER_Y,
      radius: 85,
      maxRadius: 500,
      color: blade.color,
      alpha: 0.42,
      lineWidth: 3.5,
    });
  }

  private stepPhysics(dt: number): void {
    if (this.config.simulationMode === 'blade-strings') {
      this.stepBladeStringsPhysics(dt);
      return;
    }
    if (!this.completed) {
      this.elapsedTime += dt;
    }
    if (!this.escapedAll) {
      this.timeSinceLastShatter += dt;
    }

    if (this.bounceAudioCooldown > 0) {
      this.bounceAudioCooldown = Math.max(0, this.bounceAudioCooldown - dt);
    }

    // Rotate unbroken rings
    for (let i = this.activeRingIndex; i < this.rings.length; i++) {
      const ring = this.rings[i];
      ring.angle = normalizeAngle(ring.angle + ring.angularVelocity * dt);
      if (ring.flash > 0) {
        ring.flash = Math.max(0, ring.flash - dt * 4.5);
      }
    }

    // Smoothly zoom out camera in Hyper-Rings mode (~8% lerp per 60fps frame, frame-rate independent)
    const isHyper = this.config.simulationMode === 'hyper-rings';
    if (isHyper) {
      this.targetCameraScale = this.computeTargetCameraScale(this.config, this.activeRingIndex);
      const prevScale = this.cameraScale;
      const lerpAlpha = 1 - Math.pow(1 - 0.08, dt * 60);
      this.cameraScale += (this.targetCameraScale - this.cameraScale) * lerpAlpha;

      // Keep ball screen-space velocity and visible size crisp & proportional as camera pulls back
      if (prevScale > 0 && this.cameraScale > 0 && Math.abs(prevScale - this.cameraScale) > 1e-12) {
        const zoomFactor = prevScale / this.cameraScale; // > 1 when zooming out
        const velCompensation = Math.pow(zoomFactor, 0.9);
        const minScreenR = Math.max(12, Math.min(26, this.config.ballSize * 0.9));
        const maxWorldSpd = 1750 / Math.max(1e-9, this.cameraScale);
        for (const ball of this.balls) {
          ball.vx *= velCompensation;
          ball.vy *= velCompensation;
          const spd = Math.hypot(ball.vx, ball.vy);
          if (spd > maxWorldSpd) {
            const clampScale = maxWorldSpd / spd;
            ball.vx *= clampScale;
            ball.vy *= clampScale;
          }
          if (!this.config.growOnBounce) {
            ball.radius = minScreenR / this.cameraScale;
          } else {
            ball.radius = Math.max(ball.radius, minScreenR / this.cameraScale);
          }
        }
      }
    } else {
      this.cameraScale = 1;
      this.targetCameraScale = 1;
    }

    const worldScale = isHyper ? 1 / Math.max(1e-9, this.cameraScale) : 1;

    // Integrate all balls (scale gravity by worldScale so on-screen motion stays snappy at any zoom!)
    const gravityScale = this.escapedAll ? 0.38 : 1;
    for (const ball of this.balls) {
      if (ball.hitFlash > 0) {
        ball.hitFlash = Math.max(0, ball.hitFlash - dt * 6);
      }
      ball.vy += this.config.gravity * gravityScale * worldScale * dt;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
    }

    // Optional Ball-to-Ball elastic collisions (resolved before ring clamping to prevent tunneling)
    if (this.config.ballCollisions && this.balls.length > 1) {
      this.resolveBallCollisions();
    }

    // Check every ball against active innermost rings (supports multi-ring tunneling per sub-step)
    for (const ball of this.balls) {
      if (this.activeRingIndex < this.rings.length) {
        let checks = 0;
        const maxChecks = this.config.simulationMode === 'hyper-rings' ? 64 : 4;

        while (this.activeRingIndex < this.rings.length && checks < maxChecks) {
          checks++;
          const ring = this.rings[this.activeRingIndex];
          const dx = ball.x - CENTER_X;
          const dy = ball.y - CENTER_Y;
          const dist = Math.hypot(dx, dy);
          const innerLimit = ring.radius - ring.thickness * 0.5;

          if (dist + ball.radius < innerLimit || dist <= 0.0001) {
            break;
          }

          const ballAngle = Math.atan2(dy, dx);
          const halfGap = ring.gapAngle * 0.5;
          const angleDiff = Math.abs(shortestAngleDiff(ballAngle, ring.angle));

          if (angleDiff <= halfGap) {
            if (dist >= ring.radius - ball.radius * 0.35) {
              this.shatterRing(ring, ball);
              // Continue loop to shatter any subsequent concentric rings already crossed through their gaps
              continue;
            }
            break;
          } else if (dist > innerLimit) {
            this.shatterRing(ring, ball);
            continue;
          } else {
            this.handleSolidRingBounce(ball, ring, dx, dy, dist, innerLimit);
            break;
          }
        }
      } else {
        // Keep escaped balls lively & bouncing crisply off the visible 1080x1920 viewport walls in world space
        const halfWorldW = (CANVAS_WIDTH * 0.5) / Math.max(1e-9, this.cameraScale);
        const halfWorldH = (CANVAS_HEIGHT * 0.5) / Math.max(1e-9, this.cameraScale);
        const pad = ball.radius + 16 * worldScale;
        const leftWall = CENTER_X - halfWorldW;
        const rightWall = CENTER_X + halfWorldW;
        const topWall = CENTER_Y - halfWorldH;
        const bottomWall = CENTER_Y + halfWorldH;

        let hitEdge = false;
        let edgeX = ball.x;
        let edgeY = ball.y;
        let nx = 0;
        let ny = 0;

        if (ball.x < leftWall + pad) {
          ball.x = leftWall + pad;
          ball.vx = Math.abs(ball.vx) * 0.96;
          hitEdge = true;
          edgeX = leftWall;
          nx = 1;
        } else if (ball.x > rightWall - pad) {
          ball.x = rightWall - pad;
          ball.vx = -Math.abs(ball.vx) * 0.96;
          hitEdge = true;
          edgeX = rightWall;
          nx = -1;
        }

        if (ball.y < topWall + pad) {
          ball.y = topWall + pad;
          ball.vy = Math.abs(ball.vy) * 0.96;
          hitEdge = true;
          edgeY = topWall;
          ny = 1;
        } else if (ball.y > bottomWall - pad) {
          ball.y = bottomWall - pad;
          ball.vy = -Math.max(580 * worldScale, Math.abs(ball.vy) * 0.97);
          hitEdge = true;
          edgeY = bottomWall;
          ny = -1;
        }

        if (hitEdge) {
          const speed = Math.hypot(ball.vx, ball.vy);
          const minOutroSpeed = 520 * worldScale;
          if (speed < minOutroSpeed && speed > 0.001) {
            const boost = minOutroSpeed / speed;
            ball.vx *= boost;
            ball.vy *= boost;
          }
          ball.hitFlash = 0.85;
          this.spawnBounceSparks(edgeX, edgeY, nx, ny, ball.color, 0.55);
        }
      }
    }

    // Track configurable Outro Duration & periodic celebratory spark bursts after final ring breaks
    if (this.escapedAll && !this.completed) {
      this.escapeHoldTimer += dt;
      this.outroBurstTimer += dt;

      if (this.outroBurstTimer >= OUTRO_BURST_INTERVAL) {
        this.outroBurstTimer -= OUTRO_BURST_INTERVAL;
        this.spawnOutroPulseBurst();
      }

      const outroTarget = Math.max(1.5, this.config.outroDuration || DEFAULT_OUTRO_DURATION);
      const fadeDuration = Math.min(1.8, outroTarget * 0.65);
      if (
        !this.outroFadeTriggered &&
        this.escapeHoldTimer >= Math.max(0, outroTarget - fadeDuration)
      ) {
        this.outroFadeTriggered = true;
        this.callbacks.onOutroFadeStart?.(fadeDuration);
      }

      if (this.escapeHoldTimer >= outroTarget) {
        this.completed = true;
        if (!this.completionNotified) {
          this.completionNotified = true;
          this.callbacks.onEscapeHoldComplete?.();
        }
      }
    }
  }

  private resolveBallCollisions(): void {
    const n = this.balls.length;
    const restitution = Math.min(1.03, Math.max(0.86, this.config.bounciness));

    for (let i = 0; i < n; i++) {
      const b1 = this.balls[i];
      for (let j = i + 1; j < n; j++) {
        const b2 = this.balls[j];
        const dx = b2.x - b1.x;
        const dy = b2.y - b1.y;
        const dist = Math.hypot(dx, dy);
        const minDist = b1.radius + b2.radius;

        if (dist >= minDist) continue;

        const nx = dist > 0.0001 ? dx / dist : 1;
        const ny = dist > 0.0001 ? dy / dist : 0;
        const overlap = minDist - dist;

        // Separate positional overlap proportionally
        const m1 = b1.radius * b1.radius;
        const m2 = b2.radius * b2.radius;
        const totalInvMass = 1 / m1 + 1 / m2;
        const move1 = (overlap * (1 / m1)) / totalInvMass;
        const move2 = (overlap * (1 / m2)) / totalInvMass;

        b1.x -= nx * move1;
        b1.y -= ny * move1;
        b2.x += nx * move2;
        b2.y += ny * move2;

        // Relative velocity along normal
        const relVn = (b2.vx - b1.vx) * nx + (b2.vy - b1.vy) * ny;
        if (relVn >= 0) continue;

        const impulse = (-(1 + restitution) * relVn) / totalInvMass;
        b1.vx -= (impulse / m1) * nx;
        b1.vy -= (impulse / m1) * ny;
        b2.vx += (impulse / m2) * nx;
        b2.vy += (impulse / m2) * ny;

        // Clamp velocities to prevent runaway energy
        this.clampBallSpeed(b1);
        this.clampBallSpeed(b2);

        b1.hitFlash = Math.max(b1.hitFlash, 0.7);
        b2.hitFlash = Math.max(b2.hitFlash, 0.7);

        // Subtle impact sparks at ball-to-ball midpoint
        const midX = b1.x + nx * b1.radius;
        const midY = b1.y + ny * b1.radius;
        const impactStrength = Math.min(1, Math.abs(relVn) / 850);
        if (impactStrength > 0.2) {
          this.spawnBounceSparks(midX, midY, -ny, nx, '#ffffff', impactStrength * 0.6);
        }
      }
    }
  }

  private clampBallSpeed(ball: Ball): void {
    const worldScale =
      this.config.simulationMode === 'hyper-rings'
        ? 1 / Math.max(1e-9, this.cameraScale)
        : 1;
    const maxWorldSpeed = MAX_SPEED * worldScale;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > maxWorldSpeed) {
      const scale = maxWorldSpeed / speed;
      ball.vx *= scale;
      ball.vy *= scale;
    }
  }

  private handleSolidRingBounce(
    ball: Ball,
    ring: Ring,
    dx: number,
    dy: number,
    dist: number,
    innerLimit: number
  ): void {
    const isHyper = this.config.simulationMode === 'hyper-rings';
    const worldScale = isHyper ? 1 / Math.max(1e-9, this.cameraScale) : 1;
    const nx = dx / dist;
    const ny = dy / dist;

    // Clamp strictly inside the ring to prevent any tunneling
    const clampedDist = Math.max(0, innerLimit - ball.radius);
    ball.x = CENTER_X + nx * clampedDist;
    ball.y = CENTER_Y + ny * clampedDist;

    const vDotN = ball.vx * nx + ball.vy * ny;
    if (vDotN <= 0) {
      return;
    }

    const tx = -ny;
    const ty = nx;
    const vDotT = ball.vx * tx + ball.vy * ty;

    const restitution = this.config.bounciness;
    const newVn = -vDotN * restitution;

    const ringSurfaceTangentSpeed = ring.angularVelocity * ring.radius;
    let newVt = vDotT + (ringSurfaceTangentSpeed - vDotT) * 0.055;

    if (Math.abs(newVt) < 35 * worldScale) {
      newVt += (ring.direction || 1) * 45 * worldScale;
    }

    let vx = nx * newVn + tx * newVt;
    let vy = ny * newVn + ty * newVt;

    // In Hyper-Rings mode, prevent vertical stalls and periodic miss-loops:
    // 1. Add lively upward kick on bottom impacts
    // 2. Enforce healthy horizontal velocity (never stuck bouncing straight up/down with vx ≈ 0)
    // 3. If > 2.2s pass without shattering a ring, inject a natural tangential angular nudge
    if (isHyper) {
      if (ny > 0.5) {
        vy -= 140 * worldScale;
      }

      const minHorizontalSpeed = 180 * worldScale;
      if (Math.abs(vx) < minHorizontalSpeed) {
        const kickSign =
          Math.abs(vx) > 8 * worldScale
            ? Math.sign(vx)
            : this.bounceCount % 2 === 0
              ? 1
              : -1;
        const nudge = (220 + (this.bounceCount % 3) * 45) * worldScale;
        vx = kickSign * Math.max(Math.abs(vx) + nudge * 0.65, nudge);
      }

      if (this.timeSinceLastShatter >= 2.2) {
        const stallBoost =
          (230 + Math.min(280, (this.timeSinceLastShatter - 2.2) * 140)) * worldScale;
        const dirSign = this.bounceCount % 2 === 0 ? 1 : -1;
        vx += tx * stallBoost * dirSign;
        vy += ty * stallBoost * dirSign;
        // Ensure upward momentum if bouncing near bottom while stalled
        if (ny > 0.35 && vy > -260 * worldScale) {
          vy -= 220 * worldScale;
        }
      }
    }

    if (this.config.speedUpOnBounce) {
      vx *= 1.022;
      vy *= 1.022;
    }

    const speed = Math.hypot(vx, vy);
    const maxWorldSpeed = (isHyper ? 1750 : MAX_SPEED) * worldScale;
    const baseMinSpeed = isHyper
      ? 620
      : this.config.bounciness >= 0.94
        ? MIN_BOUNCE_SPEED
        : 140;
    const minSpeed = baseMinSpeed * worldScale;
    if (speed > maxWorldSpeed) {
      const scale = maxWorldSpeed / speed;
      vx *= scale;
      vy *= scale;
    } else if (speed < minSpeed && speed > 0.001) {
      const scale = minSpeed / speed;
      vx *= scale;
      vy *= scale;
    }

    ball.vx = vx;
    ball.vy = vy;

    if (this.config.growOnBounce && this.config.growthPerBounce > 0) {
      const maxAllowedRadius = Math.min(
        72 * worldScale,
        Math.max(this.config.ballSize * worldScale, innerLimit * 0.42)
      );
      ball.radius = Math.min(
        maxAllowedRadius,
        ball.radius + this.config.growthPerBounce * worldScale
      );
      const nextClamped = Math.max(0, innerLimit - ball.radius);
      ball.x = CENTER_X + nx * nextClamped;
      ball.y = CENTER_Y + ny * nextClamped;
    }

    this.bounceCount++;
    ring.flash = 1;
    ball.hitFlash = 1;
    const screenVn = vDotN * this.cameraScale;
    this.screenShake = Math.min(8, this.screenShake + Math.min(3.5, screenVn / 550));

    const impactX = CENTER_X + nx * innerLimit;
    const impactY = CENTER_Y + ny * innerLimit;
    const sparkColor = this.balls.length > 1 ? ball.color : ring.color;
    this.spawnBounceSparks(impactX, impactY, -nx, -ny, sparkColor, Math.min(1, screenVn / 900));

    if (this.bounceAudioCooldown <= 0) {
      this.bounceAudioCooldown = BOUNCE_SOUND_COOLDOWN;
      const pan = Math.max(-0.85, Math.min(0.85, (dx * this.cameraScale) / 480));
      const intensity = Math.max(0.25, Math.min(1, screenVn / 1050));
      this.callbacks.onBounce?.({
        bounceCount: this.bounceCount,
        escapedRings: this.activeRingIndex,
        totalRings: this.rings.length,
        pan,
        intensity,
        ringHue: ring.hue,
      });
    }
  }

  private shatterRing(ring: Ring, escapingBall: Ball): void {
    ring.broken = true;
    this.timeSinceLastShatter = 0;
    const ringIndex = this.activeRingIndex;
    this.activeRingIndex++;
    const isFinal = this.activeRingIndex >= this.rings.length;

    if (this.config.centerCounterMode === 'remaining-rings') {
      this.counterFloat = Math.max(0, this.rings.length - this.activeRingIndex);
      this.counterValue = Math.round(this.counterFloat);
      this.clarityCountdownTimeLeft = 0;
      this.counterPop = 1;
    } else {
      if (isFinal) {
        // Resolve cleanly to 0 on final ring escape
        this.counterFloat = 0;
        this.counterValue = 0;
        this.clarityCountdownTimeLeft = 0;
        this.clarityCountdownRate = 0;
        this.counterPop = 1;
      } else {
        // Trigger rapid continuous countdown synced to the clarity burst duration
        const ringsRemainingIncludingThis = Math.max(1, this.rings.length - ringIndex);
        const burstDuration = Math.max(0.15, this.config.clarityBurstDuration);
        const targetDrop = this.counterFloat / ringsRemainingIncludingThis;
        this.clarityCountdownTimeLeft = burstDuration;
        this.clarityCountdownRate = targetDrop / burstDuration;
        this.counterPop = 0.9;
      }
    }

    const isHyper = this.config.simulationMode === 'hyper-rings';
    const worldScale = isHyper ? 1 / Math.max(1e-9, this.cameraScale) : 1;
    this.screenShake = Math.min(
      isHyper && !isFinal ? 4.5 : 14,
      this.screenShake + (isFinal ? 12 : isHyper ? 0.65 : 5.5)
    );

    if (isHyper && !isFinal) {
      // Lightweight 3-5 crisp glowing sparks per shredded thin ring, strictly capped at 250 particles for 60 FPS
      const sparkCount = 4;
      const baseTheta = Math.atan2(escapingBall.y - CENTER_Y, escapingBall.x - CENTER_X);
      for (let i = 0; i < sparkCount; i++) {
        const theta = baseTheta + (this.rng() - 0.5) * 1.35;
        const px = CENTER_X + Math.cos(theta) * ring.radius;
        const py = CENTER_Y + Math.sin(theta) * ring.radius;
        const radialSpeed = (160 + this.rng() * 290) * worldScale;
        const tangentJitter = (this.rng() - 0.5) * 180 * worldScale;
        const vx = Math.cos(theta) * radialSpeed - Math.sin(theta) * tangentJitter;
        const vy = Math.sin(theta) * radialSpeed + Math.cos(theta) * tangentJitter;
        const maxLife = 0.28 + this.rng() * 0.28;

        this.pushParticle({
          x: px,
          y: py,
          vx,
          vy,
          size: (2.5 + this.rng() * 3.0) * worldScale,
          color: i === 0 ? '#ffffff' : ring.color,
          alpha: 1,
          life: maxLife,
          maxLife,
          kind: 'spark',
          rotation: 0,
          vRot: 0,
          length: 0,
        });
      }

      if (this.activeRingIndex % 15 === 0 && this.shockwaves.length < 4) {
        this.shockwaves.push({
          x: CENTER_X,
          y: CENTER_Y,
          radius: ring.radius,
          maxRadius: ring.radius + 75 * worldScale,
          color: ring.color,
          alpha: 0.45,
          lineWidth: 2.5,
        });
      }
    } else {
      const halfGap = ring.gapAngle * 0.5;
      const solidSpan = Math.PI * 2 - ring.gapAngle;
      const shardCount = isFinal ? 40 : 32;

      for (let i = 0; i < shardCount; i++) {
        const frac = (i + 0.5) / shardCount;
        const theta = ring.angle + halfGap + frac * solidSpan;
        const px = CENTER_X + Math.cos(theta) * ring.radius;
        const py = CENTER_Y + Math.sin(theta) * ring.radius;

        const radialSpeed = (140 + this.rng() * 340 + (isFinal ? 180 : 0)) * worldScale;
        const tangentJitter = (this.rng() - 0.5) * 160 * worldScale;
        const vx = Math.cos(theta) * radialSpeed - Math.sin(theta) * tangentJitter;
        const vy = Math.sin(theta) * radialSpeed + Math.cos(theta) * tangentJitter - 60 * worldScale;

        const isArcShard = i % 2 === 0;
        const maxLife = 0.55 + this.rng() * 0.55;

        this.pushParticle({
          x: px,
          y: py,
          vx,
          vy,
          size: (isArcShard ? Math.max(3, Math.min(10, ring.thickness * this.cameraScale * 0.85)) : 3.5 + this.rng() * 5.5) * worldScale,
          color: ring.color,
          alpha: 1,
          life: maxLife,
          maxLife,
          kind: isArcShard ? 'shard' : 'spark',
          rotation: theta + Math.PI / 2,
          vRot: (this.rng() - 0.5) * 8,
          length: isArcShard ? (14 + this.rng() * 18) * worldScale : 0,
        });
      }

      this.shockwaves.push({
        x: CENTER_X,
        y: CENTER_Y,
        radius: ring.radius,
        maxRadius: ring.radius + (isFinal ? 240 : 85) * worldScale,
        color: isFinal ? escapingBall.color : ring.color,
        alpha: isFinal ? 0.92 : 0.65,
        lineWidth: isFinal ? 8 : 4,
      });
    }

    const pan = Math.max(-0.85, Math.min(0.85, ((escapingBall.x - CENTER_X) * this.cameraScale) / 480));
    this.callbacks.onShatter?.({
      ringIndex,
      escapedRings: this.activeRingIndex,
      totalRings: this.rings.length,
      pan,
      isFinal,
      ringHue: ring.hue,
    });

    if (isFinal) {
      this.escapedAll = true;
      this.escapeHoldTimer = 0;
      this.outroBurstTimer = 0;
      this.outroFadeTriggered = false;
      this.winner = escapingBall;
      this.spawnCelebrationBurst(escapingBall);
    }
  }

  private pushParticle(particle: Particle): void {
    const cap =
      this.config.simulationMode === 'hyper-rings'
        ? MAX_HYPER_PARTICLES
        : MAX_CLASSIC_PARTICLES;
    if (this.particles.length >= cap) {
      // Recycle oldest particle slot in-place for zero GC stutter at 60 FPS
      this.particles.shift();
    }
    this.particles.push(particle);
  }

  private spawnBounceSparks(
    x: number,
    y: number,
    inwardNx: number,
    inwardNy: number,
    color: string,
    intensity: number
  ): void {
    const isHyper = this.config.simulationMode === 'hyper-rings';
    const worldScale = isHyper ? 1 / Math.max(1e-9, this.cameraScale) : 1;
    const count = isHyper ? Math.round(4 + intensity * 4) : Math.round(8 + intensity * 8);
    const baseAngle = Math.atan2(inwardNy, inwardNx);

    for (let i = 0; i < count; i++) {
      const spread = (this.rng() - 0.5) * 1.9;
      const angle = baseAngle + spread;
      const speed = (130 + this.rng() * 340) * (0.65 + intensity * 0.65) * worldScale;
      const maxLife = 0.24 + this.rng() * 0.34;

      this.pushParticle({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: (2.5 + this.rng() * 4) * worldScale,
        color: i % 3 === 0 ? '#ffffff' : color,
        alpha: 1,
        life: maxLife,
        maxLife,
        kind: 'spark',
        rotation: 0,
        vRot: 0,
        length: 0,
      });
    }
  }

  private spawnCelebrationBurst(winner: Ball): void {
    const worldScale =
      this.config.simulationMode === 'hyper-rings'
        ? 1 / Math.max(1e-9, this.cameraScale)
        : 1;
    const burstCount = 125;
    for (let i = 0; i < burstCount; i++) {
      const angle = this.rng() * Math.PI * 2;
      const speed = (220 + this.rng() * 800) * worldScale;
      const rc = getRingColor(this.config.colorTheme, i % 12, 12);
      const maxLife = 0.95 + this.rng() * 0.9;
      const originX = i % 3 === 0 ? CENTER_X : winner.x;
      const originY = i % 3 === 0 ? CENTER_Y : winner.y;
      const color =
        i % 5 === 0 ? '#ffffff' : i % 2 === 0 ? winner.color : rc.stroke;

      this.particles.push({
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 120 * worldScale,
        size: (4 + this.rng() * 7) * worldScale,
        color,
        alpha: 1,
        life: maxLife,
        maxLife,
        kind: i % 2 === 0 ? 'confetti' : 'spark',
        rotation: this.rng() * Math.PI * 2,
        vRot: (this.rng() - 0.5) * 12,
        length: (12 + this.rng() * 14) * worldScale,
      });
    }

    this.shockwaves.push({
      x: winner.x,
      y: winner.y,
      radius: winner.radius,
      maxRadius: 460 * worldScale,
      color: '#ffffff',
      alpha: 0.95,
      lineWidth: 7,
    });
    this.shockwaves.push({
      x: CENTER_X,
      y: CENTER_Y,
      radius: 472 * worldScale,
      maxRadius: 780 * worldScale,
      color: winner.color,
      alpha: 0.8,
      lineWidth: 5,
    });
  }

  private spawnOutroPulseBurst(): void {
    const focusBall = this.winner ?? this.balls[0];
    if (!focusBall) return;
    const worldScale =
      this.config.simulationMode === 'hyper-rings'
        ? 1 / Math.max(1e-9, this.cameraScale)
        : 1;

    // Periodic subtle celebratory fireworks around the ball & center so 5-10s drops stay kinetic
    const count = 28;
    for (let i = 0; i < count; i++) {
      const angle = this.rng() * Math.PI * 2;
      const speed = (150 + this.rng() * 440) * worldScale;
      const rc = getRingColor(this.config.colorTheme, Math.floor(this.rng() * 12), 12);
      const maxLife = 0.65 + this.rng() * 0.65;
      const fromCenter = i % 3 === 0;
      const ox = fromCenter ? CENTER_X + (this.rng() - 0.5) * 260 * worldScale : focusBall.x;
      const oy = fromCenter ? CENTER_Y + (this.rng() - 0.5) * 140 * worldScale : focusBall.y;

      this.particles.push({
        x: ox,
        y: oy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 70 * worldScale,
        size: (3 + this.rng() * 4.5) * worldScale,
        color: i % 4 === 0 ? '#ffffff' : i % 2 === 0 ? focusBall.color : rc.stroke,
        alpha: 0.9,
        life: maxLife,
        maxLife,
        kind: i % 3 === 0 ? 'confetti' : 'spark',
        rotation: this.rng() * Math.PI * 2,
        vRot: (this.rng() - 0.5) * 10,
        length: (9 + this.rng() * 10) * worldScale,
      });
    }

    this.shockwaves.push({
      x: CENTER_X,
      y: CENTER_Y,
      radius: 90 * worldScale,
      maxRadius: 520 * worldScale,
      color: focusBall.color,
      alpha: 0.42,
      lineWidth: 3.5,
    });
  }

  private updateEffects(dt: number): void {
    if (this.screenShake > 0) {
      this.screenShake = Math.max(0, this.screenShake - dt * 28);
    }
    if (this.counterPop > 0) {
      this.counterPop = Math.max(0, this.counterPop - dt * 5.6);
    }

    // Rapidly tick down Custom Countdown ONLY during active gap/clarity windows
    if (
      this.config.centerCounterMode === 'custom-countdown' &&
      this.clarityCountdownTimeLeft > 0 &&
      !this.escapedAll
    ) {
      const stepDt = Math.min(dt, this.clarityCountdownTimeLeft);
      this.clarityCountdownTimeLeft = Math.max(0, this.clarityCountdownTimeLeft - stepDt);
      const prevDisplay = this.counterValue;
      this.counterFloat = Math.max(0, this.counterFloat - this.clarityCountdownRate * stepDt);
      const nextDisplay = Math.round(this.counterFloat);
      this.counterValue = nextDisplay;
      if (nextDisplay !== prevDisplay) {
        this.counterPop = Math.max(this.counterPop, 0.72);
      }
    }

    const worldScale =
      this.config.simulationMode === 'hyper-rings'
        ? 1 / Math.max(1e-9, this.cameraScale)
        : 1;

    let writeIdx = 0;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) continue;

      const drag = p.kind === 'confetti' ? 0.985 : 0.992;
      p.vx *= Math.pow(drag, dt * 60);
      p.vy *= Math.pow(drag, dt * 60);
      p.vy += (p.kind === 'shard' ? 420 : p.kind === 'confetti' ? 320 : 220) * worldScale * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.vRot * dt;
      p.alpha = Math.max(0, p.life / p.maxLife);

      this.particles[writeIdx++] = p;
    }
    this.particles.length = writeIdx;

    let swWrite = 0;
    for (let i = 0; i < this.shockwaves.length; i++) {
      const sw = this.shockwaves[i];
      const expandRate = (sw.maxRadius - sw.radius) * 5.2 + 95 * worldScale;
      sw.radius += expandRate * dt;
      sw.alpha -= dt * 1.45;
      if (sw.alpha <= 0 || sw.radius >= sw.maxRadius) continue;
      this.shockwaves[swWrite++] = sw;
    }
    this.shockwaves.length = swWrite;
  }
}

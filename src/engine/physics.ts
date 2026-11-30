import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  DEFAULT_BALL_SKINS,
  getRingColor,
  type BallSkinType,
  type SimulationConfig,
} from '../types/simulation';

export const CENTER_X = CANVAS_WIDTH / 2;
export const CENTER_Y = Math.round(CANVAS_HEIGHT * 0.515); // 989px — leaves clean room for top hook text
export const DEFAULT_OUTRO_DURATION = 2.0; // seconds after final ring breaks
const OUTRO_BURST_INTERVAL = 1.2; // periodic celebratory spark bursts during outro

const FIXED_DT = 1 / 240;
const MAX_FRAME_DT = 0.05;
const MAX_SPEED = 2350;
const MIN_BOUNCE_SPEED = 320;
const BOUNCE_SOUND_COOLDOWN = 0.036; // seconds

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

export interface PhysicsCallbacks {
  onBounce?: (event: BounceEvent) => void;
  onShatter?: (event: ShatterEvent) => void;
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
  public particles: Particle[] = [];
  public shockwaves: Shockwave[] = [];
  public activeRingIndex = 0;
  public bounceCount = 0;
  public elapsedTime = 0;
  public escapedAll = false;
  public escapeHoldTimer = 0;
  public completed = false;
  public winner: Ball | null = null;
  public screenShake = 0;
  public counterValue = 0;
  public counterPop = 0;

  private config: SimulationConfig;
  private callbacks: PhysicsCallbacks;
  private rng: () => number;
  private accumulator = 0;
  private trailTimer = 0;
  private bounceAudioCooldown = 0;
  private completionNotified = false;
  private counterFloat = 0;
  private clarityCountdownTimeLeft = 0;
  private clarityCountdownRate = 0;
  private outroBurstTimer = 0;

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
    for (let i = 0; i < this.rings.length; i++) {
      const ring = this.rings[i];
      const rc = getRingColor(nextConfig.colorTheme, i, this.rings.length);
      ring.color = rc.stroke;
      ring.glowColor = rc.glow;
      ring.hue = rc.hue;
      ring.gapAngle = gapRad;
      ring.angularVelocity = ring.baseSpeedFactor * nextConfig.rotationSpeed * ring.direction;
    }

    // Live-sync center counter mode or custom starting value
    if (
      prev.centerCounterMode !== nextConfig.centerCounterMode ||
      prev.customCountdownStart !== nextConfig.customCountdownStart
    ) {
      this.counterFloat =
        nextConfig.centerCounterMode === 'remaining-rings'
          ? Math.max(0, this.rings.length - this.activeRingIndex)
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

    this.rings = this.buildRings(cfg);
    this.balls = this.createInitialBalls(cfg, this.rings[0]);
    this.particles = [];
    this.shockwaves = [];
    this.activeRingIndex = 0;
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
    this.screenShake = 0;
    this.counterFloat =
      cfg.centerCounterMode === 'remaining-rings'
        ? this.rings.length
        : Math.max(0, Math.round(cfg.customCountdownStart));
    this.counterValue = Math.round(this.counterFloat);
    this.clarityCountdownTimeLeft = 0;
    this.clarityCountdownRate = 0;
    this.counterPop = 0;
    this.outroBurstTimer = 0;
  }

  public getStats(): SimulationStats {
    return {
      escapedRings: this.activeRingIndex,
      totalRings: this.rings.length,
      bounceCount: this.bounceCount,
      elapsedTime: this.elapsedTime,
      escapedAll: this.escapedAll,
      completed: this.completed,
      winnerName: this.winner ? this.winner.name : null,
    };
  }

  private buildRings(cfg: SimulationConfig): Ring[] {
    const count = Math.max(3, Math.min(30, Math.round(cfg.ringCount)));
    const minRadius = count > 20 ? 92 : count > 14 ? 105 : 118;
    const maxRadius = 472;
    const step = count > 1 ? (maxRadius - minRadius) / (count - 1) : 0;
    const thickness = Math.max(6.5, Math.min(13, step * 0.34 || 12));
    const gapRad = (cfg.gapSize * Math.PI) / 180;

    const basePhase = this.rng() * Math.PI * 2;
    const rings: Ring[] = [];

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
    const radius = cfg.ballSize;
    const balls: Ball[] = [];

    if (count === 1) {
      const skin = cfg.balls[0] ?? DEFAULT_BALL_SKINS[0];
      const launchSign = this.rng() < 0.5 ? -1 : 1;
      const angle =
        launchSign > 0
          ? -0.45 + (this.rng() - 0.5) * 0.5
          : Math.PI + 0.45 + (this.rng() - 0.5) * 0.5;
      const initialSpeed = 340 + this.rng() * 140;
      const jitterX = (this.rng() - 0.5) * 18;
      const jitterY = -16 + (this.rng() - 0.5) * 16;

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
      const initialSpeed = 350 + this.rng() * 150;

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

    // Record per-ball motion trail at ~120Hz cadence
    this.trailTimer += dt;
    if (this.trailTimer >= 1 / 120) {
      this.trailTimer = 0;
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

    this.updateEffects(dt);
  }

  private stepPhysics(dt: number): void {
    if (!this.completed) {
      this.elapsedTime += dt;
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

    // Integrate all balls (keep gentle gravity during outro so balls bounce vibrantly)
    const gravityScale = this.escapedAll ? 0.38 : 1;
    for (const ball of this.balls) {
      if (ball.hitFlash > 0) {
        ball.hitFlash = Math.max(0, ball.hitFlash - dt * 6);
      }
      ball.vy += this.config.gravity * gravityScale * dt;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
    }

    // Optional Ball-to-Ball elastic collisions (resolved before ring clamping to prevent tunneling)
    if (this.config.ballCollisions && this.balls.length > 1) {
      this.resolveBallCollisions();
    }

    // Check every ball against the active innermost ring (or viewport bounds if escaped)
    for (const ball of this.balls) {
      if (this.activeRingIndex < this.rings.length) {
        const ring = this.rings[this.activeRingIndex];
        const dx = ball.x - CENTER_X;
        const dy = ball.y - CENTER_Y;
        const dist = Math.hypot(dx, dy);
        const innerLimit = ring.radius - ring.thickness * 0.5;

        if (dist + ball.radius >= innerLimit && dist > 0.0001) {
          const ballAngle = Math.atan2(dy, dx);
          const halfGap = ring.gapAngle * 0.5;
          const angleDiff = Math.abs(shortestAngleDiff(ballAngle, ring.angle));

          if (angleDiff <= halfGap) {
            if (dist >= ring.radius - ball.radius * 0.35) {
              this.shatterRing(ring, ball);
            }
          } else if (dist > innerLimit) {
            this.shatterRing(ring, ball);
          } else {
            this.handleSolidRingBounce(ball, ring, dx, dy, dist, innerLimit);
          }
        }
      } else {
        // Keep escaped balls lively & bouncing crisply off the 1080x1920 viewport walls during outro
        const pad = ball.radius + 16;
        let hitEdge = false;
        let edgeX = ball.x;
        let edgeY = ball.y;
        let nx = 0;
        let ny = 0;

        if (ball.x < pad) {
          ball.x = pad;
          ball.vx = Math.abs(ball.vx) * 0.96;
          hitEdge = true;
          edgeX = 0;
          nx = 1;
        } else if (ball.x > CANVAS_WIDTH - pad) {
          ball.x = CANVAS_WIDTH - pad;
          ball.vx = -Math.abs(ball.vx) * 0.96;
          hitEdge = true;
          edgeX = CANVAS_WIDTH;
          nx = -1;
        }

        if (ball.y < pad) {
          ball.y = pad;
          ball.vy = Math.abs(ball.vy) * 0.96;
          hitEdge = true;
          edgeY = 0;
          ny = 1;
        } else if (ball.y > CANVAS_HEIGHT - pad) {
          ball.y = CANVAS_HEIGHT - pad;
          // Lively floor bounce so balls stay soaring through 5-10s outros
          ball.vy = -Math.max(580, Math.abs(ball.vy) * 0.97);
          hitEdge = true;
          edgeY = CANVAS_HEIGHT;
          ny = -1;
        }

        if (hitEdge) {
          const speed = Math.hypot(ball.vx, ball.vy);
          if (speed < 520 && speed > 0.001) {
            const boost = 520 / speed;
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
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > MAX_SPEED) {
      const scale = MAX_SPEED / speed;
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

    if (Math.abs(newVt) < 35) {
      newVt += (ring.direction || 1) * 45;
    }

    let vx = nx * newVn + tx * newVt;
    let vy = ny * newVn + ty * newVt;

    if (this.config.speedUpOnBounce) {
      vx *= 1.022;
      vy *= 1.022;
    }

    const speed = Math.hypot(vx, vy);
    const minSpeed = this.config.bounciness >= 0.94 ? MIN_BOUNCE_SPEED : 140;
    if (speed > MAX_SPEED) {
      const scale = MAX_SPEED / speed;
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
      const maxAllowedRadius = Math.min(72, Math.max(this.config.ballSize, innerLimit * 0.42));
      ball.radius = Math.min(maxAllowedRadius, ball.radius + this.config.growthPerBounce);
      const nextClamped = Math.max(0, innerLimit - ball.radius);
      ball.x = CENTER_X + nx * nextClamped;
      ball.y = CENTER_Y + ny * nextClamped;
    }

    this.bounceCount++;
    ring.flash = 1;
    ball.hitFlash = 1;
    this.screenShake = Math.min(8, this.screenShake + Math.min(3.5, vDotN / 550));

    const impactX = CENTER_X + nx * innerLimit;
    const impactY = CENTER_Y + ny * innerLimit;
    const sparkColor = this.balls.length > 1 ? ball.color : ring.color;
    this.spawnBounceSparks(impactX, impactY, -nx, -ny, sparkColor, Math.min(1, vDotN / 900));

    if (this.bounceAudioCooldown <= 0) {
      this.bounceAudioCooldown = BOUNCE_SOUND_COOLDOWN;
      const pan = Math.max(-0.85, Math.min(0.85, dx / 480));
      const intensity = Math.max(0.25, Math.min(1, vDotN / 1050));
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

    this.screenShake = Math.min(14, this.screenShake + (isFinal ? 12 : 5.5));

    const halfGap = ring.gapAngle * 0.5;
    const solidSpan = Math.PI * 2 - ring.gapAngle;
    const shardCount = isFinal ? 40 : 32;

    for (let i = 0; i < shardCount; i++) {
      const frac = (i + 0.5) / shardCount;
      const theta = ring.angle + halfGap + frac * solidSpan;
      const px = CENTER_X + Math.cos(theta) * ring.radius;
      const py = CENTER_Y + Math.sin(theta) * ring.radius;

      const radialSpeed = 140 + this.rng() * 340 + (isFinal ? 180 : 0);
      const tangentJitter = (this.rng() - 0.5) * 160;
      const vx = Math.cos(theta) * radialSpeed - Math.sin(theta) * tangentJitter;
      const vy = Math.sin(theta) * radialSpeed + Math.cos(theta) * tangentJitter - 60;

      const isArcShard = i % 2 === 0;
      const maxLife = 0.55 + this.rng() * 0.55;

      this.particles.push({
        x: px,
        y: py,
        vx,
        vy,
        size: isArcShard ? ring.thickness * 0.85 : 3.5 + this.rng() * 5.5,
        color: ring.color,
        alpha: 1,
        life: maxLife,
        maxLife,
        kind: isArcShard ? 'shard' : 'spark',
        rotation: theta + Math.PI / 2,
        vRot: (this.rng() - 0.5) * 8,
        length: isArcShard ? 14 + this.rng() * 18 : 0,
      });
    }

    this.shockwaves.push({
      x: CENTER_X,
      y: CENTER_Y,
      radius: ring.radius,
      maxRadius: ring.radius + (isFinal ? 240 : 85),
      color: isFinal ? escapingBall.color : ring.color,
      alpha: isFinal ? 0.92 : 0.65,
      lineWidth: isFinal ? 8 : 4,
    });

    const pan = Math.max(-0.85, Math.min(0.85, (escapingBall.x - CENTER_X) / 480));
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
      this.winner = escapingBall;
      this.spawnCelebrationBurst(escapingBall);
    }
  }

  private spawnBounceSparks(
    x: number,
    y: number,
    inwardNx: number,
    inwardNy: number,
    color: string,
    intensity: number
  ): void {
    const count = Math.round(8 + intensity * 8);
    const baseAngle = Math.atan2(inwardNy, inwardNx);

    for (let i = 0; i < count; i++) {
      const spread = (this.rng() - 0.5) * 1.9;
      const angle = baseAngle + spread;
      const speed = (130 + this.rng() * 340) * (0.65 + intensity * 0.65);
      const maxLife = 0.24 + this.rng() * 0.34;

      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2.5 + this.rng() * 4,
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
    const burstCount = 125;
    for (let i = 0; i < burstCount; i++) {
      const angle = this.rng() * Math.PI * 2;
      const speed = 220 + this.rng() * 800;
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
        vy: Math.sin(angle) * speed - 120,
        size: 4 + this.rng() * 7,
        color,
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
      x: winner.x,
      y: winner.y,
      radius: winner.radius,
      maxRadius: 460,
      color: '#ffffff',
      alpha: 0.95,
      lineWidth: 7,
    });
    this.shockwaves.push({
      x: CENTER_X,
      y: CENTER_Y,
      radius: 472,
      maxRadius: 780,
      color: winner.color,
      alpha: 0.8,
      lineWidth: 5,
    });
  }

  private spawnOutroPulseBurst(): void {
    const focusBall = this.winner ?? this.balls[0];
    if (!focusBall) return;

    // Periodic subtle celebratory fireworks around the ball & center so 5-10s drops stay kinetic
    const count = 28;
    for (let i = 0; i < count; i++) {
      const angle = this.rng() * Math.PI * 2;
      const speed = 150 + this.rng() * 440;
      const rc = getRingColor(this.config.colorTheme, Math.floor(this.rng() * 12), 12);
      const maxLife = 0.65 + this.rng() * 0.65;
      const fromCenter = i % 3 === 0;
      const ox = fromCenter ? CENTER_X + (this.rng() - 0.5) * 260 : focusBall.x;
      const oy = fromCenter ? CENTER_Y + (this.rng() - 0.5) * 140 : focusBall.y;

      this.particles.push({
        x: ox,
        y: oy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 70,
        size: 3 + this.rng() * 4.5,
        color: i % 4 === 0 ? '#ffffff' : i % 2 === 0 ? focusBall.color : rc.stroke,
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
      y: CENTER_Y,
      radius: 90,
      maxRadius: 520,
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

    let writeIdx = 0;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) continue;

      const drag = p.kind === 'confetti' ? 0.985 : 0.992;
      p.vx *= Math.pow(drag, dt * 60);
      p.vy *= Math.pow(drag, dt * 60);
      p.vy += (p.kind === 'shard' ? 420 : p.kind === 'confetti' ? 320 : 220) * dt;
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
      const expandRate = (sw.maxRadius - sw.radius) * 5.2 + 95;
      sw.radius += expandRate * dt;
      sw.alpha -= dt * 1.45;
      if (sw.alpha <= 0 || sw.radius >= sw.maxRadius) continue;
      this.shockwaves[swWrite++] = sw;
    }
    this.shockwaves.length = swWrite;
  }
}

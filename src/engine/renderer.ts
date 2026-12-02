import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  resolveHookText,
  type SimulationConfig,
} from '../types/simulation';
import { drawVectorFlagOnCanvas, isSupportedVectorFlag } from './flags';
import { CENTER_X, CENTER_Y, type Ball, type PhysicsEngine } from './physics';

const ORPHAN_TOKEN_REGEX = /^[\p{Extended_Pictographic}\p{Emoji_Presentation}?!.,…]+$/u;

function isOrphanToken(word: string): boolean {
  const cleaned = word.replaceAll('\u200d', '').replaceAll('\ufe0f', '');
  return cleaned.length > 0 && ORPHAN_TOKEN_REGEX.test(cleaned);
}

function tokenizeWithGluedTrailers(text: string): string[] {
  const raw = text.trim().split(/\s+/).filter(Boolean);
  if (raw.length <= 1) return raw;

  const tokens: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const word = raw[i];
    // Glue standalone emoji/punctuation tokens (e.g. "👇", "🔥", "😱") to the previous word
    // so an emoji is never orphaned alone on a second line.
    if (tokens.length > 0 && isOrphanToken(word)) {
      tokens[tokens.length - 1] = `${tokens[tokens.length - 1]} ${word}`;
    } else {
      tokens.push(word);
    }
  }
  return tokens;
}

function wrapTokensBalanced(
  ctx: CanvasRenderingContext2D,
  tokens: string[],
  maxWidth: number
): string[] {
  if (tokens.length === 0) return [];
  const joined = tokens.join(' ');
  if (ctx.measureText(joined).width <= maxWidth) {
    return [joined];
  }

  // Try balanced 2-line split first (minimizes width difference, avoids awkward 1-word orphans)
  if (tokens.length >= 2) {
    let bestSplit: [string, string] | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    for (let split = 1; split < tokens.length; split++) {
      const line1 = tokens.slice(0, split).join(' ');
      const line2 = tokens.slice(split).join(' ');
      const w1 = ctx.measureText(line1).width;
      const w2 = ctx.measureText(line2).width;
      if (w1 <= maxWidth && w2 <= maxWidth) {
        const diff = Math.abs(w1 - w2);
        // Penalize single-short-token second lines slightly so two lines look balanced
        const orphanPenalty = split === tokens.length - 1 && tokens[split].length <= 4 ? 140 : 0;
        const score = diff + orphanPenalty;
        if (score < bestScore) {
          bestScore = score;
          bestSplit = [line1, line2];
        }
      }
    }

    if (bestSplit) {
      return bestSplit;
    }
  }

  // Fallback greedy wrap for 3+ lines
  const lines: string[] = [];
  let current = tokens[0];
  for (let i = 1; i < tokens.length; i++) {
    const candidate = `${current} ${tokens[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = tokens[i];
    }
  }
  lines.push(current);
  return lines.slice(0, 3);
}

function layoutHookText(
  ctx: CanvasRenderingContext2D,
  text: string,
  baseFontSize: number,
  maxWidth: number
): { fontSize: number; lines: string[] } {
  const fontFamily =
    '"Space Grotesk", "Inter", "Apple Color Emoji", "Segoe UI Emoji", system-ui, sans-serif';
  const tokens = tokenizeWithGluedTrailers(text);
  if (tokens.length === 0) {
    return { fontSize: baseFontSize, lines: [] };
  }

  const singleLineText = tokens.join(' ');
  ctx.font = `800 ${baseFontSize}px ${fontFamily}`;
  const fullWidth = ctx.measureText(singleLineText).width;

  // If it already fits on 1 line, keep exact baseFontSize
  if (fullWidth <= maxWidth) {
    return { fontSize: baseFontSize, lines: [singleLineText] };
  }

  // If it's only slightly wider than maxWidth (up to ~24% over), gently scale font size down
  // so punchy captions like "Who escapes 15 rings first? 👇" stay on one crisp line
  if (fullWidth <= maxWidth * 1.24) {
    const scaledSize = Math.max(30, Math.floor((baseFontSize * maxWidth) / fullWidth));
    ctx.font = `800 ${scaledSize}px ${fontFamily}`;
    if (ctx.measureText(singleLineText).width <= maxWidth) {
      return { fontSize: scaledSize, lines: [singleLineText] };
    }
  }

  // Otherwise wrap cleanly with balanced lines, gently scaling down if any line still overflows
  let fontSize = baseFontSize;
  let lines = wrapTokensBalanced(ctx, tokens, maxWidth);

  while (fontSize > 30) {
    ctx.font = `800 ${fontSize}px ${fontFamily}`;
    lines = wrapTokensBalanced(ctx, tokens, maxWidth);
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    if (widest <= maxWidth) break;
    fontSize -= 2;
  }

  return { fontSize, lines };
}

export class CanvasRenderer {
  private imageCache = new Map<string, HTMLImageElement>();

  private getCachedImage(dataUrl: string): HTMLImageElement | null {
    let img = this.imageCache.get(dataUrl);
    if (!img) {
      img = new Image();
      img.src = dataUrl;
      this.imageCache.set(dataUrl, img);
      // Bound cache size if user experiments with many uploads
      if (this.imageCache.size > 24) {
        const firstKey = this.imageCache.keys().next().value;
        if (firstKey) this.imageCache.delete(firstKey);
      }
    }
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    engine: PhysicsEngine,
    config: SimulationConfig
  ): void {
    const scaleX = ctx.canvas.width / CANVAS_WIDTH;
    const scaleY = ctx.canvas.height / CANVAS_HEIGHT;

    ctx.save();
    if (scaleX !== 1 || scaleY !== 1) {
      ctx.scale(scaleX, scaleY);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // 1. Background fill
    ctx.fillStyle = config.backgroundColor;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // 2. Subtle ambient radial studio glow behind the rings
    const activeRing = engine.rings[engine.activeRingIndex];
    const ambientHue = activeRing ? activeRing.hue : 210;
    const ambientGrad = ctx.createRadialGradient(
      CENTER_X,
      CENTER_Y,
      30,
      CENTER_X,
      CENTER_Y,
      640
    );
    ambientGrad.addColorStop(0, `hsla(${ambientHue.toFixed(0)}, 85%, 52%, 0.11)`);
    ambientGrad.addColorStop(0.55, `hsla(${ambientHue.toFixed(0)}, 70%, 40%, 0.03)`);
    ambientGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = ambientGrad;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // 3. Optional crisp studio grid
    if (config.showGrid) {
      this.drawStudioGrid(ctx);
    }

    // 3.5 Giant Center Countdown behind rings & balls
    if (config.showCenterCounter && !engine.escapedAll) {
      this.drawCenterCounter(ctx, engine, config);
    }

    // Apply subtle impact screen shake to the simulation layer only (keep text crisp)
    ctx.save();
    if (engine.screenShake > 0.1) {
      const shakeAngle = engine.elapsedTime * 137.5;
      const sx = Math.cos(shakeAngle) * engine.screenShake;
      const sy = Math.sin(shakeAngle * 1.3) * engine.screenShake;
      ctx.translate(sx, sy);
    }

    // 4. Shockwaves
    this.drawShockwaves(ctx, engine);

    // 5. Concentric neon rings
    this.drawRings(ctx, engine, config);

    // 6. Particles (impact sparks, shattered ring shards, confetti)
    this.drawParticles(ctx, engine, config);

    // 7. All balls' glowing motion trails (projected through cameraScale)
    for (const ball of engine.balls) {
      this.drawBallTrail(ctx, ball, engine.cameraScale, config);
    }

    // 8. All balls (projected through cameraScale)
    for (const ball of engine.balls) {
      this.drawBall(ctx, ball, engine.cameraScale, config);
    }

    ctx.restore(); // end shake layer

    // 9. Progress pill / ring counter
    this.drawProgressBadge(ctx, engine);

    // 10. Top Hook Text Overlay with dynamic {rings} template substitution
    if (config.showHookText && config.hookText.trim().length > 0) {
      this.drawHookText(ctx, config);
    }

    // 11. Celebratory Escape / Multi-Ball Winner Banner + High-Conversion Outro CTA
    if (engine.escapedAll) {
      if (config.ballCount > 1 && engine.winner) {
        this.drawWinnerBanner(ctx, engine, engine.winner);
      } else {
        this.drawEscapeBanner(ctx, engine);
      }

      if (config.showOutroCta) {
        this.drawOutroCtaBanner(ctx, engine);
      }
    }

    // 12. Bottom Watermark
    if (config.showWatermark) {
      this.drawWatermark(ctx);
    }

    ctx.restore();
  }

  private drawStudioGrid(ctx: CanvasRenderingContext2D): void {
    const spacing = 72;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.038)';
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (let x = spacing; x < CANVAS_WIDTH; x += spacing) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, CANVAS_HEIGHT);
    }
    for (let y = spacing; y < CANVAS_HEIGHT; y += spacing) {
      ctx.moveTo(0, y);
      ctx.lineTo(CANVAS_WIDTH, y);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.setLineDash([8, 14]);
    ctx.beginPath();
    ctx.moveTo(CENTER_X, 340);
    ctx.lineTo(CENTER_X, 1640);
    ctx.moveTo(40, CENTER_Y);
    ctx.lineTo(CANVAS_WIDTH - 40, CENTER_Y);
    ctx.stroke();
    ctx.restore();
  }

  private drawShockwaves(ctx: CanvasRenderingContext2D, engine: PhysicsEngine): void {
    if (engine.shockwaves.length === 0) return;
    const scale = engine.cameraScale;
    ctx.save();
    for (const sw of engine.shockwaves) {
      const screenR = sw.radius * scale;
      if (screenR > 1250 || screenR < 1) continue;
      const sx = CENTER_X + (sw.x - CENTER_X) * scale;
      const sy = CENTER_Y + (sw.y - CENTER_Y) * scale;
      ctx.globalAlpha = Math.max(0, sw.alpha);
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = sw.lineWidth;
      ctx.shadowColor = sw.color;
      ctx.shadowBlur = 20;
      ctx.beginPath();
      ctx.arc(sx, sy, screenR, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawRings(
    ctx: CanvasRenderingContext2D,
    engine: PhysicsEngine,
    config: SimulationConfig
  ): void {
    // Hyper-Rings Infinite-Tunnel Zoom Renderer with strict viewport culling (< 1200px screen radius)
    if (config.simulationMode === 'hyper-rings') {
      const scale = engine.cameraScale;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.shadowBlur = 0;

      const total = engine.rings.length;
      for (let i = engine.activeRingIndex; i < total; i++) {
        const ring = engine.rings[i];
        if (ring.broken) continue;

        const screenR = ring.radius * scale;
        // Strict viewport culling for locked 60 FPS even with 500 rings
        if (screenR > 1200) break;
        if (screenR < 4) continue;

        const isActive = i === engine.activeRingIndex;
        const halfGap = ring.gapAngle * 0.5;
        const startAngle = ring.angle + halfGap;
        const endAngle = ring.angle + Math.PI * 2 - halfGap;

        // Crisp separated neon strokes (2.2px-4.2px screen width) with clear dark gaps between CD tracks
        const baseWidth = Math.max(2.2, Math.min(4.2, ring.thickness * scale));
        const depthFade = screenR > 760 ? Math.max(0.32, 1 - (screenR - 760) / 520) : 1;

        ctx.globalAlpha = (isActive ? 1 : 0.88) * depthFade;
        ctx.strokeStyle = ring.color;
        ctx.lineWidth = isActive ? baseWidth + 1.2 + ring.flash * 2.5 : baseWidth;
        ctx.beginPath();
        ctx.arc(CENTER_X, CENTER_Y, screenR, startAngle, endAngle, false);
        ctx.stroke();

        // Crisp bright inner sheen on the active innermost ring & bounce flash
        if (isActive) {
          ctx.globalAlpha = 0.32 + ring.flash * 0.65;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(1.5, baseWidth * 0.36);
          ctx.beginPath();
          ctx.arc(CENTER_X, CENTER_Y, screenR, startAngle, endAngle, false);
          ctx.stroke();
        }
      }

      ctx.restore();
      return;
    }

    ctx.save();
    ctx.lineCap = 'round';

    for (let i = engine.rings.length - 1; i >= engine.activeRingIndex; i--) {
      const ring = engine.rings[i];
      if (ring.broken) continue;

      const isActive = i === engine.activeRingIndex;
      const halfGap = ring.gapAngle * 0.5;
      const startAngle = ring.angle + halfGap;
      const endAngle = ring.angle + Math.PI * 2 - halfGap;

      const depthAlpha = isActive ? 1 : 0.78;
      const glowScale = Math.max(0.25, config.ballGlow / 75);

      ctx.save();
      ctx.globalAlpha = depthAlpha;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = ring.thickness + (ring.flash > 0 ? ring.flash * 3.5 : 0);
      ctx.shadowColor = ring.glowColor;
      ctx.shadowBlur = (isActive ? 26 : 14) * glowScale + ring.flash * 22;

      ctx.beginPath();
      ctx.arc(CENTER_X, CENTER_Y, ring.radius, startAngle, endAngle, false);
      ctx.stroke();

      if (isActive || ring.flash > 0.05) {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.28 + ring.flash * 0.6})`;
        ctx.lineWidth = Math.max(2, ring.thickness * 0.28);
        ctx.beginPath();
        ctx.arc(CENTER_X, CENTER_Y, ring.radius, startAngle, endAngle, false);
        ctx.stroke();
      }

      ctx.restore();
    }

    ctx.restore();
  }

  private drawParticles(
    ctx: CanvasRenderingContext2D,
    engine: PhysicsEngine,
    config: SimulationConfig
  ): void {
    if (engine.particles.length === 0) return;
    const isHyper = config.simulationMode === 'hyper-rings';
    const scale = engine.cameraScale;
    ctx.save();

    if (isHyper && !engine.escapedAll) {
      // Zero-shadow fast screen-projected spark batch for locked 60fps shredding
      ctx.shadowBlur = 0;
      for (const p of engine.particles) {
        const sx = CENTER_X + (p.x - CENTER_X) * scale;
        const sy = CENTER_Y + (p.y - CENTER_Y) * scale;
        if (sx < -60 || sx > CANVAS_WIDTH + 60 || sy < -60 || sy > CANVAS_HEIGHT + 60) {
          continue;
        }
        const sr = Math.max(1.2, Math.min(10, p.size * scale)) * (0.45 + 0.55 * p.alpha);
        ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha));
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    for (const p of engine.particles) {
      const sx = CENTER_X + (p.x - CENTER_X) * scale;
      const sy = CENTER_Y + (p.y - CENTER_Y) * scale;
      if (sx < -80 || sx > CANVAS_WIDTH + 80 || sy < -80 || sy > CANVAS_HEIGHT + 80) {
        continue;
      }
      const sSize = Math.max(1.5, Math.min(18, p.size * scale));
      const sLength = Math.max(4, Math.min(36, p.length * scale));

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha));
      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = p.kind === 'shard' ? 14 : 10;

      if (p.kind === 'shard') {
        ctx.translate(sx, sy);
        ctx.rotate(p.rotation);
        ctx.lineWidth = sSize;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-sLength * 0.5, 0);
        ctx.lineTo(sLength * 0.5, 0);
        ctx.stroke();
      } else if (p.kind === 'confetti') {
        ctx.translate(sx, sy);
        ctx.rotate(p.rotation);
        ctx.fillRect(-sLength * 0.5, -sSize * 0.45, sLength, sSize * 0.9);
      } else {
        ctx.beginPath();
        ctx.arc(sx, sy, sSize * (0.45 + 0.55 * p.alpha), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.restore();
  }

  private drawBallTrail(
    ctx: CanvasRenderingContext2D,
    ball: Ball,
    cameraScale: number,
    config: SimulationConfig
  ): void {
    const trail = ball.trail;
    if (trail.length < 2 || config.trailLength <= 0) return;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const len = trail.length;
    for (let i = 1; i < len; i++) {
      const prev = trail[i - 1];
      const curr = trail[i];
      const t = i / (len - 1);
      const alpha = t * t * 0.56;
      const screenRadius = Math.max(8, curr.radius * cameraScale);
      const width = screenRadius * 2 * (0.22 + t * 0.66);

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = ball.color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(
        CENTER_X + (prev.x - CENTER_X) * cameraScale,
        CENTER_Y + (prev.y - CENTER_Y) * cameraScale
      );
      ctx.lineTo(
        CENTER_X + (curr.x - CENTER_X) * cameraScale,
        CENTER_Y + (curr.y - CENTER_Y) * cameraScale
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawBall(
    ctx: CanvasRenderingContext2D,
    ball: Ball,
    cameraScale: number,
    config: SimulationConfig
  ): void {
    const glowFactor = config.ballGlow / 100;
    const accentColor = ball.color;

    // Project ball into crisp screen space with a guaranteed minimum visible radius
    const sx = CENTER_X + (ball.x - CENTER_X) * cameraScale;
    const sy = CENTER_Y + (ball.y - CENTER_Y) * cameraScale;
    const sr = Math.max(10, Math.min(82, ball.radius * cameraScale));
    const screenBall: Ball =
      cameraScale === 1 ? ball : { ...ball, x: sx, y: sy, radius: sr };

    ctx.save();

    // Outer ambient glow halo matching the ball's assigned neon color
    if (glowFactor > 0.02) {
      const haloRadius = sr * (2.15 + glowFactor * 1.85);
      const halo = ctx.createRadialGradient(sx, sy, sr * 0.35, sx, sy, haloRadius);
      halo.addColorStop(0, accentColor);
      halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.globalAlpha = 0.24 + glowFactor * 0.34 + ball.hitFlash * 0.2;
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sx, sy, haloRadius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1;

    if (ball.skinType === 'image' && ball.imageDataUrl) {
      const img = this.getCachedImage(ball.imageDataUrl);
      if (img) {
        this.drawImageBall(ctx, screenBall, img, glowFactor);
        ctx.restore();
        return;
      }
    }

    if (ball.skinType === 'emoji' && ball.emoji.trim().length > 0) {
      this.drawEmojiBall(ctx, screenBall, glowFactor);
      ctx.restore();
      return;
    }

    // Default: Solid Neon Sphere with bright specular core
    ctx.shadowColor = accentColor;
    ctx.shadowBlur = glowFactor * 40 + ball.hitFlash * 18;

    const sphereGrad = ctx.createRadialGradient(
      sx - sr * 0.32,
      sy - sr * 0.32,
      sr * 0.1,
      sx,
      sy,
      sr
    );
    sphereGrad.addColorStop(0, '#ffffff');
    sphereGrad.addColorStop(0.42, accentColor);
    sphereGrad.addColorStop(1, accentColor);

    ctx.fillStyle = sphereGrad;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();

    // Crisp specular white rim
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = Math.max(2, sr * 0.09);
    ctx.beginPath();
    ctx.arc(sx, sy, sr - 1, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private drawEmojiBall(
    ctx: CanvasRenderingContext2D,
    ball: Ball,
    glowFactor: number
  ): void {
    const r = ball.radius;

    ctx.save();
    ctx.shadowColor = ball.color;
    ctx.shadowBlur = glowFactor * 34 + ball.hitFlash * 16;
    ctx.fillStyle = '#111118';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, r, 0, Math.PI * 2);
    ctx.fill();

    // Use HD vector flag rendering for supported country flags (crisp on Windows & all OSes)
    ctx.shadowBlur = 0;
    const drewFlag = drawVectorFlagOnCanvas(
      ctx,
      ball.emoji,
      ball.x,
      ball.y,
      Math.max(2, r - 2)
    );

    if (!drewFlag) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, Math.max(2, r - 2.5), 0, Math.PI * 2);
      ctx.clip();

      ctx.fillStyle = '#ffffff';
      const fontSize = Math.round(r * 1.38);
      ctx.font = `${fontSize}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ball.emoji.trim(), ball.x, ball.y + r * 0.06);
      ctx.restore();
    }

    // Glowing neon border ring
    ctx.shadowColor = ball.color;
    ctx.shadowBlur = glowFactor * 24 + 8;
    ctx.strokeStyle = ball.color;
    ctx.lineWidth = Math.max(3, r * 0.14);
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, r - ctx.lineWidth * 0.4, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle crisp inner highlight
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, r - 1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawImageBall(
    ctx: CanvasRenderingContext2D,
    ball: Ball,
    img: HTMLImageElement,
    glowFactor: number
  ): void {
    const r = ball.radius;

    ctx.save();
    // Circular clip with cover-crop so rectangular photos never distort
    ctx.save();
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, r, 0, Math.PI * 2);
    ctx.clip();

    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const minSide = Math.min(iw, ih);
    const sx = (iw - minSide) * 0.5;
    const sy = (ih - minSide) * 0.5;
    ctx.drawImage(img, sx, sy, minSide, minSide, ball.x - r, ball.y - r, r * 2, r * 2);
    ctx.restore();

    // Glowing neon border ring around the circular photo
    ctx.shadowColor = ball.color;
    ctx.shadowBlur = glowFactor * 28 + 10 + ball.hitFlash * 14;
    ctx.strokeStyle = ball.color;
    ctx.lineWidth = Math.max(3.5, r * 0.16);
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, r - ctx.lineWidth * 0.35, 0, Math.PI * 2);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, r - 0.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawCenterCounter(
    ctx: CanvasRenderingContext2D,
    engine: PhysicsEngine,
    config: SimulationConfig
  ): void {
    const display = String(Math.max(0, Math.round(engine.counterValue)));
    const digits = display.length;
    const pop = engine.counterPop;

    if (config.simulationMode === 'hyper-rings') {
      // Crisp bold screen-space counter dead-center inside the ~225px hollow inner arena
      const baseSize = digits <= 2 ? 176 : digits === 3 ? 142 : digits === 4 ? 112 : 88;
      const scale = 1 + pop * 0.12;
      const activeRing = engine.rings[engine.activeRingIndex];

      ctx.save();
      ctx.translate(CENTER_X, CENTER_Y);
      ctx.scale(scale, scale);

      ctx.font = `800 ${baseSize}px "Space Grotesk", "Inter", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = activeRing ? activeRing.glowColor : 'rgba(56, 189, 248, 0.55)';
      ctx.shadowBlur = 20 + pop * 20;
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.24 + pop * 0.22).toFixed(3)})`;
      ctx.fillText(display, 0, 6);
      ctx.restore();
      return;
    }

    const baseSize =
      digits <= 2 ? 270 : digits === 3 ? 215 : digits === 4 ? 172 : 142;

    // Smooth ease-out scale pop whenever the number decrements
    const scale = 1 + pop * 0.16;
    const alpha = 0.15 + pop * 0.11;

    ctx.save();
    ctx.translate(CENTER_X, CENTER_Y);
    ctx.scale(scale, scale);

    ctx.font = `800 ${baseSize}px "Space Grotesk", "Inter", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;

    if (pop > 0.05) {
      const activeRing = engine.rings[engine.activeRingIndex];
      ctx.shadowColor = activeRing ? activeRing.glowColor : 'rgba(255, 255, 255, 0.35)';
      ctx.shadowBlur = pop * 28;
    }

    ctx.fillText(display, 0, 8);
    ctx.restore();
  }

  private drawProgressBadge(ctx: CanvasRenderingContext2D, engine: PhysicsEngine): void {
    const escaped = engine.activeRingIndex;
    const total = engine.rings.length;
    const label = engine.escapedAll
      ? `ESCAPED ALL ${total} RINGS`
      : `RINGS BROKEN  ${escaped} / ${total}`;

    ctx.save();
    ctx.font = '600 26px "JetBrains Mono", ui-monospace, monospace';
    const textWidth = ctx.measureText(label).width;
    const padX = 28;
    const pillW = textWidth + padX * 2;
    const pillH = 54;
    const pillX = CENTER_X - pillW / 2;
    const pillY = 1545;

    ctx.fillStyle = 'rgba(15, 15, 22, 0.72)';
    ctx.strokeStyle = engine.escapedAll
      ? 'rgba(52, 211, 153, 0.55)'
      : 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 999);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = engine.escapedAll ? '#6ee7b7' : 'rgba(244, 244, 245, 0.88)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, CENTER_X, pillY + pillH / 2 + 1);
    ctx.restore();
  }

  private drawHookText(ctx: CanvasRenderingContext2D, config: SimulationConfig): void {
    const resolvedText = resolveHookText(config.hookText, config.ringCount);
    if (!resolvedText.trim()) return;

    ctx.save();
    const baseFontSize = Math.max(32, Math.min(104, config.hookFontSize));
    const maxTextWidth = CANVAS_WIDTH - 120;
    const { fontSize, lines } = layoutHookText(ctx, resolvedText, baseFontSize, maxTextWidth);
    if (lines.length === 0) {
      ctx.restore();
      return;
    }

    ctx.font = `800 ${fontSize}px "Space Grotesk", "Inter", "Apple Color Emoji", "Segoe UI Emoji", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const lineHeight = fontSize * 1.22;
    const startY = 235 - ((lines.length - 1) * lineHeight) / 2;

    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#ffffff';

    lines.forEach((line, idx) => {
      const y = startY + idx * lineHeight;
      ctx.lineWidth = Math.max(5, fontSize * 0.11);
      ctx.strokeStyle = 'rgba(6, 6, 12, 0.72)';
      ctx.lineJoin = 'round';
      ctx.strokeText(line, CENTER_X, y);
      ctx.fillText(line, CENTER_X, y);
    });

    ctx.restore();
  }

  private drawEscapeBanner(ctx: CanvasRenderingContext2D, engine: PhysicsEngine): void {
    const t = Math.min(1, engine.escapeHoldTimer / 0.35);
    const popIn = 0.86 + 0.14 * (1 - Math.pow(1 - t, 3));
    const pulse = 0.5 + 0.5 * Math.sin(engine.escapeHoldTimer * Math.PI * 2.2);
    const scale = popIn * (1 + pulse * 0.032);
    const glowColor = engine.winner?.color || '#38bdf8';

    ctx.save();
    ctx.translate(CENTER_X, CENTER_Y);
    ctx.scale(scale, scale);
    ctx.globalAlpha = t;

    ctx.font = '800 86px "Space Grotesk", "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 28 + pulse * 30;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('ESCAPED!', 0, 0);

    // Subtle secondary glow bloom pass
    ctx.globalAlpha = t * (0.28 + pulse * 0.25);
    ctx.shadowBlur = 46 + pulse * 24;
    ctx.fillText('ESCAPED!', 0, 0);

    ctx.restore();
  }

  private drawWinnerBanner(
    ctx: CanvasRenderingContext2D,
    engine: PhysicsEngine,
    winner: Ball
  ): void {
    const t = Math.min(1, engine.escapeHoldTimer / 0.32);
    const eased = 1 - Math.pow(1 - t, 3);
    const pulse = 0.5 + 0.5 * Math.sin(engine.escapeHoldTimer * Math.PI * 2.2);
    const scale = (0.78 + 0.22 * eased) * (1 + pulse * 0.024);

    const cleanName = winner.name.trim();
    const hasVectorFlag =
      winner.skinType === 'emoji' && isSupportedVectorFlag(winner.emoji);
    const emojiPart =
      winner.skinType === 'emoji' && !hasVectorFlag && winner.emoji.trim()
        ? `${winner.emoji.trim()} `
        : '';
    const displayTitle = cleanName
      ? `🏆 ${emojiPart}${cleanName.toUpperCase()} WINS!`
      : `🏆 ${emojiPart || 'WINNER '}WINS!`;

    ctx.save();
    ctx.translate(CENTER_X, CENTER_Y);
    ctx.scale(scale, scale);
    ctx.globalAlpha = Math.min(1, t * 1.4);

    // Determine dynamic font size to fit nicely within the 1080px canvas
    let fontSize = 58;
    ctx.font = `800 ${fontSize}px "Space Grotesk", "Inter", "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
    const maxBannerTextW = 740;
    while (ctx.measureText(displayTitle).width > maxBannerTextW && fontSize > 34) {
      fontSize -= 2;
      ctx.font = `800 ${fontSize}px "Space Grotesk", "Inter", "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
    }

    const avatarImg =
      winner.skinType === 'image' && winner.imageDataUrl
        ? this.getCachedImage(winner.imageDataUrl)
        : null;
    const showCircularBadge = Boolean(avatarImg) || hasVectorFlag;
    const avatarSize = showCircularBadge ? 74 : 0;
    const avatarGap = showCircularBadge ? 22 : 0;

    const textW = ctx.measureText(displayTitle).width;
    const contentW = avatarSize + avatarGap + textW;
    const padX = 54;
    const cardW = Math.min(960, Math.max(460, contentW + padX * 2));
    const cardH = 152;

    // Glowing dark glass card with rhythmic neon pulse
    ctx.save();
    ctx.shadowColor = winner.color;
    ctx.shadowBlur = 42 + pulse * 26;
    ctx.fillStyle = 'rgba(10, 10, 18, 0.90)';
    ctx.strokeStyle = winner.color;
    ctx.lineWidth = 5 + pulse * 1.2;
    ctx.beginPath();
    ctx.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 36);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Subtle top sheen border
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-cardW / 2 + 4, -cardH / 2 + 4, cardW - 8, cardH - 8, 32);
    ctx.stroke();

    const startX = -contentW / 2;

    // Circular winner badge (Custom Image OR HD Vector Flag)
    if (showCircularBadge) {
      const cx = startX + avatarSize / 2;
      const cy = 0;
      const r = avatarSize / 2;

      if (avatarImg) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.clip();
        const iw = avatarImg.naturalWidth;
        const ih = avatarImg.naturalHeight;
        const minSide = Math.min(iw, ih);
        ctx.drawImage(
          avatarImg,
          (iw - minSide) / 2,
          (ih - minSide) / 2,
          minSide,
          minSide,
          cx - r,
          cy - r,
          avatarSize,
          avatarSize
        );
        ctx.restore();
      } else if (hasVectorFlag) {
        drawVectorFlagOnCanvas(ctx, winner.emoji, cx, cy, r);
      }

      ctx.strokeStyle = winner.color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Winner headline
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = winner.color;
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(displayTitle, startX + avatarSize + avatarGap, 2);

    ctx.restore();
  }

  private drawOutroCtaBanner(ctx: CanvasRenderingContext2D, engine: PhysicsEngine): void {
    // Smooth fade-in + subtle upward slide right after "ESCAPED!" / Winner Banner pops in
    const delay = 0.22;
    const rawT = Math.max(0, Math.min(1, (engine.escapeHoldTimer - delay) / 0.42));
    if (rawT <= 0) return;

    const eased = 1 - Math.pow(1 - rawT, 3);
    const slideOffset = (1 - eased) * 28;
    const pulse = 0.5 + 0.5 * Math.sin(engine.escapeHoldTimer * Math.PI * 1.8);

    const cardW = 630;
    const cardH = 126;
    const cardCenterY = CENTER_Y + 196 + slideOffset;

    ctx.save();
    ctx.translate(CENTER_X, cardCenterY);
    ctx.globalAlpha = eased;

    // Outer neon border gradient
    const borderGrad = ctx.createLinearGradient(-cardW / 2, 0, cardW / 2, 0);
    borderGrad.addColorStop(0, '#22d3ee');
    borderGrad.addColorStop(0.5, '#a855f7');
    borderGrad.addColorStop(1, '#38bdf8');

    // High-contrast dark glass CTA pill
    ctx.save();
    ctx.shadowColor = 'rgba(34, 211, 238, 0.55)';
    ctx.shadowBlur = 24 + pulse * 14;
    ctx.fillStyle = 'rgba(9, 11, 20, 0.90)';
    ctx.strokeStyle = borderGrad;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 28);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Subtle inner top sheen
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-cardW / 2 + 4, -cardH / 2 + 4, cardW - 8, cardH - 8, 24);
    ctx.stroke();

    // Line 1: Subtle prompt
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 26px "Inter", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(228, 228, 231, 0.80)';
    ctx.fillText('Make your own simulation free', 0, -22);

    // Line 2: Bright neon cyan/white URL
    const urlGrad = ctx.createLinearGradient(-220, 0, 220, 0);
    urlGrad.addColorStop(0, '#67e8f9');
    urlGrad.addColorStop(0.5, '#ffffff');
    urlGrad.addColorStop(1, '#38bdf8');

    ctx.font = '800 44px "Space Grotesk", "Inter", system-ui, sans-serif';
    ctx.shadowColor = 'rgba(34, 211, 238, 0.75)';
    ctx.shadowBlur = 18 + pulse * 10;
    ctx.fillStyle = urlGrad;
    ctx.fillText('simureel.vercel.app', 0, 24);

    ctx.restore();
  }

  private drawWatermark(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.font = '600 26px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.letterSpacing = '1px';
    ctx.fillText('Made with SimuReel', CENTER_X, CANVAS_HEIGHT - 96);
    ctx.restore();
  }
}

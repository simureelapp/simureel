import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  resolveHookText,
  type SimulationConfig,
} from '../types/simulation';
import { drawVectorFlagOnCanvas, isSupportedVectorFlag } from './flags';
import {
  BLADE_LEFT_X,
  BLADE_RIGHT_X,
  CENTER_X,
  CENTER_Y,
  type Ball,
  type NeonBlade,
  type PhysicsEngine,
} from './physics';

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
  private bgCacheCanvas: HTMLCanvasElement | null = null;
  private bgCacheKey = '';

  private getOrBuildBgCache(
    backgroundColor: string,
    showGrid: boolean,
    isBladeMode: boolean
  ): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const gridSpacing = 72;
    const key = `${backgroundColor}|${showGrid ? '1' : '0'}|${isBladeMode ? 'b' : 'r'}`;
    if (this.bgCacheCanvas && this.bgCacheKey === key) {
      return this.bgCacheCanvas;
    }

    const canvas = this.bgCacheCanvas ?? document.createElement('canvas');
    canvas.width = CANVAS_WIDTH;
    canvas.height = CANVAS_HEIGHT + gridSpacing;
    const bctx = canvas.getContext('2d');
    if (!bctx) return null;

    // 1. Solid dark studio background
    bctx.fillStyle = backgroundColor;
    bctx.fillRect(0, 0, canvas.width, canvas.height);

    // 2. Subtle cached ambient studio vignette glow (computed once instead of 60x/sec!)
    const vignette = bctx.createRadialGradient(
      CENTER_X,
      CENTER_Y,
      40,
      CENTER_X,
      CENTER_Y,
      680
    );
    vignette.addColorStop(0, isBladeMode ? 'rgba(56, 189, 248, 0.08)' : 'rgba(139, 92, 246, 0.09)');
    vignette.addColorStop(0.55, 'rgba(30, 41, 59, 0.03)');
    vignette.addColorStop(1, 'rgba(0, 0, 0, 0)');
    bctx.fillStyle = vignette;
    bctx.fillRect(0, 0, canvas.width, canvas.height);

    // 3. Cached crisp studio grid (drawn once, scrolled via single drawImage blit!)
    if (showGrid) {
      bctx.strokeStyle = 'rgba(255, 255, 255, 0.038)';
      bctx.lineWidth = 1;
      bctx.beginPath();
      for (let x = gridSpacing; x < CANVAS_WIDTH; x += gridSpacing) {
        bctx.moveTo(x, 0);
        bctx.lineTo(x, canvas.height);
      }
      for (let y = gridSpacing; y < canvas.height; y += gridSpacing) {
        bctx.moveTo(0, y);
        bctx.lineTo(CANVAS_WIDTH, y);
      }
      bctx.stroke();

      if (!isBladeMode) {
        bctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
        bctx.setLineDash([8, 14]);
        bctx.beginPath();
        bctx.moveTo(CENTER_X, 340);
        bctx.lineTo(CENTER_X, 1640);
        bctx.moveTo(40, CENTER_Y);
        bctx.lineTo(CANVAS_WIDTH - 40, CENTER_Y);
        bctx.stroke();
      }
    }

    this.bgCacheCanvas = canvas;
    this.bgCacheKey = key;
    return canvas;
  }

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

    const isBladeMode = config.simulationMode === 'blade-strings';

    // 1-3. Single fast blit from pre-rendered offscreen background & grid cache (0 per-frame grid/gradient overhead!)
    const bgCache = this.getOrBuildBgCache(config.backgroundColor, config.showGrid, isBladeMode);
    if (bgCache) {
      const offsetY = isBladeMode ? ((engine.cameraY % 72) + 72) % 72 : 0;
      ctx.drawImage(bgCache, 0, -offsetY);
    } else {
      ctx.fillStyle = config.backgroundColor;
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      if (config.showGrid) {
        this.drawStudioGrid(ctx, isBladeMode ? engine.cameraY : 0, isBladeMode);
      }
    }

    // 3.5 Giant Center Countdown behind rings/balls or strings/blade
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

    if (isBladeMode) {
      // Dedicated Blade vs. Strings vertical neon scene (supports 1 Solo or 2 Racing Blades)
      this.drawBladeWallRails(ctx, engine);
      this.drawBladeShockwaves(ctx, engine);
      this.drawElasticStrings(ctx, engine, config);
      this.drawBladeParticles(ctx, engine);
      for (const b of engine.blades) {
        this.drawBladeSlashTrail(ctx, b, engine.cameraY, config);
      }
      for (const b of engine.blades) {
        this.drawNeonBlade(ctx, b, engine.cameraY, config);
      }
    } else {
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
    }

    ctx.restore(); // end shake layer

    // 8.5 Blade Level badge / VS Scoreboard & floating LEVEL UP banner (Blade vs. Strings mode)
    if (isBladeMode) {
      this.drawBladeTopHud(ctx, engine, config);
      this.drawLevelUpBanner(ctx, engine);
    }

    // 9. Progress pill / ring counter (omitted in Blade vs. Strings so lower strings stay 100% clean)
    if (!isBladeMode) {
      this.drawProgressBadge(ctx, engine, config);
    }

    // 10. Top Hook Text Overlay with dynamic {rings}/{strings} template substitution
    if (config.showHookText && config.hookText.trim().length > 0) {
      this.drawHookText(ctx, engine, config);
    }

    // 11. Celebratory Escape / Multi-Ball Winner Banner + High-Conversion Outro CTA
    if (engine.escapedAll) {
      if (!isBladeMode && config.ballCount > 1 && engine.winner) {
        this.drawWinnerBanner(ctx, engine, engine.winner);
      } else {
        this.drawEscapeBanner(ctx, engine, config);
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

  private drawStudioGrid(
    ctx: CanvasRenderingContext2D,
    cameraY = 0,
    hideCrosshair = false
  ): void {
    const spacing = 72;
    const offsetY = ((cameraY % spacing) + spacing) % spacing;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.038)';
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (let x = spacing; x < CANVAS_WIDTH; x += spacing) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, CANVAS_HEIGHT);
    }
    for (let y = spacing - offsetY; y < CANVAS_HEIGHT; y += spacing) {
      ctx.moveTo(0, y);
      ctx.lineTo(CANVAS_WIDTH, y);
    }
    ctx.stroke();

    if (!hideCrosshair) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.setLineDash([8, 14]);
      ctx.beginPath();
      ctx.moveTo(CENTER_X, 340);
      ctx.lineTo(CENTER_X, 1640);
      ctx.moveTo(40, CENTER_Y);
      ctx.lineTo(CANVAS_WIDTH - 40, CENTER_Y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawBladeWallRails(ctx: CanvasRenderingContext2D, engine: PhysicsEngine): void {
    ctx.save();
    // Sleek dark metallic wall rails framing the left and right string anchors
    const railW = 14;
    ctx.fillStyle = 'rgba(22, 24, 34, 0.92)';
    ctx.fillRect(BLADE_LEFT_X - railW, 0, railW, CANVAS_HEIGHT);
    ctx.fillRect(BLADE_RIGHT_X, 0, railW, CANVAS_HEIGHT);

    const accent = engine.blade?.color ?? '#22ff88';
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(BLADE_LEFT_X, 0);
    ctx.lineTo(BLADE_LEFT_X, CANVAS_HEIGHT);
    ctx.moveTo(BLADE_RIGHT_X, 0);
    ctx.lineTo(BLADE_RIGHT_X, CANVAS_HEIGHT);
    ctx.stroke();
    ctx.restore();
  }

  private drawBladeShockwaves(ctx: CanvasRenderingContext2D, engine: PhysicsEngine): void {
    if (engine.shockwaves.length === 0) return;
    ctx.save();
    ctx.shadowBlur = 0;
    for (const sw of engine.shockwaves) {
      const sy = sw.y - engine.cameraY;
      if (sy < -sw.maxRadius || sy > CANVAS_HEIGHT + sw.maxRadius) continue;
      const a = Math.max(0, sw.alpha);
      // Fast zero-shadow layered glow ring
      ctx.globalAlpha = a * 0.28;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = sw.lineWidth * 3.2;
      ctx.beginPath();
      ctx.arc(sw.x, sy, sw.radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = a;
      ctx.lineWidth = sw.lineWidth;
      ctx.beginPath();
      ctx.arc(sw.x, sy, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawElasticStrings(
    ctx: CanvasRenderingContext2D,
    engine: PhysicsEngine,
    config: SimulationConfig
  ): void {
    const glowScale = Math.max(0.3, config.ballGlow / 80);
    const camY = engine.cameraY;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.shadowBlur = 0;

    // Fast path: batch all straight unbent strings by color tier (1 stroke per tier -> locked 60 FPS!)
    let batchColor = '';
    const unbentByColor = new Map<string, number[]>();

    const minVisibleY = camY - 120;
    const maxVisibleY = camY + CANVAS_HEIGHT + 120;

    for (let i = 0; i < engine.elasticStrings.length; i++) {
      const s = engine.elasticStrings[i];
      if (s.cut && s.cutTime >= 0.55) continue;
      // Strict viewport culling (skips ~65% of offscreen strings per frame)
      if (s.y < minVisibleY || s.y > maxVisibleY) continue;
      const sy = s.y - camY;

      if (s.cut) {
        const progress = s.cutTime / 0.55;
        const alpha = Math.max(0, 1 - progress * progress);
        const retract = Math.min(1, progress * 1.45);
        const leftEndX = s.cutX + (BLADE_LEFT_X + 10 - s.cutX) * retract;
        const rightEndX = s.cutX + (BLADE_RIGHT_X - 10 - s.cutX) * retract;
        const whipOsc = Math.sin(s.cutTime * 38) * (1 - progress) * 28;
        const leftCtrlX = (BLADE_LEFT_X + leftEndX) * 0.5;
        const rightCtrlX = (BLADE_RIGHT_X + rightEndX) * 0.5;

        ctx.globalAlpha = alpha * 0.94;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 4.4;
        ctx.beginPath();
        ctx.moveTo(BLADE_LEFT_X, sy);
        ctx.quadraticCurveTo(leftCtrlX, sy + s.leftWhipY * 0.65 + whipOsc, leftEndX, sy + s.leftWhipY * 0.35 - whipOsc * 0.7);
        ctx.moveTo(BLADE_RIGHT_X, sy);
        ctx.quadraticCurveTo(rightCtrlX, sy + s.rightWhipY * 0.65 - whipOsc, rightEndX, sy + s.rightWhipY * 0.35 + whipOsc * 0.7);
        ctx.stroke();
        continue;
      }

      const isTopActive = i === engine.activeStringIndex;
      const isBentOrFlashing = Math.abs(s.bendY) > 0.35 || s.flash > 0.04 || isTopActive;

      if (!isBentOrFlashing) {
        batchColor = s.color;
        let ys = unbentByColor.get(batchColor);
        if (!ys) {
          ys = [];
          unbentByColor.set(batchColor, ys);
        }
        ys.push(sy);
        continue;
      }

      // Dynamic elastic Bézier string (only the 1-3 actively flexing/top strings per frame)
      const ctrlX = s.bendX;
      const ctrlY = sy + s.bendY * 1.85;

      ctx.globalAlpha = (isTopActive ? 0.26 : 0.18) * glowScale + s.flash * 0.2;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = (isTopActive ? 14 : 11) + s.flash * 6;
      ctx.beginPath();
      ctx.moveTo(BLADE_LEFT_X, sy);
      ctx.quadraticCurveTo(ctrlX, ctrlY, BLADE_RIGHT_X, sy);
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.lineWidth = isTopActive ? 6.2 + s.flash * 2.4 : 5.0 + s.flash * 2;
      ctx.stroke();

      ctx.globalAlpha = Math.min(1, 0.55 + s.flash * 0.45);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.globalAlpha = 0.95;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(BLADE_LEFT_X, sy, 4.2, 0, Math.PI * 2);
      ctx.arc(BLADE_RIGHT_X, sy, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw all batched straight strings per color tier in just 2 ultra-fast strokes per tier
    for (const [color, ys] of unbentByColor) {
      ctx.beginPath();
      for (let k = 0; k < ys.length; k++) {
        const y = ys[k];
        ctx.moveTo(BLADE_LEFT_X, y);
        ctx.lineTo(BLADE_RIGHT_X, y);
      }

      // Soft neon body
      ctx.globalAlpha = 0.92;
      ctx.strokeStyle = color;
      ctx.lineWidth = 4.8;
      ctx.stroke();

      // Crisp inner highlight
      ctx.globalAlpha = 0.36;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Wall anchor dots batched per tier
      ctx.globalAlpha = 0.88;
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let k = 0; k < ys.length; k++) {
        const y = ys[k];
        ctx.moveTo(BLADE_LEFT_X + 3.8, y);
        ctx.arc(BLADE_LEFT_X, y, 3.8, 0, Math.PI * 2);
        ctx.moveTo(BLADE_RIGHT_X + 3.8, y);
        ctx.arc(BLADE_RIGHT_X, y, 3.8, 0, Math.PI * 2);
      }
      ctx.fill();
    }

    ctx.restore();
  }

  private drawBladeParticles(ctx: CanvasRenderingContext2D, engine: PhysicsEngine): void {
    if (engine.particles.length === 0) return;
    const camY = engine.cameraY;
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.lineCap = 'round';
    for (const p of engine.particles) {
      const sy = p.y - camY;
      if (p.x < -80 || p.x > CANVAS_WIDTH + 80 || sy < -80 || sy > CANVAS_HEIGHT + 80) continue;

      const alpha = Math.max(0, Math.min(1, p.alpha));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;

      if (p.kind === 'shard') {
        const dx = Math.cos(p.rotation) * p.length * 0.5;
        const dy = Math.sin(p.rotation) * p.length * 0.5;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x - dx, sy - dy);
        ctx.lineTo(p.x + dx, sy + dy);
        ctx.stroke();
      } else if (p.kind === 'confetti') {
        ctx.save();
        ctx.translate(p.x, sy);
        ctx.rotate(p.rotation);
        ctx.fillRect(-p.length * 0.5, -p.size * 0.45, p.length, p.size * 0.9);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, sy, p.size * (0.45 + 0.55 * alpha), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawBladeSlashTrail(
    ctx: CanvasRenderingContext2D,
    blade: NeonBlade,
    cameraY: number,
    config: SimulationConfig
  ): void {
    const trail = blade.trail;
    const len = trail.length;
    if (len < 2 || config.trailLength <= 0) return;

    // Single-path tapered slash ribbon (<= 10 points, zero per-segment loops, zero shadowBlur)
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.fillStyle = blade.color;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.moveTo(trail[0].tipX, trail[0].tipY - cameraY);
    for (let i = 1; i < len; i++) {
      ctx.lineTo(trail[i].tipX, trail[i].tipY - cameraY);
    }
    for (let i = len - 1; i >= 0; i--) {
      const t = i / (len - 1);
      // Smoothly taper tail width down to the tip at index 0
      const bx = trail[i].tipX + (trail[i].baseX - trail[i].tipX) * t;
      const by = trail[i].tipY + (trail[i].baseY - trail[i].tipY) * t;
      ctx.lineTo(bx, by - cameraY);
    }
    ctx.closePath();
    ctx.fill();

    // Single crisp bright tip motion streak
    ctx.globalAlpha = 0.58;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(trail[0].tipX, trail[0].tipY - cameraY);
    for (let i = 1; i < len; i++) {
      ctx.lineTo(trail[i].tipX, trail[i].tipY - cameraY);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawNeonBlade(
    ctx: CanvasRenderingContext2D,
    blade: NeonBlade,
    cameraY: number,
    config: SimulationConfig
  ): void {
    const glowFactor = Math.max(0.25, config.ballGlow / 100);
    const sx = blade.x;
    const sy = blade.y - cameraY;
    const len = blade.length;
    const tipX = len * 0.56;
    const guardX = -len * 0.21;
    const pommelX = -len * 0.44;
    const halfBladeW = len * 0.068;

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(blade.angle);
    ctx.shadowBlur = 0;

    // 1. Stylized glowing cyber-sword blade body (zero gradient/shadowBlur -> ultra-fast 60 FPS)
    ctx.strokeStyle = blade.color;
    ctx.lineJoin = 'miter';

    ctx.beginPath();
    ctx.moveTo(guardX, -halfBladeW);
    ctx.lineTo(tipX - len * 0.16, -halfBladeW * 0.88);
    ctx.lineTo(tipX, 0); // razor tip
    ctx.lineTo(tipX - len * 0.16, halfBladeW * 0.88);
    ctx.lineTo(guardX, halfBladeW);
    ctx.closePath();

    // Soft outer neon aura stroke
    ctx.globalAlpha = 0.18 * glowFactor + blade.hitFlash * 0.2 + blade.levelUpPulse * 0.24;
    ctx.lineWidth = 22 + blade.levelUpPulse * 12;
    ctx.stroke();

    // Tight bright neon edge halo
    ctx.globalAlpha = 0.42 + blade.hitFlash * 0.25;
    ctx.lineWidth = 10;
    ctx.stroke();

    // Razor bright plasma blade body
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = 3.8;
    ctx.fill();
    ctx.stroke();

    // Colored neon energy fuller near guard
    ctx.strokeStyle = blade.color;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(guardX + 6, 0);
    ctx.lineTo(guardX + len * 0.34, 0);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // 3. Dark metallic wrapped hilt
    ctx.fillStyle = '#181822';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(pommelX, -halfBladeW * 0.62, guardX - pommelX, halfBladeW * 1.24, 5);
    ctx.fill();
    ctx.stroke();

    // Hilt grip energy wraps
    ctx.strokeStyle = blade.color;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 2.2;
    const gripSpan = guardX - pommelX;
    for (let g = 1; g <= 3; g++) {
      const gx = pommelX + (gripSpan * g) / 4;
      ctx.beginPath();
      ctx.moveTo(gx, -halfBladeW * 0.56);
      ctx.lineTo(gx + 4, halfBladeW * 0.56);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 4. Sleek angled cyber crossguard
    const guardHalfH = len * 0.165;
    ctx.fillStyle = '#1e2030';
    ctx.strokeStyle = blade.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(guardX + 10, -guardHalfH);
    ctx.lineTo(guardX + 4, 0);
    ctx.lineTo(guardX + 10, guardHalfH);
    ctx.lineTo(guardX - 8, guardHalfH * 0.85);
    ctx.lineTo(guardX - 11, 0);
    ctx.lineTo(guardX - 8, -guardHalfH * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing core jewel on crossguard
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(guardX - 1, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // 5. Glowing neon pommel cap
    ctx.fillStyle = blade.color;
    ctx.beginPath();
    ctx.arc(pommelX, 0, halfBladeW * 0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(pommelX, 0, halfBladeW * 0.34, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawBladeTopHud(
    ctx: CanvasRenderingContext2D,
    engine: PhysicsEngine,
    config: SimulationConfig
  ): void {
    const blades = engine.blades;
    if (blades.length === 0) return;

    const remaining = Math.max(0, engine.elasticStrings.length - engine.cutStringsCount);
    const pillY = 336;
    const pillH = 54;

    ctx.save();
    ctx.shadowBlur = 0;

    // 3-Blade Battle Royale Mode: crisp zero-shadowBlur 3-way scoreboard + subtle remaining pill
    if (blades.length >= 3) {
      const gold = blades[0];
      const purple = blades[1];
      const green = blades[2];
      const items = [
        { label: `GOLD  ${gold.cuts}`, border: '#ffd500', text: '#fef08a', bg: 'rgba(26, 22, 6, 0.88)' },
        { label: `PURPLE  ${purple.cuts}`, border: '#c04dff', text: '#e9d5ff', bg: 'rgba(22, 10, 32, 0.88)' },
        { label: `GREEN  ${green.cuts}`, border: '#00ff88', text: '#86efac', bg: 'rgba(6, 24, 16, 0.88)' },
      ];

      const rowY = 326;
      const rowH = 50;
      const gap = 12;
      ctx.font = '800 24px "Space Grotesk", "Inter", sans-serif';
      const widths = items.map((it) => Math.max(188, ctx.measureText(it.label).width + 40));
      const totalW = widths[0] + widths[1] + widths[2] + gap * 2;
      let cursorX = CENTER_X - totalW / 2;

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let i = 0; i < 3; i++) {
        const it = items[i];
        const w = widths[i];
        ctx.fillStyle = it.bg;
        ctx.strokeStyle = it.border;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.roundRect(cursorX, rowY, w, rowH, 999);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = it.text;
        ctx.fillText(it.label, cursorX + w / 2, rowY + rowH / 2 + 1);
        cursorX += w + gap;
      }

      // Subtle compact remaining string pill centered right below
      const remText = `${remaining} LEFT`;
      ctx.font = '700 21px "JetBrains Mono", ui-monospace, monospace';
      const remW = Math.max(146, ctx.measureText(remText).width + 36);
      const remH = 38;
      const remY = rowY + rowH + 10;
      ctx.fillStyle = 'rgba(12, 12, 20, 0.84)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(CENTER_X - remW / 2, remY, remW, remH, 999);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(244, 244, 245, 0.9)';
      ctx.fillText(remText, CENTER_X, remY + remH / 2 + 1);

      ctx.restore();
      return;
    }

    // Dual-Blade Race Mode: crisp minimal VS Scoreboard (CYAN [score] | [remaining] LEFT | RED [score])
    if (blades.length >= 2) {
      const cyan = blades[0];
      const red = blades[1];
      const cyanText = `CYAN  ${cyan.cuts}`;
      const midText = `${remaining} LEFT`;
      const redText = `RED  ${red.cuts}`;

      ctx.font = '800 25px "Space Grotesk", "Inter", sans-serif';
      const cyanW = Math.max(190, ctx.measureText(cyanText).width + 46);
      const redW = Math.max(190, ctx.measureText(redText).width + 46);
      ctx.font = '700 23px "JetBrains Mono", ui-monospace, monospace';
      const midW = Math.max(176, ctx.measureText(midText).width + 42);
      const gap = 14;
      const totalW = cyanW + gap + midW + gap + redW;
      const startX = CENTER_X - totalW / 2;

      // CYAN pill
      ctx.fillStyle = 'rgba(8, 16, 26, 0.88)';
      ctx.strokeStyle = '#00f5ff';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.roundRect(startX, pillY, cyanW, pillH, 999);
      ctx.fill();
      ctx.stroke();

      ctx.font = '800 25px "Space Grotesk", "Inter", sans-serif';
      ctx.fillStyle = '#67e8f9';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cyanText, startX + cyanW / 2, pillY + pillH / 2 + 1);

      // Center Remaining pill
      const midX = startX + cyanW + gap;
      ctx.fillStyle = 'rgba(12, 12, 20, 0.88)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(midX, pillY, midW, pillH, 999);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 23px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = '#f4f4f5';
      ctx.fillText(midText, midX + midW / 2, pillY + pillH / 2 + 1);

      // RED pill
      const redX = midX + midW + gap;
      ctx.fillStyle = 'rgba(26, 8, 16, 0.88)';
      ctx.strokeStyle = '#ff2a55';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.roundRect(redX, pillY, redW, pillH, 999);
      ctx.fill();
      ctx.stroke();

      ctx.font = '800 25px "Space Grotesk", "Inter", sans-serif';
      ctx.fillStyle = '#fda4af';
      ctx.fillText(redText, redX + redW / 2, pillY + pillH / 2 + 1);

      ctx.restore();
      return;
    }

    // Solo Blade Mode: compact Level Badge + Remaining Strings pill right beneath the Hook Text
    const blade = blades[0];
    const lvText = `LV. ${blade.level}`;
    const remText = config.showCenterCounter ? `REMAINING  ${remaining}` : null;

    ctx.font = '800 24px "Space Grotesk", "Inter", sans-serif';
    const lvW = ctx.measureText(lvText).width + 44;
    ctx.font = '700 24px "JetBrains Mono", ui-monospace, monospace';
    const remW = remText ? ctx.measureText(remText).width + 44 : 0;
    const gap = remText ? 16 : 0;
    const totalW = lvW + gap + remW;
    const startX = CENTER_X - totalW / 2;

    // Level pill (zero-shadowBlur crisp neon rim)
    ctx.fillStyle = 'rgba(12, 12, 20, 0.88)';
    ctx.strokeStyle = blade.color;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.roundRect(startX, pillY, lvW, pillH, 999);
    ctx.fill();
    ctx.stroke();

    ctx.font = '800 24px "Space Grotesk", "Inter", sans-serif';
    ctx.fillStyle = blade.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lvText, startX + lvW / 2, pillY + pillH / 2 + 1);

    if (remText) {
      const remX = startX + lvW + gap;
      ctx.fillStyle = 'rgba(12, 12, 20, 0.82)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(remX, pillY, remW, pillH, 999);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 24px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = '#f4f4f5';
      ctx.fillText(remText, remX + remW / 2, pillY + pillH / 2 + 1);
    }
    ctx.restore();
  }

  private drawLevelUpBanner(ctx: CanvasRenderingContext2D, engine: PhysicsEngine): void {
    const banner = engine.levelUpBanner;
    if (!banner || banner.timer <= 0) return;

    const elapsed = banner.maxTimer - banner.timer;
    const fadeIn = Math.min(1, elapsed / 0.18);
    const fadeOut = Math.min(1, banner.timer / 0.35);
    const alpha = fadeIn * fadeOut;
    const rise = elapsed * 42;
    const popScale = 0.82 + 0.18 * (1 - Math.pow(1 - fadeIn, 3));
    const text = banner.label ?? `LEVEL UP!  LV.${banner.level}`;

    ctx.save();
    ctx.translate(CENTER_X, 515 - rise);
    ctx.scale(popScale, popScale);
    ctx.shadowBlur = 0;

    ctx.font = '800 54px "Space Grotesk", "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    // Zero-shadowBlur layered neon glow
    ctx.globalAlpha = alpha * 0.32;
    ctx.strokeStyle = banner.color;
    ctx.lineWidth = 14;
    ctx.strokeText(text, 0, 0);

    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, 0, 0);

    ctx.restore();
  }

  private drawShockwaves(ctx: CanvasRenderingContext2D, engine: PhysicsEngine): void {
    if (engine.shockwaves.length === 0) return;
    const scale = engine.cameraScale;
    ctx.save();
    ctx.shadowBlur = 0;
    for (const sw of engine.shockwaves) {
      const screenR = sw.radius * scale;
      if (screenR > 1250 || screenR < 1) continue;
      const sx = CENTER_X + (sw.x - CENTER_X) * scale;
      const sy = CENTER_Y + (sw.y - CENTER_Y) * scale;
      const a = Math.max(0, sw.alpha);

      // Fast zero-shadowBlur layered neon shockwave ring
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = a * 0.25;
      ctx.lineWidth = sw.lineWidth * 3;
      ctx.beginPath();
      ctx.arc(sx, sy, screenR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = a;
      ctx.lineWidth = sw.lineWidth;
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
    ctx.shadowBlur = 0;
    ctx.lineCap = 'round';

    if (isHyper) {
      // Zero-shadow fast screen-projected spark batch (active & victory frames stay locked 60 FPS)
      for (const p of engine.particles) {
        const sx = CENTER_X + (p.x - CENTER_X) * scale;
        const sy = CENTER_Y + (p.y - CENTER_Y) * scale;
        if (sx < -60 || sx > CANVAS_WIDTH + 60 || sy < -60 || sy > CANVAS_HEIGHT + 60) {
          continue;
        }
        const alpha = Math.max(0, Math.min(1, p.alpha));
        const sr = Math.max(1.4, Math.min(10, p.size * scale)) * (0.45 + 0.55 * alpha);
        ctx.globalAlpha = alpha;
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
      const alpha = Math.max(0, Math.min(1, p.alpha));
      const sSize = Math.max(1.5, Math.min(14, p.size * scale));
      const sLength = Math.max(4, Math.min(32, p.length * scale));

      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;

      if (p.kind === 'shard') {
        const dx = Math.cos(p.rotation) * sLength * 0.5;
        const dy = Math.sin(p.rotation) * sLength * 0.5;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = sSize;
        ctx.beginPath();
        ctx.moveTo(sx - dx, sy - dy);
        ctx.lineTo(sx + dx, sy + dy);
        ctx.stroke();
      } else if (p.kind === 'confetti') {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(p.rotation);
        ctx.fillRect(-sLength * 0.5, -sSize * 0.45, sLength, sSize * 0.9);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(sx, sy, sSize * (0.45 + 0.55 * alpha), 0, Math.PI * 2);
        ctx.fill();
      }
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

    if (config.simulationMode === 'blade-strings') {
      // Subtle translucent depth counter floating cleanly in the upper bounce arena (zero shadowBlur -> locked 60 FPS)
      const baseSize = digits <= 2 ? 190 : 150;
      const scale = 1 + pop * 0.14;

      ctx.save();
      ctx.translate(CENTER_X, 610);
      ctx.scale(scale, scale);

      ctx.font = `800 ${baseSize}px "Space Grotesk", "Inter", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.13 + pop * 0.14).toFixed(3)})`;
      ctx.fillText(display, 0, 0);
      ctx.restore();
      return;
    }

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

  private drawProgressBadge(
    ctx: CanvasRenderingContext2D,
    engine: PhysicsEngine,
    config: SimulationConfig
  ): void {
    const isBlade = config.simulationMode === 'blade-strings';
    const escaped = isBlade ? engine.cutStringsCount : engine.activeRingIndex;
    const total = isBlade ? engine.elasticStrings.length : engine.rings.length;
    const label = isBlade
      ? engine.escapedAll
        ? `ALL ${total} STRINGS CUT`
        : `STRINGS CUT  ${escaped} / ${total}`
      : engine.escapedAll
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

  private drawHookText(
    ctx: CanvasRenderingContext2D,
    engine: PhysicsEngine,
    config: SimulationConfig
  ): void {
    const stringCount =
      config.simulationMode === 'blade-strings'
        ? engine.elasticStrings.length || config.bladeTiers * config.stringsPerTier
        : config.ringCount;
    const resolvedText = resolveHookText(
      config.hookText,
      config.simulationMode === 'blade-strings' ? stringCount : config.ringCount,
      stringCount
    );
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

    // Zero-shadowBlur crisp stroke + drop offset for locked 1:1 60 FPS encoding
    ctx.shadowBlur = 0;
    ctx.lineJoin = 'round';

    lines.forEach((line, idx) => {
      const y = startY + idx * lineHeight;
      ctx.lineWidth = Math.max(6, fontSize * 0.13);
      ctx.strokeStyle = 'rgba(4, 4, 10, 0.85)';
      ctx.strokeText(line, CENTER_X, y + 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(line, CENTER_X, y);
    });

    ctx.restore();
  }

  private drawEscapeBanner(
    ctx: CanvasRenderingContext2D,
    engine: PhysicsEngine,
    config: SimulationConfig
  ): void {
    const isBlade = config.simulationMode === 'blade-strings';
    const isDualBlade = isBlade && engine.blades.length >= 2 && engine.bladeWinner !== null;
    const t = Math.min(1, engine.escapeHoldTimer / 0.35);
    const popIn = 0.86 + 0.14 * (1 - Math.pow(1 - t, 3));
    const pulse = 0.5 + 0.5 * Math.sin(engine.escapeHoldTimer * Math.PI * 2.2);
    const scale = popIn * (1 + pulse * 0.032);
    const glowColor = isDualBlade
      ? engine.bladeWinner!.color
      : isBlade
        ? (engine.blade?.color || '#22ff88')
        : (engine.winner?.color || '#38bdf8');
    const headline = isDualBlade
      ? `${engine.bladeWinner!.name} WINS! 🏆`
      : isBlade
        ? 'ALL STRINGS CUT!'
        : 'ESCAPED!';

    ctx.save();
    ctx.translate(CENTER_X, isDualBlade ? CENTER_Y - 26 : CENTER_Y);
    ctx.scale(scale, scale);
    ctx.shadowBlur = 0;

    ctx.font = `800 ${isBlade ? 76 : 86}px "Space Grotesk", "Inter", "Apple Color Emoji", "Segoe UI Emoji", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    // Fast zero-shadowBlur layered neon text glow (eliminates victory frame stutter)
    ctx.strokeStyle = glowColor;
    ctx.globalAlpha = t * (0.22 + pulse * 0.12);
    ctx.lineWidth = 22 + pulse * 6;
    ctx.strokeText(headline, 0, 0);

    ctx.globalAlpha = t * (0.45 + pulse * 0.14);
    ctx.lineWidth = 9 + pulse * 3;
    ctx.strokeText(headline, 0, 0);

    ctx.globalAlpha = t;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(headline, 0, 0);

    // Final slice score pill directly beneath winner headline (supports 2-Blade Race & 3-Blade Battle Royale)
    if (isDualBlade) {
      const scoreY = 82;
      const pillH = 58;

      if (engine.blades.length >= 3) {
        const g = engine.blades[0].cuts;
        const p = engine.blades[1].cuts;
        const gr = engine.blades[2].cuts;
        const pillW = 640;

        ctx.globalAlpha = t;
        ctx.fillStyle = 'rgba(10, 12, 22, 0.90)';
        ctx.strokeStyle = glowColor;
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.roundRect(-pillW / 2, scoreY - pillH / 2, pillW, pillH, 999);
        ctx.fill();
        ctx.stroke();

        ctx.font = '800 26px "JetBrains Mono", "Space Grotesk", monospace';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';

        ctx.fillStyle = '#fef08a';
        ctx.fillText(`GOLD ${g}`, -202, scoreY + 1);

        ctx.fillStyle = 'rgba(228, 228, 231, 0.45)';
        ctx.fillText('•', -102, scoreY + 1);

        ctx.fillStyle = '#e9d5ff';
        ctx.fillText(`PURPLE ${p}`, 0, scoreY + 1);

        ctx.fillStyle = 'rgba(228, 228, 231, 0.45)';
        ctx.fillText('•', 108, scoreY + 1);

        ctx.fillStyle = '#86efac';
        ctx.fillText(`GREEN ${gr}`, 206, scoreY + 1);
      } else {
        const cyanScore = engine.blades[0].cuts;
        const redScore = engine.blades[1].cuts;
        const pillW = 370;

        ctx.globalAlpha = t;
        ctx.fillStyle = 'rgba(10, 12, 22, 0.88)';
        ctx.strokeStyle = glowColor;
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.roundRect(-pillW / 2, scoreY - pillH / 2, pillW, pillH, 999);
        ctx.fill();
        ctx.stroke();

        ctx.font = '800 30px "JetBrains Mono", "Space Grotesk", monospace';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'right';
        ctx.fillStyle = '#67e8f9';
        ctx.fillText(`CYAN ${cyanScore}`, -20, scoreY + 1);

        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(228, 228, 231, 0.65)';
        ctx.fillText('–', 0, scoreY + 1);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#fda4af';
        ctx.fillText(`${redScore} RED`, 20, scoreY + 1);
      }
    }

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
    ctx.shadowBlur = 0;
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

    // Fast zero-shadowBlur glowing dark glass card with layered neon halo
    ctx.save();
    ctx.strokeStyle = winner.color;
    ctx.globalAlpha = Math.min(1, t * 1.4) * (0.22 + pulse * 0.12);
    ctx.lineWidth = 18 + pulse * 4;
    ctx.beginPath();
    ctx.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 36);
    ctx.stroke();

    ctx.globalAlpha = Math.min(1, t * 1.4);
    ctx.fillStyle = 'rgba(10, 10, 18, 0.92)';
    ctx.lineWidth = 5 + pulse * 1.2;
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

    // Winner headline (zero-shadowBlur layered neon edge)
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = winner.color;
    ctx.globalAlpha = Math.min(1, t * 1.4) * 0.35;
    ctx.lineWidth = 8;
    ctx.strokeText(displayTitle, startX + avatarSize + avatarGap, 2);

    ctx.globalAlpha = Math.min(1, t * 1.4);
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
    ctx.shadowBlur = 0;

    // Outer neon border gradient
    const borderGrad = ctx.createLinearGradient(-cardW / 2, 0, cardW / 2, 0);
    borderGrad.addColorStop(0, '#22d3ee');
    borderGrad.addColorStop(0.5, '#a855f7');
    borderGrad.addColorStop(1, '#38bdf8');

    // Fast zero-shadowBlur layered neon halo around CTA pill
    ctx.globalAlpha = eased * (0.2 + pulse * 0.12);
    ctx.strokeStyle = borderGrad;
    ctx.lineWidth = 14 + pulse * 4;
    ctx.beginPath();
    ctx.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 28);
    ctx.stroke();

    // High-contrast dark glass CTA pill
    ctx.globalAlpha = eased;
    ctx.fillStyle = 'rgba(9, 11, 20, 0.92)';
    ctx.lineWidth = 3.5;
    ctx.fill();
    ctx.stroke();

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
    ctx.fillStyle = 'rgba(228, 228, 231, 0.84)';
    ctx.fillText('Make your own simulation free', 0, -22);

    // Line 2: Bright neon cyan/white URL (zero-shadowBlur crisp glow stroke)
    const urlGrad = ctx.createLinearGradient(-220, 0, 220, 0);
    urlGrad.addColorStop(0, '#67e8f9');
    urlGrad.addColorStop(0.5, '#ffffff');
    urlGrad.addColorStop(1, '#38bdf8');

    ctx.font = '800 44px "Space Grotesk", "Inter", system-ui, sans-serif';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = eased * (0.26 + pulse * 0.12);
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 8;
    ctx.strokeText('simureel.vercel.app', 0, 24);

    ctx.globalAlpha = eased;
    ctx.fillStyle = urlGrad;
    ctx.fillText('simureel.vercel.app', 0, 24);

    ctx.restore();
  }

  private drawWatermark(ctx: CanvasRenderingContext2D): void {
    const label = 'simureel.vercel.app';
    const y = CANVAS_HEIGHT - 94;

    ctx.save();
    ctx.shadowBlur = 0;
    ctx.font = '700 26px "Space Grotesk", "Inter", system-ui, sans-serif';
    const textW = ctx.measureText(label).width;
    const padX = 24;
    const pillW = textW + padX * 2;
    const pillH = 46;

    // Sleek, subtle dark glass URL pill (always crisp & legible, zero shadowBlur)
    ctx.fillStyle = 'rgba(8, 10, 18, 0.56)';
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.28)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(CENTER_X - pillW / 2, y - pillH / 2, pillW, pillH, 999);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(224, 242, 254, 0.82)';
    ctx.fillText(label, CENTER_X, y + 1);
    ctx.restore();
  }
}

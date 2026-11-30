// Crisp procedural vector flag rendering for 1080x1920 Canvas & Sidebar UI
// Ensures vibrant HD country flags on Windows (where Segoe UI Emoji lacks color flags), macOS, and Linux.

export type SupportedFlagEmoji =
  | '🇹🇷'
  | '🇺🇸'
  | '🇧🇷'
  | '🇩🇪'
  | '🇯🇵'
  | '🇫🇷'
  | '🇬🇧'
  | '🇦🇷';

const SUPPORTED_FLAGS = new Set<string>([
  '🇹🇷',
  '🇺🇸',
  '🇧🇷',
  '🇩🇪',
  '🇯🇵',
  '🇫🇷',
  '🇬🇧',
  '🇦🇷',
]);

export function isSupportedVectorFlag(emoji: string): emoji is SupportedFlagEmoji {
  return SUPPORTED_FLAGS.has(emoji.trim());
}

function drawFivePointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  rotationRad = -Math.PI / 2
): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = rotationRad + (i * Math.PI) / 5;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

/**
 * Draws a circularly clipped HD vector flag centered at (cx, cy) with radius r.
 * Returns true if the emoji matched a vector flag, false otherwise.
 */
export function drawVectorFlagOnCanvas(
  ctx: CanvasRenderingContext2D,
  emoji: string,
  cx: number,
  cy: number,
  r: number
): boolean {
  const key = emoji.trim();
  if (!isSupportedVectorFlag(key)) return false;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  const x0 = cx - r;
  const y0 = cy - r;
  const d = r * 2;

  switch (key) {
    case '🇹🇷': {
      // Turkey: Crimson field, white crescent & tilted star
      ctx.fillStyle = '#E30A17';
      ctx.fillRect(x0, y0, d, d);

      // Outer white crescent circle
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(cx - r * 0.14, cy, r * 0.44, 0, Math.PI * 2);
      ctx.fill();

      // Inner red cutout to form crescent
      ctx.fillStyle = '#E30A17';
      ctx.beginPath();
      ctx.arc(cx - r * 0.02, cy, r * 0.35, 0, Math.PI * 2);
      ctx.fill();

      // White 5-point star
      ctx.fillStyle = '#FFFFFF';
      drawFivePointStar(ctx, cx + r * 0.36, cy, r * 0.21, r * 0.085, -Math.PI);
      break;
    }

    case '🇺🇸': {
      // USA: Red/white stripes + navy canton with stars
      const stripeCount = 9;
      const sh = d / stripeCount;
      for (let i = 0; i < stripeCount; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#B22234' : '#FFFFFF';
        ctx.fillRect(x0, y0 + i * sh, d, sh + 0.5);
      }
      ctx.fillStyle = '#3C3B6E';
      ctx.fillRect(x0, y0, r * 1.15, r * 1.05);

      ctx.fillStyle = '#FFFFFF';
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
          const sx = x0 + r * (0.28 + col * 0.28);
          const sy = y0 + r * (0.3 + row * 0.26);
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(1.4, r * 0.065), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }

    case '🇧🇷': {
      // Brazil: Green field, yellow diamond, blue globe, white band
      ctx.fillStyle = '#009C3B';
      ctx.fillRect(x0, y0, d, d);

      ctx.fillStyle = '#FFDF00';
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.72);
      ctx.lineTo(cx + r * 0.84, cy);
      ctx.lineTo(cx, cy + r * 0.72);
      ctx.lineTo(cx - r * 0.84, cy);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#002776';
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.42, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.42, 0, Math.PI * 2);
      ctx.clip();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(2, r * 0.11);
      ctx.beginPath();
      ctx.arc(cx - r * 0.12, cy + r * 0.56, r * 0.68, -Math.PI * 0.8, -Math.PI * 0.15);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case '🇩🇪': {
      // Germany: Black / Red / Gold
      const h = d / 3;
      ctx.fillStyle = '#111111';
      ctx.fillRect(x0, y0, d, h + 1);
      ctx.fillStyle = '#DD0000';
      ctx.fillRect(x0, y0 + h, d, h + 1);
      ctx.fillStyle = '#FFCE00';
      ctx.fillRect(x0, y0 + h * 2, d, h + 1);
      break;
    }

    case '🇯🇵': {
      // Japan: White field + crimson sun
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x0, y0, d, d);
      ctx.fillStyle = '#BC002D';
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.48, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case '🇫🇷': {
      // France: Blue / White / Red vertical
      const w = d / 3;
      ctx.fillStyle = '#002395';
      ctx.fillRect(x0, y0, w + 1, d);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x0 + w, y0, w + 1, d);
      ctx.fillStyle = '#ED2939';
      ctx.fillRect(x0 + w * 2, y0, w + 1, d);
      break;
    }

    case '🇬🇧': {
      // UK: Union Jack
      ctx.fillStyle = '#012169';
      ctx.fillRect(x0, y0, d, d);

      // White diagonals
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = r * 0.34;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + d, y0 + d);
      ctx.moveTo(x0 + d, y0);
      ctx.lineTo(x0, y0 + d);
      ctx.stroke();

      // Red diagonals
      ctx.strokeStyle = '#C8102E';
      ctx.lineWidth = r * 0.14;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + d, y0 + d);
      ctx.moveTo(x0 + d, y0);
      ctx.lineTo(x0, y0 + d);
      ctx.stroke();

      // White central cross
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(cx - r * 0.26, y0, r * 0.52, d);
      ctx.fillRect(x0, cy - r * 0.26, d, r * 0.52);

      // Red central cross
      ctx.fillStyle = '#C8102E';
      ctx.fillRect(cx - r * 0.15, y0, r * 0.3, d);
      ctx.fillRect(x0, cy - r * 0.15, d, r * 0.3);
      break;
    }

    case '🇦🇷': {
      // Argentina: Sky blue / White / Sky blue + golden sun
      const h = d / 3;
      ctx.fillStyle = '#74ACDF';
      ctx.fillRect(x0, y0, d, h + 1);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x0, y0 + h, d, h + 1);
      ctx.fillStyle = '#74ACDF';
      ctx.fillRect(x0, y0 + h * 2, d, h + 1);

      ctx.fillStyle = '#F6B40E';
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }

  ctx.restore();
  return true;
}

/**
 * Tiny crisp SVG data URIs for the sidebar picker so flags look colorful on Windows too.
 */
export const FLAG_SVG_MAP: Record<SupportedFlagEmoji, string> = {
  '🇹🇷': `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><circle cx="18" cy="18" r="18" fill="#E30A17"/><circle cx="15.5" cy="18" r="7.5" fill="#fff"/><circle cx="17.5" cy="18" r="6" fill="#E30A17"/><polygon points="21.5,18 25.5,16.7 23,20.1 23,15.9 25.5,19.3" fill="#fff"/></svg>')}`,
  '🇺🇸': `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><clipPath id="c"><circle cx="18" cy="18" r="18"/></clipPath><g clip-path="url(#c)"><rect width="36" height="36" fill="#fff"/><rect y="0" width="36" height="4" fill="#B22234"/><rect y="8" width="36" height="4" fill="#B22234"/><rect y="16" width="36" height="4" fill="#B22234"/><rect y="24" width="36" height="4" fill="#B22234"/><rect y="32" width="36" height="4" fill="#B22234"/><rect width="19" height="19" fill="#3C3B6E"/><circle cx="6" cy="6" r="1.4" fill="#fff"/><circle cx="12" cy="6" r="1.4" fill="#fff"/><circle cx="6" cy="12" r="1.4" fill="#fff"/><circle cx="12" cy="12" r="1.4" fill="#fff"/></g></svg>')}`,
  '🇧🇷': `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><circle cx="18" cy="18" r="18" fill="#009C3B"/><polygon points="18,5 32,18 18,31 4,18" fill="#FFDF00"/><circle cx="18" cy="18" r="7.5" fill="#002776"/><path d="M11 17.5 Q18 14.5 25 19.5" stroke="#fff" stroke-width="2" fill="none"/></svg>')}`,
  '🇩🇪': `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><clipPath id="c"><circle cx="18" cy="18" r="18"/></clipPath><g clip-path="url(#c)"><rect y="0" width="36" height="12" fill="#111"/><rect y="12" width="36" height="12" fill="#DD0000"/><rect y="24" width="36" height="12" fill="#FFCE00"/></g></svg>')}`,
  '🇯🇵': `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><circle cx="18" cy="18" r="18" fill="#fff"/><circle cx="18" cy="18" r="8.5" fill="#BC002D"/></svg>')}`,
  '🇫🇷': `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><clipPath id="c"><circle cx="18" cy="18" r="18"/></clipPath><g clip-path="url(#c)"><rect x="0" width="12" height="36" fill="#002395"/><rect x="12" width="12" height="36" fill="#fff"/><rect x="24" width="12" height="36" fill="#ED2939"/></g></svg>')}`,
  '🇬🇧': `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><clipPath id="c"><circle cx="18" cy="18" r="18"/></clipPath><g clip-path="url(#c)"><rect width="36" height="36" fill="#012169"/><path d="M0 0L36 36M36 0L0 36" stroke="#fff" stroke-width="6"/><path d="M0 0L36 36M36 0L0 36" stroke="#C8102E" stroke-width="2.5"/><path d="M18 0V36M0 18H36" stroke="#fff" stroke-width="9"/><path d="M18 0V36M0 18H36" stroke="#C8102E" stroke-width="5"/></g></svg>')}`,
  '🇦🇷': `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><clipPath id="c"><circle cx="18" cy="18" r="18"/></clipPath><g clip-path="url(#c)"><rect y="0" width="36" height="12" fill="#74ACDF"/><rect y="12" width="36" height="12" fill="#fff"/><rect y="24" width="36" height="12" fill="#74ACDF"/><circle cx="18" cy="18" r="4" fill="#F6B40E"/></g></svg>')}`,
};

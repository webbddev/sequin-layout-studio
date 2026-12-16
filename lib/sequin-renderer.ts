import {
  getMetallicToneStops,
  hexToRgb,
  mixHexColors,
} from './sequin-palettes';
import { CanvasConfig, SequinItem } from './sequin-types';

function hashSequinShimmer(seq: SequinItem): number {
  const s = seq.id;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const spatial = Math.sin(seq.xMm * 12.9898 + seq.yMm * 78.233) * 43758.5453;
  const frac = spatial - Math.floor(spatial);
  const idNorm = (h >>> 0) / 4294967295;
  return (idNorm * 0.65 + frac * 0.35) * 2 - 1; // -1..1
}

function adjustColor(hex: string, amount: number): string {
  const { r, g, b } = hexToRgb(hex);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${clamp(r + amount)}, ${clamp(g + amount)}, ${clamp(b + amount)})`;
}

function rgbaColor(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

/**
 * Draw a single sequin centered at (cx, cy) with pixel radius r.
 */
export function drawSequin(
  ctx: CanvasRenderingContext2D,
  seq: SequinItem,
  cx: number,
  cy: number,
  r: number,
  lightAngleDeg: number,
  viewMode: 'realistic' | 'schematic'
) {
  if (r < 0.7) return;

  if (viewMode === 'schematic') {
    ctx.save();
    // Subtle transparent center so printed reference photo remains crisp underneath
    ctx.globalAlpha = Math.max(0.2, Math.min(1, seq.opacity + 0.15));
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = rgbaColor(seq.colorHex, 0.12);
    ctx.fill();

    // Outer high-contrast casing stroke so pale/white circles stay legible on bright petals
    ctx.lineWidth = Math.max(1.2, r * 0.16);
    ctx.strokeStyle = 'rgba(17, 19, 24, 0.65)';
    ctx.stroke();

    // Inner color-coded ring
    ctx.lineWidth = Math.max(0.75, r * 0.1);
    ctx.strokeStyle = seq.colorHex;
    ctx.stroke();

    // Center needle puncture dot with white halo + dark core (visible on any fabric tone)
    const dotR = Math.max(1.1, r * 0.16);
    ctx.beginPath();
    ctx.arc(cx, cy, dotR * 1.35, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
    ctx.fillStyle = '#111318';
    ctx.fill();

    // Millimeter diameter label legible on fabric print
    const badgeText = String(seq.diameterMm);
    if (r >= 6.2) {
      const fontSize = Math.max(7, Math.round(r * (badgeText.length > 1 ? 0.56 : 0.68)));
      const textY = cy + r * 0.48;
      ctx.font = `700 ${fontSize}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(2, fontSize * 0.28);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.strokeText(badgeText, cx, textY);
      ctx.fillStyle = '#111318';
      ctx.fillText(badgeText, cx, textY);
    }
    ctx.restore();
    return;
  }

  // Realistic render
  const lightRad = (lightAngleDeg * Math.PI) / 180;
  const lx = Math.cos(lightRad);
  const ly = Math.sin(lightRad);

  ctx.save();

  // 1. Subtle drop shadow for physical overlap ("чешуя") depth
  ctx.save();
  ctx.globalAlpha = Math.min(0.42, seq.opacity * 0.45);
  ctx.beginPath();
  ctx.arc(cx - lx * r * 0.14, cy - ly * r * 0.14, r * 0.99, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fill();
  ctx.restore();

  // 2. Main sequin disc by series finish
  const effectiveAlpha = Math.max(
    0.01,
    seq.series === 'opaline' ? seq.opacity * 0.82 : seq.opacity
  );
  ctx.globalAlpha = effectiveAlpha;

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);

  if (seq.series === 'opaline') {
    // Pearlescent translucent opaline body with milky iridescent center
    const grad = ctx.createRadialGradient(
      cx + lx * r * 0.3,
      cy + ly * r * 0.3,
      r * 0.08,
      cx,
      cy,
      r
    );
    grad.addColorStop(0, rgbaColor('#FFFFFF', 0.88));
    grad.addColorStop(0.35, adjustColor(seq.colorHex, 34));
    grad.addColorStop(0.8, seq.colorHex);
    grad.addColorStop(1, adjustColor(seq.colorHex, -18));
    ctx.fillStyle = grad;
    ctx.fill();

    // Soft opal rim
    ctx.lineWidth = Math.max(0.6, r * 0.07);
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.stroke();
  } else if (seq.series === 'satinati') {
    // Silky matte satin finish
    const grad = ctx.createRadialGradient(
      cx + lx * r * 0.25,
      cy + ly * r * 0.25,
      r * 0.1,
      cx - lx * r * 0.2,
      cy - ly * r * 0.2,
      r * 1.15
    );
    grad.addColorStop(0, adjustColor(seq.colorHex, 24));
    grad.addColorStop(0.55, seq.colorHex);
    grad.addColorStop(1, adjustColor(seq.colorHex, -30));
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.lineWidth = Math.max(0.5, r * 0.06);
    ctx.strokeStyle = adjustColor(seq.colorHex, -42);
    ctx.stroke();
  } else if (seq.series === 'metallizzati') {
    // Metallizzati 2005: intense bright lacquer on a mirror silver polyester base + shimmer ("переливание")
    const stops = getMetallicToneStops(seq.colorHex);
    const phase = hashSequinShimmer(seq);
    const tiltAngle = lightRad + seq.rotation * 0.45 + phase * 0.44;
    const flare =
      0.5 + 0.5 * Math.cos(seq.rotation * 0.9 + phase * 2.2 + lightRad * 1.35);

    const tx = Math.cos(tiltAngle);
    const ty = Math.sin(tiltAngle);
    const dx = tx * r;
    const dy = ty * r;

    // 1) Mirror silver-polyester base filtered through intense colored lacquer
    const grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
    grad.addColorStop(0, stops.deep);
    grad.addColorStop(0.24, stops.rich);
    grad.addColorStop(0.46, stops.vivid);
    grad.addColorStop(
      0.66,
      mixHexColors(stops.glint, stops.silverPeak, 0.25 + flare * 0.55)
    );
    grad.addColorStop(0.84, flare > 0.42 ? stops.silverPeak : stops.glint);
    grad.addColorStop(1, stops.vivid);
    ctx.fillStyle = grad;
    ctx.fill();

    // 2) Anisotropic radial sheen across the cupped surface (matches physical silver-base foil reflection)
    if (r >= 2.0) {
      const sheenX = cx + tx * r * 0.34;
      const sheenY = cy + ty * r * 0.34;
      const sheenGrad = ctx.createRadialGradient(
        sheenX,
        sheenY,
        r * 0.04,
        cx,
        cy,
        r * 1.05
      );
      sheenGrad.addColorStop(
        0,
        `rgba(255, 255, 255, ${(0.34 + flare * 0.38).toFixed(2)})`
      );
      sheenGrad.addColorStop(
        0.38,
        `rgba(255, 255, 255, ${(0.1 + flare * 0.14).toFixed(2)})`
      );
      sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = sheenGrad;
      ctx.fill();
    }

    // 3) Secondary opposite bevel glint on larger discs for genuine foil iridescence
    if (r >= 4.0 && flare > 0.32) {
      ctx.beginPath();
      ctx.arc(
        cx - tx * r * 0.46,
        cy - ty * r * 0.46,
        r * 0.26,
        0,
        Math.PI * 2
      );
      ctx.fillStyle = rgbaColor(stops.silverPeak, 0.16 + flare * 0.22);
      ctx.fill();
    }

    // 4) Punched silver-polyester bevel rim (lit mirror edge -> deep lacquer shadow edge)
    const rimGrad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
    rimGrad.addColorStop(0, stops.deep);
    rimGrad.addColorStop(0.55, stops.glint);
    rimGrad.addColorStop(1, stops.silverPeak);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(0.65, r * 0.085);
    ctx.strokeStyle = rimGrad;
    ctx.stroke();
  } else {
    // Custom: standard specular reflection
    const angle = lightRad + seq.rotation * 0.35;
    const dx = Math.cos(angle) * r;
    const dy = Math.sin(angle) * r;
    const grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
    grad.addColorStop(0, adjustColor(seq.colorHex, -52));
    grad.addColorStop(0.28, adjustColor(seq.colorHex, 18));
    grad.addColorStop(0.46, adjustColor(seq.colorHex, 85));
    grad.addColorStop(0.54, '#FFFFFF');
    grad.addColorStop(0.66, adjustColor(seq.colorHex, 40));
    grad.addColorStop(1, adjustColor(seq.colorHex, -45));
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.lineWidth = Math.max(0.6, r * 0.08);
    ctx.strokeStyle = adjustColor(seq.colorHex, 45);
    ctx.stroke();
  }

  // 3. Subtle specular highlight crescent for 3D cup depth (Opaline / Custom)
  if (r >= 2.5 && (seq.series === 'opaline' || seq.series === 'custom')) {
    ctx.beginPath();
    ctx.arc(
      cx + lx * r * 0.32,
      cy + ly * r * 0.32,
      r * 0.22,
      0,
      Math.PI * 2
    );
    ctx.fillStyle =
      seq.series === 'custom'
        ? 'rgba(255, 255, 255, 0.55)'
        : 'rgba(255, 255, 255, 0.38)';
    ctx.fill();
  }

  // 4. Central sewing hole (exposed silver-polyester bevel for Metallizzati)
  const holeR = Math.max(0.8, r * 0.16);
  ctx.globalAlpha = Math.min(0.85, Math.max(0.01, seq.opacity * 0.85));
  ctx.beginPath();
  ctx.arc(cx, cy, holeR, 0, Math.PI * 2);
  ctx.fillStyle =
    seq.series === 'metallizzati'
      ? 'rgba(15, 17, 22, 0.65)'
      : 'rgba(15, 17, 22, 0.62)';
  ctx.fill();

  if (seq.series === 'metallizzati' ? r >= 3.2 : r >= 3.5) {
    ctx.beginPath();
    ctx.arc(cx, cy, holeR, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(
      seq.series === 'metallizzati' ? 0.45 : 0.4,
      r * (seq.series === 'metallizzati' ? 0.045 : 0.04)
    );
    ctx.strokeStyle =
      seq.series === 'metallizzati'
        ? 'rgba(255, 255, 255, 0.72)'
        : 'rgba(255, 255, 255, 0.45)';
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Render the entire composition (cloth, optional reference image, grid, sequins)
 * onto a target canvas context occupying (0, 0, widthPx, heightPx).
 */
export function renderComposition(
  ctx: CanvasRenderingContext2D,
  widthPx: number,
  heightPx: number,
  config: CanvasConfig,
  sequins: SequinItem[],
  refImage: HTMLImageElement | HTMLCanvasElement | null,
  options?: {
    showGrid?: boolean;
    overrideViewMode?: 'realistic' | 'schematic';
    overrideImageOpacity?: number;
  }
) {
  const pxPerMm = widthPx / config.physicalWidthMm;
  const viewMode = options?.overrideViewMode ?? config.viewMode;
  const imageOpacity = options?.overrideImageOpacity ?? config.imageOpacity;

  // 1. Cloth background
  ctx.fillStyle = config.clothColor;
  ctx.fillRect(0, 0, widthPx, heightPx);

  // Subtle woven fabric texture when zoomed in or exported
  if (viewMode === 'realistic') {
    ctx.save();
    ctx.globalAlpha = 0.035;
    ctx.fillStyle = '#000000';
    const step = Math.max(3, Math.round(pxPerMm * 0.8));
    for (let y = 0; y < heightPx; y += step * 2) {
      ctx.fillRect(0, y, widthPx, 1);
    }
    for (let x = 0; x < widthPx; x += step * 2) {
      ctx.fillRect(x, 0, 1, heightPx);
    }
    ctx.restore();
  }

  // 2. Reference image underlay
  if (refImage && imageOpacity > 0) {
    ctx.save();
    ctx.globalAlpha = imageOpacity / 100;
    const imgScale = config.imageScale ?? 1;
    const offX = (config.imageOffsetXMm ?? 0) * pxPerMm;
    const offY = (config.imageOffsetYMm ?? 0) * pxPerMm;
    const drawW = widthPx * imgScale;
    const drawH = heightPx * imgScale;
    const centerX = widthPx / 2 + offX - drawW / 2;
    const centerY = heightPx / 2 + offY - drawH / 2;
    ctx.drawImage(refImage, centerX, centerY, drawW, drawH);
    ctx.restore();
  }

  // 3. Optional millimeter grid (every 10 mm = 1 cm)
  if (options?.showGrid ?? config.showGrid) {
    ctx.save();
    const step10 = 10 * pxPerMm;
    ctx.strokeStyle =
      config.clothColor.toLowerCase() === '#111318' ||
      config.clothColor.toLowerCase() === '#000000'
        ? 'rgba(255,255,255,0.12)'
        : 'rgba(0,0,0,0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = step10; x < widthPx; x += step10) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, heightPx);
    }
    for (let y = step10; y < heightPx; y += step10) {
      ctx.moveTo(0, y);
      ctx.lineTo(widthPx, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 4. Sequins
  for (let i = 0; i < sequins.length; i++) {
    const seq = sequins[i];
    const cx = seq.xMm * pxPerMm;
    const cy = seq.yMm * pxPerMm;
    const r = (seq.diameterMm / 2) * pxPerMm;
    drawSequin(ctx, seq, cx, cy, r, config.lightAngleDeg, viewMode);
  }
}

/**
 * Sample RGB pixel color from an offscreen pixel buffer at physical (xMm, yMm),
 * accounting for reference image offset and scale.
 */
export function sampleImageRgb(
  imageData: ImageData | null,
  physicalWidthMm: number,
  physicalHeightMm: number,
  xMm: number,
  yMm: number,
  imageOffsetXMm = 0,
  imageOffsetYMm = 0,
  imageScale = 1
): { r: number; g: number; b: number; a: number } | null {
  if (!imageData) return null;
  const drawW = physicalWidthMm * imageScale;
  const drawH = physicalHeightMm * imageScale;
  const imgLeft = physicalWidthMm / 2 + imageOffsetXMm - drawW / 2;
  const imgTop = physicalHeightMm / 2 + imageOffsetYMm - drawH / 2;
  const u = (xMm - imgLeft) / drawW;
  const v = (yMm - imgTop) / drawH;
  if (u < 0 || u >= 1 || v < 0 || v >= 1) return null;
  const px = Math.floor(u * imageData.width);
  const py = Math.floor(v * imageData.height);
  const idx = (py * imageData.width + px) * 4;
  return {
    r: imageData.data[idx],
    g: imageData.data[idx + 1],
    b: imageData.data[idx + 2],
    a: imageData.data[idx + 3],
  };
}

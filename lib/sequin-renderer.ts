import { hexToRgb } from './sequin-palettes';
import { CanvasConfig, SequinItem } from './sequin-types';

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
    ctx.globalAlpha = Math.max(0.45, seq.opacity);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = rgbaColor(seq.colorHex, 0.22);
    ctx.fill();
    ctx.lineWidth = Math.max(0.8, r * 0.1);
    ctx.strokeStyle = seq.colorHex;
    ctx.stroke();

    // Center needle hole
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(0.9, r * 0.15), 0, Math.PI * 2);
    ctx.fillStyle = '#111318';
    ctx.fill();

    // Diameter number if large enough on screen
    if (r >= 9) {
      ctx.fillStyle = '#111318';
      ctx.font = `600 ${Math.round(r * 0.55)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(seq.diameterMm), cx, cy + r * 0.45);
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
  const effectiveAlpha =
    seq.series === 'opaline' ? Math.max(0.15, seq.opacity * 0.82) : seq.opacity;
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
  } else {
    // Metallizzati (and custom): high-contrast specular reflection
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

    // Crisp metallic bevel rim
    ctx.lineWidth = Math.max(0.6, r * 0.08);
    ctx.strokeStyle = adjustColor(seq.colorHex, 45);
    ctx.stroke();
  }

  // 3. Subtle specular highlight crescent for 3D cup depth
  if (r >= 2.5 && seq.series !== 'satinati') {
    ctx.beginPath();
    ctx.arc(
      cx + lx * r * 0.32,
      cy + ly * r * 0.32,
      r * 0.22,
      0,
      Math.PI * 2
    );
    ctx.fillStyle =
      seq.series === 'metallizzati'
        ? 'rgba(255, 255, 255, 0.55)'
        : 'rgba(255, 255, 255, 0.38)';
    ctx.fill();
  }

  // 4. Central sewing hole
  const holeR = Math.max(0.8, r * 0.16);
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(cx, cy, holeR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 17, 22, 0.62)';
  ctx.fill();

  if (r >= 3.5) {
    ctx.beginPath();
    ctx.arc(cx, cy, holeR, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(0.4, r * 0.04);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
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

import { ALL_PALETTE_COLORS, hexToRgb } from './sequin-palettes';
import { sampleImageRgb } from './sequin-renderer';
import {
  AiAnalysisResult,
  AiFillScope,
  AiFlowMode,
  AiRegionStitchStyle,
  AiSemanticRegion,
  AiVariantId,
  AiVariantPreview,
  InventoryProfile,
  PaletteColor,
  SequinDiameter,
  SequinItem,
  StockSeriesKey,
} from './sequin-types';

export interface PointMm {
  xMm: number;
  yMm: number;
}

export const INVENTORY_STORAGE_KEY = 'paillette_inventory_profile_v1';

const GRAMS_PER_SEQUIN: Record<SequinDiameter, number> = {
  2: 0.0045,
  3: 0.011,
  4: 0.022,
};

export function createDefaultInventoryProfile(): InventoryProfile {
  const colors: InventoryProfile['colors'] = {};
  for (const c of ALL_PALETTE_COLORS) {
    colors[c.id] = {
      enabled: true,
      sizes: [2, 3, 4],
    };
  }
  return {
    enabledSeries: {
      opaline: true,
      satinati: true,
      metallizzati: true,
    },
    colors,
    maxColors: 8,
  };
}

export function loadInventoryProfile(): InventoryProfile {
  const fallback = createDefaultInventoryProfile();
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(INVENTORY_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<InventoryProfile>;
    if (!parsed || typeof parsed !== 'object') return fallback;

    const enabledSeries: Record<StockSeriesKey, boolean> = {
      opaline: parsed.enabledSeries?.opaline ?? true,
      satinati: parsed.enabledSeries?.satinati ?? true,
      metallizzati: parsed.enabledSeries?.metallizzati ?? true,
    };

    const colors = { ...fallback.colors };
    if (parsed.colors && typeof parsed.colors === 'object') {
      for (const c of ALL_PALETTE_COLORS) {
        const entry = parsed.colors[c.id];
        if (entry && typeof entry.enabled === 'boolean' && Array.isArray(entry.sizes)) {
          const validSizes = entry.sizes.filter(
            (s): s is SequinDiameter => s === 2 || s === 3 || s === 4
          );
          colors[c.id] = {
            enabled: entry.enabled,
            sizes:
              validSizes.length > 0
                ? Array.from(new Set(validSizes)).sort((a, b) => a - b)
                : [3],
          };
        }
      }
    }

    const maxColors =
      typeof parsed.maxColors === 'number' && Number.isFinite(parsed.maxColors)
        ? Math.max(0, Math.min(24, Math.round(parsed.maxColors)))
        : 8;

    return { enabledSeries, colors, maxColors };
  } catch {
    return fallback;
  }
}

export function saveInventoryProfile(profile: InventoryProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INVENTORY_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota errors
  }
}

export interface StockPoolEntry {
  color: PaletteColor;
  rgb: { r: number; g: number; b: number };
  sizes: SequinDiameter[];
}

export function getAvailableStockEntries(profile: InventoryProfile): StockPoolEntry[] {
  const pool: StockPoolEntry[] = [];
  for (const c of ALL_PALETTE_COLORS) {
    const seriesKey = c.series as StockSeriesKey;
    if (!profile.enabledSeries[seriesKey]) continue;
    const entry = profile.colors[c.id];
    if (!entry || !entry.enabled || entry.sizes.length === 0) continue;
    pool.push({
      color: c,
      rgb: hexToRgb(c.hex),
      sizes: [...entry.sizes].sort((a, b) => a - b),
    });
  }
  return pool;
}

export function prepareCanvasAlignedImageDataUrl(
  img: HTMLImageElement | HTMLCanvasElement,
  physicalWidthMm: number,
  physicalHeightMm: number,
  imageOffsetXMm = 0,
  imageOffsetYMm = 0,
  imageScale = 1,
  maxDim = 768
): string {
  const safeW = Math.max(1, physicalWidthMm);
  const safeH = Math.max(1, physicalHeightMm);
  const scaleToCanvas = maxDim / Math.max(safeW, safeH);
  const targetW = Math.max(16, Math.round(safeW * scaleToCanvas));
  const targetH = Math.max(16, Math.round(safeH * scaleToCanvas));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);

  const pxPerMm = targetW / safeW;
  const offX = imageOffsetXMm * pxPerMm;
  const offY = imageOffsetYMm * pxPerMm;
  const drawW = targetW * imageScale;
  const drawH = targetH * imageScale;
  const centerX = targetW / 2 + offX - drawW / 2;
  const centerY = targetH / 2 + offY - drawH / 2;
  ctx.drawImage(img, centerX, centerY, drawW, drawH);
  return canvas.toDataURL('image/jpeg', 0.86);
}

export function prepareResizedImageDataUrl(
  img: HTMLImageElement | HTMLCanvasElement,
  maxDim = 768
): string {
  const srcW =
    img instanceof HTMLImageElement ? img.naturalWidth || img.width : img.width;
  const srcH =
    img instanceof HTMLImageElement ? img.naturalHeight || img.height : img.height;
  const w = Math.max(1, srcW);
  const h = Math.max(1, srcH);
  const scale = Math.min(1, maxDim / Math.max(w, h));
  const targetW = Math.max(1, Math.round(w * scale));
  const targetH = Math.max(1, Math.round(h * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);
  return canvas.toDataURL('image/jpeg', 0.86);
}

export function pointInPolygon(x: number, y: number, poly: PointMm[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].xMm;
    const yi = poly[i].yMm;
    const xj = poly[j].xMm;
    const yj = poly[j].yMm;
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToPolygonBoundary(x: number, y: number, poly: PointMm[]): number {
  let minSq = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ax = poly[j].xMm;
    const ay = poly[j].yMm;
    const bx = poly[i].xMm;
    const by = poly[i].yMm;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq === 0 ? 0 : ((x - ax) * dx + (y - ay) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const px = ax + t * dx;
    const py = ay + t * dy;
    const dSq = (x - px) * (x - px) + (y - py) * (y - py);
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
}

function polygonBounds(poly: PointMm[]): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
  cy: number;
  area: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let sumX = 0;
  let sumY = 0;
  for (const p of poly) {
    if (p.xMm < minX) minX = p.xMm;
    if (p.xMm > maxX) maxX = p.xMm;
    if (p.yMm < minY) minY = p.yMm;
    if (p.yMm > maxY) maxY = p.yMm;
    sumX += p.xMm;
    sumY += p.yMm;
  }
  let area2 = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    area2 += poly[j].xMm * poly[i].yMm - poly[i].xMm * poly[j].yMm;
  }
  const n = Math.max(1, poly.length);
  return {
    minX,
    maxX,
    minY,
    maxY,
    cx: sumX / n,
    cy: sumY / n,
    area: Math.abs(area2) * 0.5,
  };
}

/**
 * Chaikin corner-cutting smoothing so coarse AI polygons become organic curved petals/leaves.
 */
function smoothClosedPolygon(poly: PointMm[], iterations = 2): PointMm[] {
  if (poly.length < 3) return poly;
  let pts = poly;
  for (let it = 0; it < iterations; it++) {
    const next: PointMm[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p0 = pts[i];
      const p1 = pts[(i + 1) % pts.length];
      next.push({
        xMm: p0.xMm * 0.75 + p1.xMm * 0.25,
        yMm: p0.yMm * 0.75 + p1.yMm * 0.25,
      });
      next.push({
        xMm: p0.xMm * 0.25 + p1.xMm * 0.75,
        yMm: p0.yMm * 0.25 + p1.yMm * 0.75,
      });
    }
    pts = next;
  }
  return pts;
}

class SpatialHash {
  private cellSize = 4;
  private buckets = new Map<string, { x: number; y: number; r: number }[]>();

  constructor(existing: SequinItem[]) {
    for (const s of existing) {
      this.insert(s.xMm, s.yMm, s.diameterMm / 2);
    }
  }

  private key(cx: number, cy: number): string {
    return `${cx},${cy}`;
  }

  insert(x: number, y: number, r: number) {
    const cx = Math.floor(x / this.cellSize);
    const cy = Math.floor(y / this.cellSize);
    const k = this.key(cx, cy);
    const arr = this.buckets.get(k);
    if (arr) arr.push({ x, y, r });
    else this.buckets.set(k, [{ x, y, r }]);
  }

  canPlace(x: number, y: number, r: number, overlapFactor: number): boolean {
    const cx = Math.floor(x / this.cellSize);
    const cy = Math.floor(y / this.cellSize);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dy = -2; dy <= 2; dy++) {
        const list = this.buckets.get(this.key(cx + dx, cy + dy));
        if (!list) continue;
        for (const item of list) {
          const minDist = (r + item.r) * (1 - overlapFactor);
          const ddx = x - item.x;
          const ddy = y - item.y;
          if (ddx * ddx + ddy * ddy < minDist * minDist) {
            return false;
          }
        }
      }
    }
    return true;
  }
}

interface EdgeField {
  width: number;
  height: number;
  strength: Float32Array;
  tangentAngle: Float32Array;
}

function buildEdgeField(imageData: ImageData): EdgeField {
  const { width, height, data } = imageData;
  const total = width * height;
  const lum = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const o = i * 4;
    const a = data[o + 3] / 255;
    lum[i] =
      (0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2]) * a +
      245 * (1 - a);
  }

  const strength = new Float32Array(total);
  const tangentAngle = new Float32Array(total);

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      const gx =
        -lum[idx - width - 1] +
        lum[idx - width + 1] -
        2 * lum[idx - 1] +
        2 * lum[idx + 1] -
        lum[idx + width - 1] +
        lum[idx + width + 1];
      const gy =
        -lum[idx - width - 1] -
        2 * lum[idx - width] -
        lum[idx - width + 1] +
        lum[idx + width - 1] +
        2 * lum[idx + width] +
        lum[idx + width + 1];
      const mag = Math.sqrt(gx * gx + gy * gy) / 1020;
      strength[idx] = Math.min(1, mag * 2.2);
      tangentAngle[idx] = Math.atan2(gy, gx) + Math.PI / 2;
    }
  }

  return { width, height, strength, tangentAngle };
}

function sampleEdgeAtMm(
  field: EdgeField | null,
  xMm: number,
  yMm: number,
  physicalWidthMm: number,
  physicalHeightMm: number,
  imageOffsetXMm: number,
  imageOffsetYMm: number,
  imageScale: number
): { strength: number; tangentAngle: number } {
  if (!field) return { strength: 0, tangentAngle: 0 };
  const relX = (xMm - imageOffsetXMm) / (physicalWidthMm * imageScale);
  const relY = (yMm - imageOffsetYMm) / (physicalHeightMm * imageScale);
  if (relX < 0 || relX > 1 || relY < 0 || relY > 1) {
    return { strength: 0, tangentAngle: 0 };
  }
  const px = Math.min(field.width - 1, Math.max(0, Math.round(relX * (field.width - 1))));
  const py = Math.min(field.height - 1, Math.max(0, Math.round(relY * (field.height - 1))));
  const idx = py * field.width + px;
  return {
    strength: field.strength[idx],
    tangentAngle: field.tangentAngle[idx],
  };
}

interface SmoothTangentField {
  cols: number;
  rows: number;
  cos2: Float32Array;
  sin2: Float32Array;
  strength: Float32Array;
}

function buildSmoothTangentField(edgeField: EdgeField): SmoothTangentField {
  const aspect = edgeField.height / Math.max(1, edgeField.width);
  const cols = Math.min(96, Math.max(24, Math.round(96 / Math.max(1, aspect > 1 ? aspect : 1))));
  const rows = Math.min(96, Math.max(24, Math.round(cols * aspect)));
  const total = cols * rows;

  const cos2 = new Float32Array(total);
  const sin2 = new Float32Array(total);
  const weightSum = new Float32Array(total);
  const counts = new Float32Array(total);

  for (let y = 1; y < edgeField.height - 1; y++) {
    const gy = Math.min(rows - 1, Math.floor((y / edgeField.height) * rows));
    for (let x = 1; x < edgeField.width - 1; x++) {
      const gx = Math.min(cols - 1, Math.floor((x / edgeField.width) * cols));
      const idx = y * edgeField.width + x;
      const gIdx = gy * cols + gx;
      const s = edgeField.strength[idx];
      const w = s * s;
      const a = edgeField.tangentAngle[idx];
      cos2[gIdx] += Math.cos(a * 2) * w;
      sin2[gIdx] += Math.sin(a * 2) * w;
      weightSum[gIdx] += s;
      counts[gIdx] += 1;
    }
  }

  for (let i = 0; i < total; i++) {
    const c = Math.max(1, counts[i]);
    cos2[i] /= c;
    sin2[i] /= c;
    weightSum[i] /= c;
  }

  // Separable [1, 2, 1] / 4 binomial smoothing (3 passes) for organic flow lines
  const blurPass = (arr: Float32Array) => {
    const tmp = new Float32Array(total);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cPrev = Math.max(0, c - 1);
        const cNext = Math.min(cols - 1, c + 1);
        tmp[r * cols + c] =
          arr[r * cols + cPrev] * 0.25 +
          arr[r * cols + c] * 0.5 +
          arr[r * cols + cNext] * 0.25;
      }
    }
    for (let r = 0; r < rows; r++) {
      const rPrev = Math.max(0, r - 1);
      const rNext = Math.min(rows - 1, r + 1);
      for (let c = 0; c < cols; c++) {
        arr[r * cols + c] =
          tmp[rPrev * cols + c] * 0.25 +
          tmp[r * cols + c] * 0.5 +
          tmp[rNext * cols + c] * 0.25;
      }
    }
  };

  for (let p = 0; p < 3; p++) {
    blurPass(cos2);
    blurPass(sin2);
    blurPass(weightSum);
  }

  const strength = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const mag = Math.hypot(cos2[i], sin2[i]);
    strength[i] = Math.min(1, Math.max(weightSum[i] * 1.4, Math.sqrt(mag) * 1.9));
  }

  return { cols, rows, cos2, sin2, strength };
}

function sampleSmoothedTangentAtMm(
  field: SmoothTangentField | null,
  xMm: number,
  yMm: number,
  physicalWidthMm: number,
  physicalHeightMm: number,
  imageOffsetXMm: number,
  imageOffsetYMm: number,
  imageScale: number
): { strength: number; tangentAngle: number } {
  if (!field) return { strength: 0, tangentAngle: 0 };
  const relX = (xMm - imageOffsetXMm) / (physicalWidthMm * imageScale);
  const relY = (yMm - imageOffsetYMm) / (physicalHeightMm * imageScale);
  if (relX < 0 || relX > 1 || relY < 0 || relY > 1) {
    return { strength: 0, tangentAngle: 0 };
  }

  const fx = Math.min(field.cols - 1, Math.max(0, relX * (field.cols - 1)));
  const fy = Math.min(field.rows - 1, Math.max(0, relY * (field.rows - 1)));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(field.cols - 1, x0 + 1);
  const y1 = Math.min(field.rows - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const i00 = y0 * field.cols + x0;
  const i10 = y0 * field.cols + x1;
  const i01 = y1 * field.cols + x0;
  const i11 = y1 * field.cols + x1;

  const bilerp = (arr: Float32Array) =>
    (arr[i00] * (1 - tx) + arr[i10] * tx) * (1 - ty) +
    (arr[i01] * (1 - tx) + arr[i11] * tx) * ty;

  const c2 = bilerp(field.cos2);
  const s2 = bilerp(field.sin2);
  const str = bilerp(field.strength);

  return {
    strength: Math.hypot(c2, s2) < 1e-5 ? 0 : str,
    tangentAngle: 0.5 * Math.atan2(s2, c2),
  };
}

/**
 * Blend a primary stitch direction with a modulo-PI local image tangent without 180-deg flips.
 */
function blendOrientedAngle(
  primaryAngle: number,
  guideAngle: number,
  weight: number
): number {
  let aligned = guideAngle;
  if (Math.cos(aligned - primaryAngle) < 0) {
    aligned += Math.PI;
  }
  const diff = Math.atan2(
    Math.sin(aligned - primaryAngle),
    Math.cos(aligned - primaryAngle)
  );
  return primaryAngle + diff * Math.max(0, Math.min(1, weight));
}

function perceptualDistSq(
  r: number,
  g: number,
  b: number,
  rgb: { r: number; g: number; b: number }
): number {
  const rmean = (r + rgb.r) / 2;
  const dr = r - rgb.r;
  const dg = g - rgb.g;
  const db = b - rgb.b;
  return (2 + rmean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rmean) / 256) * db * db;
}

interface SheetRegion {
  region: AiSemanticRegion;
  polyMm: PointMm[];
  spineMm: PointMm[];
  isBackground: boolean;
  layerOrder: number;
}

/**
 * Snap coarse AI polygon vertices along outward normals onto real pixel contrast edges
 * while keeping shapes smooth and preventing collapse.
 */
function refineRegionToImagePixels(params: {
  polyMm: PointMm[];
  edgeField: EdgeField;
  imageData: ImageData;
  physicalWidthMm: number;
  physicalHeightMm: number;
  imageOffsetXMm: number;
  imageOffsetYMm: number;
  imageScale: number;
}): PointMm[] {
  const {
    polyMm,
    edgeField,
    imageData,
    physicalWidthMm,
    physicalHeightMm,
    imageOffsetXMm,
    imageOffsetYMm,
    imageScale,
  } = params;

  const smoothBase = smoothClosedPolygon(polyMm, 2);
  const baseBounds = polygonBounds(smoothBase);
  if (smoothBase.length < 3 || baseBounds.area < 8) {
    return smoothBase;
  }

  let perim = 0;
  for (let i = 0; i < smoothBase.length; i++) {
    const a = smoothBase[i];
    const b = smoothBase[(i + 1) % smoothBase.length];
    perim += Math.hypot(b.xMm - a.xMm, b.yMm - a.yMm);
  }
  const stepMm = Math.max(1.5, Math.min(4.2, perim / 34));
  const pts = resamplePolyline(smoothBase, stepMm, true);
  if (pts.length < 8) return smoothBase;

  // Estimate dominant interior color of the region
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let sCount = 0;
  for (let gy = 0; gy < 5; gy++) {
    const y = baseBounds.minY + ((gy + 0.5) / 5) * (baseBounds.maxY - baseBounds.minY);
    for (let gx = 0; gx < 5; gx++) {
      const x = baseBounds.minX + ((gx + 0.5) / 5) * (baseBounds.maxX - baseBounds.minX);
      if (!pointInPolygon(x, y, smoothBase)) continue;
      const px = sampleImageRgb(
        imageData,
        physicalWidthMm,
        physicalHeightMm,
        x,
        y,
        imageOffsetXMm,
        imageOffsetYMm,
        imageScale
      );
      if (!px || px.a < 28) continue;
      sr += px.r;
      sg += px.g;
      sb += px.b;
      sCount++;
    }
  }
  if (sCount === 0) return smoothBase;
  const domRgb = { r: sr / sCount, g: sg / sCount, b: sb / sCount };

  // Signed winding area determines outward normal sign
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area2 += a.xMm * b.yMm - b.xMm * a.yMm;
  }
  const windingSign = area2 >= 0 ? 1 : -1;

  const maxExcursion = Math.min(3.8, Math.max(1.4, Math.sqrt(baseBounds.area) * 0.25));
  const minT = -Math.min(2.6, maxExcursion * 0.72);
  const maxT = maxExcursion;

  const normals: Array<{ nx: number; ny: number }> = [];
  const rawShifts = new Float32Array(pts.length);

  for (let i = 0; i < pts.length; i++) {
    const prev = pts[(i - 1 + pts.length) % pts.length];
    const cur = pts[i];
    const next = pts[(i + 1) % pts.length];
    const tx = next.xMm - prev.xMm;
    const ty = next.yMm - prev.yMm;
    const tLen = Math.hypot(tx, ty) || 1;
    const utx = tx / tLen;
    const uty = ty / tLen;
    const nx = windingSign * uty;
    const ny = -windingSign * utx;
    normals.push({ nx, ny });

    const boundaryAngle = Math.atan2(uty, utx);
    let bestT = 0;
    let bestScore = 0.24;

    for (let t = minT; t <= maxT + 1e-4; t += 0.45) {
      const cx = cur.xMm + nx * t;
      const cy = cur.yMm + ny * t;
      if (
        cx < 0.5 ||
        cx > physicalWidthMm - 0.5 ||
        cy < 0.5 ||
        cy > physicalHeightMm - 0.5
      ) {
        continue;
      }

      const edge = sampleEdgeAtMm(
        edgeField,
        cx,
        cy,
        physicalWidthMm,
        physicalHeightMm,
        imageOffsetXMm,
        imageOffsetYMm,
        imageScale
      );

      const inPx = sampleImageRgb(
        imageData,
        physicalWidthMm,
        physicalHeightMm,
        cx - nx * 1.15,
        cy - ny * 1.15,
        imageOffsetXMm,
        imageOffsetYMm,
        imageScale
      );
      const outPx = sampleImageRgb(
        imageData,
        physicalWidthMm,
        physicalHeightMm,
        cx + nx * 1.15,
        cy + ny * 1.15,
        imageOffsetXMm,
        imageOffsetYMm,
        imageScale
      );

      let contrastTerm = 0;
      let inMatch = 0.5;
      if (inPx && inPx.a >= 28) {
        inMatch = Math.max(0, 1 - Math.sqrt(perceptualDistSq(inPx.r, inPx.g, inPx.b, domRgb)) / 210);
        if (outPx && outPx.a >= 28) {
          contrastTerm = Math.min(
            1,
            Math.sqrt(perceptualDistSq(inPx.r, inPx.g, inPx.b, outPx)) / 185
          );
        }
      }

      const align = 0.55 + 0.45 * Math.abs(Math.cos(edge.tangentAngle - boundaryAngle));
      const score =
        edge.strength * align * (0.6 + 0.5 * inMatch) +
        contrastTerm * 0.42 -
        Math.abs(t) * 0.065;

      if (score > bestScore) {
        bestScore = score;
        bestT = t;
      }
    }

    rawShifts[i] = bestT;
  }

  // Smooth shifts cyclically along boundary so petals stay silky without jagged teeth
  let shifts = rawShifts;
  for (let pass = 0; pass < 2; pass++) {
    const nextShifts = new Float32Array(pts.length);
    for (let i = 0; i < pts.length; i++) {
      const p = shifts[(i - 1 + pts.length) % pts.length];
      const c = shifts[i];
      const n = shifts[(i + 1) % pts.length];
      nextShifts[i] = p * 0.25 + c * 0.5 + n * 0.25;
    }
    shifts = nextShifts;
  }

  const refined: PointMm[] = pts.map((pt, i) => ({
    xMm: Math.max(0.4, Math.min(physicalWidthMm - 0.4, pt.xMm + normals[i].nx * shifts[i])),
    yMm: Math.max(0.4, Math.min(physicalHeightMm - 0.4, pt.yMm + normals[i].ny * shifts[i])),
  }));

  const refinedBounds = polygonBounds(refined);
  if (
    refinedBounds.area < baseBounds.area * 0.45 ||
    refinedBounds.area > baseBounds.area * 1.9
  ) {
    return smoothBase;
  }

  return smoothClosedPolygon(refined, 1);
}

interface ForegroundMask {
  cols: number;
  rows: number;
  cells: Uint8Array;
}

/**
 * Sample outer canvas backdrop colors and detect uncovered foreground petals/leaves/buds
 * so 'subject-only' mode never leaves missed foreground details blank.
 */
function buildForegroundMask(params: {
  imageData: ImageData;
  physicalWidthMm: number;
  physicalHeightMm: number;
  imageOffsetXMm: number;
  imageOffsetYMm: number;
  imageScale: number;
  subjectRegions: SheetRegion[];
}): ForegroundMask {
  const {
    imageData,
    physicalWidthMm,
    physicalHeightMm,
    imageOffsetXMm,
    imageOffsetYMm,
    imageScale,
    subjectRegions,
  } = params;

  const aspect = physicalHeightMm / Math.max(1, physicalWidthMm);
  const cols = Math.min(120, Math.max(36, Math.round(120 / Math.max(1, aspect > 1 ? aspect : 1))));
  const rows = Math.min(120, Math.max(36, Math.round(cols * aspect)));

  // 1. Sample border pixels to characterize the background fabric / backdrop
  const borderSamples: Array<{ r: number; g: number; b: number }> = [];
  const marginX = Math.max(1, physicalWidthMm * 0.045);
  const marginY = Math.max(1, physicalHeightMm * 0.045);
  const steps = 40;

  const pushSample = (xMm: number, yMm: number) => {
    const px = sampleImageRgb(
      imageData,
      physicalWidthMm,
      physicalHeightMm,
      xMm,
      yMm,
      imageOffsetXMm,
      imageOffsetYMm,
      imageScale
    );
    if (px && px.a >= 28) {
      borderSamples.push({ r: px.r, g: px.g, b: px.b });
    }
  };

  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const x = t * physicalWidthMm;
    const y = t * physicalHeightMm;
    pushSample(x, marginY);
    pushSample(x, physicalHeightMm - marginY);
    pushSample(marginX, y);
    pushSample(physicalWidthMm - marginX, y);
  }

  // Cluster border colors greedily
  interface BgCluster {
    r: number;
    g: number;
    b: number;
    count: number;
    sumR: number;
    sumG: number;
    sumB: number;
  }
  const clusters: BgCluster[] = [];
  for (const s of borderSamples) {
    let matched: BgCluster | null = null;
    let bestD = 2200;
    for (const cl of clusters) {
      const d = perceptualDistSq(s.r, s.g, s.b, cl);
      if (d < bestD) {
        bestD = d;
        matched = cl;
      }
    }
    if (matched) {
      matched.count += 1;
      matched.sumR += s.r;
      matched.sumG += s.g;
      matched.sumB += s.b;
      matched.r = matched.sumR / matched.count;
      matched.g = matched.sumG / matched.count;
      matched.b = matched.sumB / matched.count;
    } else {
      clusters.push({
        r: s.r,
        g: s.g,
        b: s.b,
        count: 1,
        sumR: s.r,
        sumG: s.g,
        sumB: s.b,
      });
    }
  }

  clusters.sort((a, b) => b.count - a.count);
  const keptBg = clusters
    .slice(0, 3)
    .filter((c) => borderSamples.length > 0 && c.count >= borderSamples.length * 0.12);

  let spreadSum = 0;
  if (keptBg.length > 0) {
    for (const s of borderSamples) {
      let minD = Infinity;
      for (const bg of keptBg) {
        const d = perceptualDistSq(s.r, s.g, s.b, bg);
        if (d < minD) minD = d;
      }
      spreadSum += minD;
    }
  }
  const avgBorderSpread = borderSamples.length > 0 ? spreadSum / borderSamples.length : 0;
  const fgThresholdSq = Math.min(9800, Math.max(2500, avgBorderSpread * 2.5 + 1350));

  const raw = new Uint8Array(cols * rows);
  const inAiSub = new Uint8Array(cols * rows);

  for (let ry = 0; ry < rows; ry++) {
    const yMm = ((ry + 0.5) / rows) * physicalHeightMm;
    for (let rx = 0; rx < cols; rx++) {
      const xMm = ((rx + 0.5) / cols) * physicalWidthMm;
      const idx = ry * cols + rx;

      const inSub = subjectRegions.some((sr) => pointInPolygon(xMm, yMm, sr.polyMm));
      if (inSub) {
        inAiSub[idx] = 1;
        raw[idx] = 1;
        continue;
      }

      const px = sampleImageRgb(
        imageData,
        physicalWidthMm,
        physicalHeightMm,
        xMm,
        yMm,
        imageOffsetXMm,
        imageOffsetYMm,
        imageScale
      );
      if (!px || px.a < 28) continue;

      if (keptBg.length === 0) {
        raw[idx] = 1;
        continue;
      }

      let minD = Infinity;
      for (const bg of keptBg) {
        const d = perceptualDistSq(px.r, px.g, px.b, bg);
        if (d < minD) minD = d;
      }
      if (minD > fgThresholdSq) {
        raw[idx] = 1;
      }
    }
  }

  // 2. Despeckle isolated 1-cell noise and plug 1-cell pinholes
  const cells = new Uint8Array(cols * rows);
  for (let ry = 0; ry < rows; ry++) {
    for (let rx = 0; rx < cols; rx++) {
      const idx = ry * cols + rx;
      if (inAiSub[idx]) {
        cells[idx] = 1;
        continue;
      }
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = rx + dx;
          const ny = ry + dy;
          if (nx >= 0 && nx < cols && ny >= 0 && ny < rows) {
            neighbors += raw[ny * cols + nx];
          }
        }
      }
      if (raw[idx] === 1) {
        cells[idx] = neighbors >= 3 ? 1 : 0;
      } else {
        cells[idx] = neighbors >= 6 ? 1 : 0;
      }
    }
  }

  return { cols, rows, cells };
}

function sampleForegroundMask(
  mask: ForegroundMask | null,
  xMm: number,
  yMm: number,
  physicalWidthMm: number,
  physicalHeightMm: number
): boolean {
  if (!mask) return false;
  const rx = Math.min(
    mask.cols - 1,
    Math.max(0, Math.floor((xMm / Math.max(1, physicalWidthMm)) * mask.cols))
  );
  const ry = Math.min(
    mask.rows - 1,
    Math.max(0, Math.floor((yMm / Math.max(1, physicalHeightMm)) * mask.rows))
  );
  return mask.cells[ry * mask.cols + rx] === 1;
}

function selectQuantizedPalette(params: {
  stockPool: StockPoolEntry[];
  maxColors: number;
  imageData: ImageData;
  physicalWidthMm: number;
  physicalHeightMm: number;
  imageOffsetXMm: number;
  imageOffsetYMm: number;
  imageScale: number;
  subjectRegions: SheetRegion[];
  scope: AiFillScope;
  regionPolygonMm?: PointMm[];
  foregroundMask?: ForegroundMask | null;
}): StockPoolEntry[] {
  const {
    stockPool,
    maxColors,
    imageData,
    physicalWidthMm,
    physicalHeightMm,
    imageOffsetXMm,
    imageOffsetYMm,
    imageScale,
    subjectRegions,
    scope,
    regionPolygonMm,
    foregroundMask = null,
  } = params;

  if (maxColors <= 0 || stockPool.length <= maxColors) {
    return stockPool;
  }

  const hits = new Map<string, number>();
  const cols = 36;
  const rows = 36;

  for (let ry = 0; ry < rows; ry++) {
    const yMm = ((ry + 0.5) / rows) * physicalHeightMm;
    for (let rx = 0; rx < cols; rx++) {
      const xMm = ((rx + 0.5) / cols) * physicalWidthMm;
      if (regionPolygonMm && !pointInPolygon(xMm, yMm, regionPolygonMm)) continue;

      const inSubject =
        (subjectRegions.length === 0 && !foregroundMask) ||
        subjectRegions.some((sr) => pointInPolygon(xMm, yMm, sr.polyMm)) ||
        sampleForegroundMask(foregroundMask, xMm, yMm, physicalWidthMm, physicalHeightMm);
      if (scope === 'subject-only' && !inSubject) continue;

      const sampled = sampleImageRgb(
        imageData,
        physicalWidthMm,
        physicalHeightMm,
        xMm,
        yMm,
        imageOffsetXMm,
        imageOffsetYMm,
        imageScale
      );
      if (!sampled || sampled.a < 28) continue;

      let best = stockPool[0];
      let bestDist = Infinity;
      for (const entry of stockPool) {
        const d = perceptualDistSq(sampled.r, sampled.g, sampled.b, entry.rgb);
        if (d < bestDist) {
          bestDist = d;
          best = entry;
        }
      }
      const weight = inSubject ? 3 : 1;
      hits.set(best.color.id, (hits.get(best.color.id) ?? 0) + weight);
    }
  }

  const ranked = [...stockPool].sort(
    (a, b) => (hits.get(b.color.id) ?? 0) - (hits.get(a.color.id) ?? 0)
  );
  const picked = ranked
    .slice(0, maxColors)
    .filter((e) => (hits.get(e.color.id) ?? 0) > 0);
  return picked.length > 0 ? picked : ranked.slice(0, maxColors);
}

function pickInventoryColorAndSize(params: {
  r: number;
  g: number;
  b: number;
  preferredDiameter: SequinDiameter;
  quantizedPool: StockPoolEntry[];
}): { entry: StockPoolEntry; diameterMm: SequinDiameter } {
  const { r, g, b, preferredDiameter, quantizedPool } = params;

  let bestOverall = quantizedPool[0];
  let bestOverallDist = Infinity;

  let bestWithPreferred: StockPoolEntry | null = null;
  let bestWithPreferredDist = Infinity;

  for (const entry of quantizedPool) {
    const dist = perceptualDistSq(r, g, b, entry.rgb);
    if (dist < bestOverallDist) {
      bestOverallDist = dist;
      bestOverall = entry;
    }
    if (entry.sizes.includes(preferredDiameter) && dist < bestWithPreferredDist) {
      bestWithPreferredDist = dist;
      bestWithPreferred = entry;
    }
  }

  if (bestOverall.sizes.includes(preferredDiameter)) {
    return { entry: bestOverall, diameterMm: preferredDiameter };
  }

  if (
    bestWithPreferred &&
    bestWithPreferredDist <= bestOverallDist * 1.9 + 3200
  ) {
    return { entry: bestWithPreferred, diameterMm: preferredDiameter };
  }

  const closestAvailableSize = [...bestOverall.sizes].sort(
    (a, b2) => Math.abs(a - preferredDiameter) - Math.abs(b2 - preferredDiameter)
  )[0];
  return {
    entry: bestOverall,
    diameterMm: closestAvailableSize,
  };
}

function getDefaultOpacityForSeries(series: StockSeriesKey): number {
  switch (series) {
    case 'opaline':
      return 0.8;
    case 'satinati':
      return 0.96;
    case 'metallizzati':
      return 1.0;
  }
}

/**
 * Sample ordered points evenly along a polyline with fixed arc step.
 */
function resamplePolyline(pts: PointMm[], stepMm: number, closed = false): PointMm[] {
  if (pts.length === 0) return [];
  if (pts.length === 1) return [pts[0]];
  const src = closed ? [...pts, pts[0]] : pts;
  const out: PointMm[] = [src[0]];
  let carry = 0;
  let prev = src[0];

  for (let i = 1; i < src.length; i++) {
    const cur = src[i];
    const segDx = cur.xMm - prev.xMm;
    const segDy = cur.yMm - prev.yMm;
    const segLen = Math.hypot(segDx, segDy);
    if (segLen < 1e-5) {
      prev = cur;
      continue;
    }
    let distAlong = stepMm - carry;
    while (distAlong <= segLen) {
      const t = distAlong / segLen;
      out.push({
        xMm: prev.xMm + segDx * t,
        yMm: prev.yMm + segDy * t,
      });
      distAlong += stepMm;
    }
    carry = segLen - (distAlong - stepMm);
    prev = cur;
  }

  if (closed && out.length > 1) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.xMm - last.xMm, first.yMm - last.yMm) < stepMm * 0.55) {
      out.pop();
    }
  }
  return out;
}

/**
 * Extract closed concentric isoline contours of distance-to-boundary inside a polygon
 * using lightweight 2D Marching Squares.
 */
function traceContourIsoline(
  poly: PointMm[],
  targetDistMm: number,
  gridStepMm = 0.75
): PointMm[][] {
  const b = polygonBounds(poly);
  const wMm = b.maxX - b.minX;
  const hMm = b.maxY - b.minY;
  if (wMm < targetDistMm * 2 || hMm < targetDistMm * 2) return [];

  const adaptiveStep = Math.max(gridStepMm, Math.max(wMm, hMm) / 78);
  const cols = Math.min(84, Math.max(8, Math.ceil(wMm / adaptiveStep) + 2));
  const rows = Math.min(84, Math.max(8, Math.ceil(hMm / adaptiveStep) + 2));
  const stepX = wMm / Math.max(1, cols - 2);
  const stepY = hMm / Math.max(1, rows - 2);
  const ox = b.minX - stepX * 0.5;
  const oy = b.minY - stepY * 0.5;

  const sdf = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const y = oy + r * stepY;
    for (let c = 0; c < cols; c++) {
      const x = ox + c * stepX;
      const d = distToPolygonBoundary(x, y, poly);
      sdf[r * cols + c] = pointInPolygon(x, y, poly) ? d : -d;
    }
  }

  type Seg = { ax: number; ay: number; bx: number; by: number };
  const segments: Seg[] = [];

  const interp = (x1: number, y1: number, v1: number, x2: number, y2: number, v2: number) => {
    const denom = v2 - v1;
    const t = Math.abs(denom) < 1e-6 ? 0.5 : (targetDistMm - v1) / denom;
    const ct = Math.max(0, Math.min(1, t));
    return { x: x1 + (x2 - x1) * ct, y: y1 + (y2 - y1) * ct };
  };

  for (let r = 0; r < rows - 1; r++) {
    const y0 = oy + r * stepY;
    const y1 = y0 + stepY;
    for (let c = 0; c < cols - 1; c++) {
      const x0 = ox + c * stepX;
      const x1 = x0 + stepX;
      const v0 = sdf[r * cols + c];
      const v1 = sdf[r * cols + c + 1];
      const v2 = sdf[(r + 1) * cols + c + 1];
      const v3 = sdf[(r + 1) * cols + c];

      const mask =
        (v0 >= targetDistMm ? 8 : 0) |
        (v1 >= targetDistMm ? 4 : 0) |
        (v2 >= targetDistMm ? 2 : 0) |
        (v3 >= targetDistMm ? 1 : 0);
      if (mask === 0 || mask === 15) continue;

      const eTop = () => interp(x0, y0, v0, x1, y0, v1);
      const eRight = () => interp(x1, y0, v1, x1, y1, v2);
      const eBottom = () => interp(x0, y1, v3, x1, y1, v2);
      const eLeft = () => interp(x0, y0, v0, x0, y1, v3);

      const addPair = (p1: { x: number; y: number }, p2: { x: number; y: number }) => {
        if (Math.hypot(p2.x - p1.x, p2.y - p1.y) > 0.05) {
          segments.push({ ax: p1.x, ay: p1.y, bx: p2.x, by: p2.y });
        }
      };

      switch (mask) {
        case 1:
        case 14:
          addPair(eLeft(), eBottom());
          break;
        case 2:
        case 13:
          addPair(eBottom(), eRight());
          break;
        case 3:
        case 12:
          addPair(eLeft(), eRight());
          break;
        case 4:
        case 11:
          addPair(eTop(), eRight());
          break;
        case 5:
          addPair(eLeft(), eTop());
          addPair(eBottom(), eRight());
          break;
        case 6:
        case 9:
          addPair(eTop(), eBottom());
          break;
        case 7:
        case 8:
          addPair(eLeft(), eTop());
          break;
        case 10:
          addPair(eTop(), eRight());
          addPair(eLeft(), eBottom());
          break;
      }
    }
  }

  if (segments.length === 0) return [];

  // Chain segments into ordered polylines
  const used = new Uint8Array(segments.length);
  const loops: PointMm[][] = [];
  const snapTol = Math.max(stepX, stepY) * 0.45;

  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const chain: PointMm[] = [
      { xMm: segments[i].ax, yMm: segments[i].ay },
      { xMm: segments[i].bx, yMm: segments[i].by },
    ];

    let extended = true;
    while (extended) {
      extended = false;
      const tail = chain[chain.length - 1];
      let bestIdx = -1;
      let bestFlip = false;
      let bestDist = snapTol;

      for (let j = 0; j < segments.length; j++) {
        if (used[j]) continue;
        const dA = Math.hypot(segments[j].ax - tail.xMm, segments[j].ay - tail.yMm);
        if (dA < bestDist) {
          bestDist = dA;
          bestIdx = j;
          bestFlip = false;
        }
        const dB = Math.hypot(segments[j].bx - tail.xMm, segments[j].by - tail.yMm);
        if (dB < bestDist) {
          bestDist = dB;
          bestIdx = j;
          bestFlip = true;
        }
      }

      if (bestIdx !== -1) {
        used[bestIdx] = 1;
        const s = segments[bestIdx];
        chain.push(
          bestFlip ? { xMm: s.ax, yMm: s.ay } : { xMm: s.bx, yMm: s.by }
        );
        extended = true;
      }
    }

    // Also try extending backward from head
    let extendedHead = true;
    while (extendedHead) {
      extendedHead = false;
      const head = chain[0];
      let bestIdx = -1;
      let bestFlip = false;
      let bestDist = snapTol;

      for (let j = 0; j < segments.length; j++) {
        if (used[j]) continue;
        const dB = Math.hypot(segments[j].bx - head.xMm, segments[j].by - head.yMm);
        if (dB < bestDist) {
          bestDist = dB;
          bestIdx = j;
          bestFlip = false;
        }
        const dA = Math.hypot(segments[j].ax - head.xMm, segments[j].ay - head.yMm);
        if (dA < bestDist) {
          bestDist = dA;
          bestIdx = j;
          bestFlip = true;
        }
      }

      if (bestIdx !== -1) {
        used[bestIdx] = 1;
        const s = segments[bestIdx];
        chain.unshift(
          bestFlip ? { xMm: s.bx, yMm: s.by } : { xMm: s.ax, yMm: s.ay }
        );
        extendedHead = true;
      }
    }

    if (chain.length >= 3) {
      loops.push(chain);
    }
  }

  return loops;
}

/**
 * Derive directional axis (base -> tip) and curvature midpoint bow from spine or PCA.
 */
function resolveRegionAxis(sr: SheetRegion): {
  rootPt: PointMm;
  tipPt: PointMm;
  ux: number;
  uy: number;
  px: number;
  py: number;
  bowMm: number;
} {
  const b = polygonBounds(sr.polyMm);

  if (sr.spineMm.length >= 2) {
    const p0 = sr.spineMm[0];
    const pLast = sr.spineMm[sr.spineMm.length - 1];
    const dx = pLast.xMm - p0.xMm;
    const dy = pLast.yMm - p0.yMm;
    const len = Math.hypot(dx, dy);
    if (len >= 2) {
      const ux = dx / len;
      const uy = dy / len;
      const px = -uy;
      const py = ux;
      let bowMm = 0;
      if (sr.spineMm.length >= 3) {
        const mid = sr.spineMm[Math.floor(sr.spineMm.length / 2)];
        bowMm = (mid.xMm - p0.xMm) * px + (mid.yMm - p0.yMm) * py;
      }
      return { rootPt: p0, tipPt: pLast, ux, uy, px, py, bowMm };
    }
  }

  // Fallback: covariance PCA of polygon vertices or region flowAngleDeg
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const pt of sr.polyMm) {
    const dx = pt.xMm - b.cx;
    const dy = pt.yMm - b.cy;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  let angleRad = (sr.region.flowAngleDeg * Math.PI) / 180;
  if (Math.abs(sxx - syy) + Math.abs(sxy) > 1e-2) {
    angleRad = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  }
  const ux = Math.cos(angleRad);
  const uy = Math.sin(angleRad);
  const px = -uy;
  const py = ux;

  let uMin = Infinity;
  let uMax = -Infinity;
  for (const pt of sr.polyMm) {
    const u = (pt.xMm - b.cx) * ux + (pt.yMm - b.cy) * uy;
    if (u < uMin) uMin = u;
    if (u > uMax) uMax = u;
  }

  return {
    rootPt: { xMm: b.cx + ux * uMin, yMm: b.cy + uy * uMin },
    tipPt: { xMm: b.cx + ux * uMax, yMm: b.cy + uy * uMax },
    ux,
    uy,
    px,
    py,
    bowMm: 0,
  };
}

export interface SolveVariantInput {
  variantId: AiVariantId;
  analysis: AiAnalysisResult | null;
  imageData: ImageData;
  physicalWidthMm: number;
  physicalHeightMm: number;
  imageOffsetXMm: number;
  imageOffsetYMm: number;
  imageScale: number;
  inventory: InventoryProfile;
  scope: AiFillScope;
  overlapPercent: number;
  flowMode: AiFlowMode;
  colorSmoothness?: number; // 0..100
  existingOutsideSequins?: SequinItem[];
  regionPolygonMm?: PointMm[];
  preferredRegionSize?: 'auto' | SequinDiameter | '3-4';
}

export function solveAiAutoFillVariant(input: SolveVariantInput): AiVariantPreview {
  const {
    variantId,
    analysis,
    imageData,
    physicalWidthMm,
    physicalHeightMm,
    imageOffsetXMm,
    imageOffsetYMm,
    imageScale,
    inventory,
    scope,
    overlapPercent,
    flowMode,
    colorSmoothness = 75,
    existingOutsideSequins = [],
    regionPolygonMm,
    preferredRegionSize = 'auto',
  } = input;

  const titles: Record<AiVariantId, { title: string; subtitle: string }> = {
    detailed: {
      title: 'Детальный контур',
      subtitle: 'Контуры 2 мм + аккуратные ряды 3–4 мм',
    },
    balanced: {
      title: 'Художественный микс',
      subtitle: 'Тонкая окантовка + ровные ряды по форме',
    },
    'fast-sparkle': {
      title: 'Блеск и скорость',
      subtitle: 'Крупные ряды 4 и 3 мм для быстрого блеска',
    },
  };

  const stockPool = getAvailableStockEntries(inventory);
  if (stockPool.length === 0) {
    return {
      id: variantId,
      ...titles[variantId],
      sequins: [],
      totalCount: 0,
      weightGrams: 0,
      uniqueColorsCount: 0,
      byDiameter: { 2: 0, 3: 0, 4: 0 },
    };
  }

  const edgeField = buildEdgeField(imageData);
  const smoothTangentField = buildSmoothTangentField(edgeField);

  const rawRegions: SheetRegion[] = (analysis?.regions ?? []).map((reg, idx) => {
    const basePoly = reg.polygonNorm.map(([nx, ny]) => ({
      xMm: (nx / 1000) * physicalWidthMm,
      yMm: (ny / 1000) * physicalHeightMm,
    }));
    const isBg = reg.role === 'background';
    const refinedPoly = isBg
      ? basePoly
      : refineRegionToImagePixels({
          polyMm: basePoly,
          edgeField,
          imageData,
          physicalWidthMm,
          physicalHeightMm,
          imageOffsetXMm,
          imageOffsetYMm,
          imageScale,
        });
    return {
      region: reg,
      isBackground: isBg,
      layerOrder: idx,
      polyMm: refinedPoly,
      spineMm: (reg.spineNorm ?? []).map(([nx, ny]) => ({
        xMm: (nx / 1000) * physicalWidthMm,
        yMm: (ny / 1000) * physicalHeightMm,
      })),
    };
  });

  // Layer ordering: background -> secondary/leaf -> hero -> highlight/detail -> radial center
  const rolePriority: Record<AiSemanticRegion['role'], number> = {
    background: 0,
    secondary_fill: 1,
    hero_fill: 2,
    highlight_accent: 3,
    contour_detail: 4,
  };
  const sheetRegions = [...rawRegions].sort(
    (a, b) => rolePriority[a.region.role] - rolePriority[b.region.role]
  );

  const subjectRegions = sheetRegions.filter((r) => !r.isBackground);
  const effectiveScope: AiFillScope = regionPolygonMm ? 'full-canvas' : scope;

  const foregroundMask =
    effectiveScope === 'subject-only'
      ? buildForegroundMask({
          imageData,
          physicalWidthMm,
          physicalHeightMm,
          imageOffsetXMm,
          imageOffsetYMm,
          imageScale,
          subjectRegions,
        })
      : null;

  const quantizedPool = selectQuantizedPalette({
    stockPool,
    maxColors: inventory.maxColors,
    imageData,
    physicalWidthMm,
    physicalHeightMm,
    imageOffsetXMm,
    imageOffsetYMm,
    imageScale,
    subjectRegions,
    scope: effectiveScope,
    regionPolygonMm,
    foregroundMask,
  });

  const hash = new SpatialHash(existingOutsideSequins);
  const generated: SequinItem[] = [];
  const overlapRatio = Math.max(0, Math.min(0.58, overlapPercent / 100));
  const smoothness = Math.max(0, Math.min(1, colorSmoothness / 100));
  // Side-by-side lane overlap stays gentle so rows sit shoulder-to-shoulder cleanly,
  // while rowHashTolerance leaves headroom so floating-point math never drops every 2nd row.
  const crossRowOverlap = Math.min(0.28, overlapRatio * 0.48);
  const rowHashTolerance = Math.min(0.46, crossRowOverlap + 0.14);
  const minCanvasDim = Math.min(physicalWidthMm, physicalHeightMm);

  const minX = regionPolygonMm
    ? Math.max(0, Math.min(...regionPolygonMm.map((p) => p.xMm)))
    : 0;
  const maxX = regionPolygonMm
    ? Math.min(physicalWidthMm, Math.max(...regionPolygonMm.map((p) => p.xMm)))
    : physicalWidthMm;
  const minY = regionPolygonMm
    ? Math.max(0, Math.min(...regionPolygonMm.map((p) => p.yMm)))
    : 0;
  const maxY = regionPolygonMm
    ? Math.min(physicalHeightMm, Math.max(...regionPolygonMm.map((p) => p.yMm)))
    : physicalHeightMm;

  const MAX_NEW = 12000;
  let seqCounter = 0;

  const availableSizesSet = new Set<SequinDiameter>();
  for (const e of quantizedPool) {
    for (const s of e.sizes) availableSizesSet.add(s);
  }

  const pickClosestStockDiameter = (preferred: SequinDiameter): SequinDiameter => {
    if (availableSizesSet.has(preferred)) return preferred;
    const all = Array.from(availableSizesSet);
    if (all.length === 0) return preferred;
    return all.sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred))[0];
  };

  /**
   * Place a continuous directional row strip of sequins sequentially, applying row-level
   * color smoothing so ribbons stay visually cohesive like hand embroidery.
   */
  const placeOrderedStrip = (
    rawPts: Array<{ xMm: number; yMm: number; angle: number }>,
    targetDiameter: SequinDiameter,
    enforceStrictRowDiameter = true,
    overrideCrossOverlap?: number,
    regionDominantRgb?: { r: number; g: number; b: number } | null
  ) => {
    if (rawPts.length === 0 || generated.length >= MAX_NEW) return;

    const d = pickClosestStockDiameter(targetDiameter);
    const radius = d / 2;
    const crossOverlap = overrideCrossOverlap ?? crossRowOverlap;

    // 1. Filter valid points against boundaries & existing placed rows
    const valid: Array<{
      xMm: number;
      yMm: number;
      angle: number;
      r: number;
      g: number;
      b: number;
    }> = [];

    for (const pt of rawPts) {
      if (
        pt.xMm < 0.8 ||
        pt.xMm > physicalWidthMm - 0.8 ||
        pt.yMm < 0.8 ||
        pt.yMm > physicalHeightMm - 0.8
      ) {
        continue;
      }
      if (regionPolygonMm && !pointInPolygon(pt.xMm, pt.yMm, regionPolygonMm)) {
        continue;
      }
      if (!hash.canPlace(pt.xMm, pt.yMm, radius, crossOverlap)) {
        continue;
      }

      const sampled = sampleImageRgb(
        imageData,
        physicalWidthMm,
        physicalHeightMm,
        pt.xMm,
        pt.yMm,
        imageOffsetXMm,
        imageOffsetYMm,
        imageScale
      );
      if (!sampled || sampled.a < 28) continue;

      valid.push({
        xMm: pt.xMm,
        yMm: pt.yMm,
        angle: pt.angle,
        r: sampled.r,
        g: sampled.g,
        b: sampled.b,
      });
    }

    if (valid.length === 0) return;

    // 2. Smooth color along the row strip & optionally blend toward region median
    let stripAvgR = 0;
    let stripAvgG = 0;
    let stripAvgB = 0;
    for (const p of valid) {
      stripAvgR += p.r;
      stripAvgG += p.g;
      stripAvgB += p.b;
    }
    stripAvgR /= valid.length;
    stripAvgG /= valid.length;
    stripAvgB /= valid.length;

    const macroR = regionDominantRgb ? regionDominantRgb.r : stripAvgR;
    const macroG = regionDominantRgb ? regionDominantRgb.g : stripAvgG;
    const macroB = regionDominantRgb ? regionDominantRgb.b : stripAvgB;

    const poolForPick = enforceStrictRowDiameter
      ? quantizedPool.filter((e) => e.sizes.includes(d))
      : quantizedPool;
    const activePool = poolForPick.length > 0 ? poolForPick : quantizedPool;

    // 3. Insert sequentially so fish-scale Z-order flows cleanly along the strip
    const placedInStrip: Array<{ x: number; y: number; r: number }> = [];
    for (let i = 0; i < valid.length; i++) {
      if (generated.length >= MAX_NEW) break;
      const cur = valid[i];

      // Local sliding window average along the strip (±3 sequins)
      let locR = 0;
      let locG = 0;
      let locB = 0;
      let wSum = 0;
      const win = 3;
      for (let k = Math.max(0, i - win); k <= Math.min(valid.length - 1, i + win); k++) {
        const w = win + 1 - Math.abs(k - i);
        locR += valid[k].r * w;
        locG += valid[k].g * w;
        locB += valid[k].b * w;
        wSum += w;
      }
      locR /= wSum;
      locG /= wSum;
      locB /= wSum;

      // Blend raw pixel -> local row average -> gentle region tone (preserves natural petal gradients)
      const stripWeight = smoothness * 0.72;
      const macroWeight = Math.max(0, smoothness - 0.5) * 0.36;
      const rawWeight = Math.max(0, 1 - stripWeight - macroWeight);
      const totalW = rawWeight + stripWeight + macroWeight;

      const finalR = (cur.r * rawWeight + locR * stripWeight + macroR * macroWeight) / totalW;
      const finalG = (cur.g * rawWeight + locG * stripWeight + macroG * macroWeight) / totalW;
      const finalB = (cur.b * rawWeight + locB * stripWeight + macroB * macroWeight) / totalW;

      const picked = pickInventoryColorAndSize({
        r: finalR,
        g: finalG,
        b: finalB,
        preferredDiameter: d,
        quantizedPool: activePool,
      });

      const finalD = picked.diameterMm;
      const seriesKey = picked.entry.color.series as StockSeriesKey;

      generated.push({
        id: `ai-${variantId}-${Date.now()}-${seqCounter++}`,
        xMm: cur.xMm,
        yMm: cur.yMm,
        diameterMm: finalD,
        series: picked.entry.color.series,
        colorCode: picked.entry.color.code,
        colorHex: picked.entry.color.hex,
        colorName: picked.entry.color.name,
        opacity: getDefaultOpacityForSeries(seriesKey),
        rotation: cur.angle,
      });
      placedInStrip.push({ x: cur.xMm, y: cur.yMm, r: finalD / 2 });
    }

    // Commit entire strip into spatial hash only after placing the strip itself
    for (const p of placedInStrip) {
      hash.insert(p.x, p.y, p.r);
    }
  };

  /**
   * Single-point fallback placer used only in 'hex-scale' classic mosaic mode.
   */
  const tryPlaceHexPoint = (
    xMm: number,
    yMm: number,
    targetDiameter: SequinDiameter,
    explicitAngle?: number
  ) => {
    if (generated.length >= MAX_NEW) return;
    if (xMm < 0.8 || xMm > physicalWidthMm - 0.8 || yMm < 0.8 || yMm > physicalHeightMm - 0.8) {
      return;
    }
    if (regionPolygonMm) {
      if (!pointInPolygon(xMm, yMm, regionPolygonMm)) return;
      if (distToPolygonBoundary(xMm, yMm, regionPolygonMm) < targetDiameter * 0.18) return;
    }

    const sampled = sampleImageRgb(
      imageData,
      physicalWidthMm,
      physicalHeightMm,
      xMm,
      yMm,
      imageOffsetXMm,
      imageOffsetYMm,
      imageScale
    );
    if (!sampled || sampled.a < 28) return;

    const picked = pickInventoryColorAndSize({
      r: sampled.r,
      g: sampled.g,
      b: sampled.b,
      preferredDiameter: targetDiameter,
      quantizedPool,
    });

    const finalDiameter = picked.diameterMm;
    const radius = finalDiameter / 2;
    if (!hash.canPlace(xMm, yMm, radius, overlapRatio)) return;

    const edgeSample = sampleEdgeAtMm(
      edgeField,
      xMm,
      yMm,
      physicalWidthMm,
      physicalHeightMm,
      imageOffsetXMm,
      imageOffsetYMm,
      imageScale
    );

    const seriesKey = picked.entry.color.series as StockSeriesKey;
    hash.insert(xMm, yMm, radius);
    generated.push({
      id: `ai-${variantId}-${Date.now()}-${seqCounter++}`,
      xMm,
      yMm,
      diameterMm: finalDiameter,
      series: picked.entry.color.series,
      colorCode: picked.entry.color.code,
      colorHex: picked.entry.color.hex,
      colorName: picked.entry.color.name,
      opacity: getDefaultOpacityForSeries(seriesKey),
      rotation: explicitAngle ?? edgeSample.tangentAngle,
    });
  };

  const isInsideFillTarget = (
    xMm: number,
    yMm: number
  ): { allowed: boolean; isBg: boolean; region?: SheetRegion } => {
    const matchedSubject = subjectRegions.find((sr) => pointInPolygon(xMm, yMm, sr.polyMm));
    if (matchedSubject) {
      return { allowed: true, isBg: false, region: matchedSubject };
    }
    if (effectiveScope === 'subject-only') {
      const inFg = sampleForegroundMask(
        foregroundMask,
        xMm,
        yMm,
        physicalWidthMm,
        physicalHeightMm
      );
      return inFg ? { allowed: true, isBg: false } : { allowed: false, isBg: true };
    }
    if (effectiveScope === 'subject-sparse-bg' && subjectRegions.length > 0) {
      return { allowed: true, isBg: true };
    }
    const matchedAny = sheetRegions.find((sr) => pointInPolygon(xMm, yMm, sr.polyMm));
    return { allowed: true, isBg: matchedAny?.isBackground ?? false, region: matchedAny };
  };

  // Sample average dominant RGB for a region so ribbon colors remain harmonized
  const sampleRegionDominantRgb = (poly: PointMm[]) => {
    const b = polygonBounds(poly);
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let n = 0;
    for (let gy = 0; gy < 7; gy++) {
      const y = b.minY + ((gy + 0.5) / 7) * (b.maxY - b.minY);
      for (let gx = 0; gx < 7; gx++) {
        const x = b.minX + ((gx + 0.5) / 7) * (b.maxX - b.minX);
        if (!pointInPolygon(x, y, poly)) continue;
        const px = sampleImageRgb(
          imageData,
          physicalWidthMm,
          physicalHeightMm,
          x,
          y,
          imageOffsetXMm,
          imageOffsetYMm,
          imageScale
        );
        if (!px || px.a < 28) continue;
        sr += px.r;
        sg += px.g;
        sb += px.b;
        n++;
      }
    }
    return n > 0 ? { r: sr / n, g: sg / n, b: sb / n } : null;
  };

  const resolveRegionDiameter = (reg: AiSemanticRegion, regionAreaMm2 = 250): SequinDiameter => {
    if (preferredRegionSize === 2 || preferredRegionSize === 3 || preferredRegionSize === 4) {
      return pickClosestStockDiameter(preferredRegionSize);
    }
    if (preferredRegionSize === '3-4') {
      return pickClosestStockDiameter(reg.preferredDiameterMm >= 4 ? 4 : 3);
    }

    const compactCanvas = minCanvasDim <= 135;

    if (variantId === 'fast-sparkle') {
      if (reg.stitchStyle === 'radial_center' || reg.stitchStyle === 'single_chain') {
        return pickClosestStockDiameter(compactCanvas ? 2 : 3);
      }
      if (reg.role === 'background' || regionAreaMm2 >= 420) {
        return pickClosestStockDiameter(4);
      }
      return pickClosestStockDiameter(compactCanvas ? 3 : 4);
    }

    if (variantId === 'detailed') {
      if (
        reg.role === 'contour_detail' ||
        reg.stitchStyle === 'radial_center' ||
        reg.stitchStyle === 'single_chain'
      ) {
        return pickClosestStockDiameter(2);
      }
      if (compactCanvas) {
        return pickClosestStockDiameter(reg.role === 'background' ? 3 : 2);
      }
      return pickClosestStockDiameter(reg.preferredDiameterMm >= 4 ? 3 : reg.preferredDiameterMm);
    }

    // balanced: crisp 2mm details/centers, 3mm petals/leaves on compact canvases, 3-4mm on larger ones
    if (
      reg.role === 'contour_detail' ||
      reg.stitchStyle === 'radial_center' ||
      reg.stitchStyle === 'single_chain'
    ) {
      return pickClosestStockDiameter(2);
    }
    if (compactCanvas) {
      if (reg.role === 'background') {
        return pickClosestStockDiameter(3);
      }
      return pickClosestStockDiameter(regionAreaMm2 < 110 ? 2 : 3);
    }
    return pickClosestStockDiameter(reg.preferredDiameterMm);
  };

  // ============================================================================
  // HEX-SCALE MODE: Classic geometric staggered honeycomb layout (opt-in mode)
  // ============================================================================
  if (flowMode === 'hex-scale') {
    if (
      analysis &&
      analysis.contourPaths.length > 0 &&
      preferredRegionSize !== 4 &&
      preferredRegionSize !== '3-4'
    ) {
      for (const path of analysis.contourPaths) {
        const pts = path.pointsNorm.map(([nx, ny]) => ({
          xMm: (nx / 1000) * physicalWidthMm,
          yMm: (ny / 1000) * physicalHeightMm,
        }));
        const pathD = pickClosestStockDiameter(
          variantId === 'fast-sparkle' ? path.diameterMm : 2
        );
        const stepMm = Math.max(1.1, pathD * (1 - Math.max(0.18, overlapRatio * 0.72)));
        const resampled = resamplePolyline(pts, stepMm, false);
        const strip = resampled
          .map((p, idx) => {
            const next = resampled[Math.min(resampled.length - 1, idx + 1)];
            const prev = resampled[Math.max(0, idx - 1)];
            const angle = Math.atan2(next.yMm - prev.yMm, next.xMm - prev.xMm);
            return { ...p, angle };
          })
          .filter((p) => isInsideFillTarget(p.xMm, p.yMm).allowed);
        placeOrderedStrip(strip, pathD, true, overlapRatio * 0.55);
      }
    }

    const interiorPasses: SequinDiameter[] =
      preferredRegionSize === 2
        ? [2]
        : preferredRegionSize === 3
          ? [3]
          : preferredRegionSize === 4
            ? [4]
            : preferredRegionSize === '3-4'
              ? [4, 3]
              : variantId === 'fast-sparkle'
                ? [4, 3]
                : variantId === 'balanced'
                  ? [4, 3, 2]
                  : [3, 4, 2];

    for (const passD of interiorPasses) {
      const step = passD * (1 - overlapRatio * 0.84);
      const rowStep = step * 0.866;
      let row = 0;
      for (let y = minY + passD * 0.45; y <= maxY - passD * 0.45; y += rowStep) {
        const offsetX = row % 2 === 1 ? step * 0.5 : 0;
        for (let x = minX + passD * 0.45 + offsetX; x <= maxX - passD * 0.45; x += step) {
          if (generated.length >= MAX_NEW) break;
          const target = isInsideFillTarget(x, y);
          if (!target.allowed) continue;
          if (target.isBg && effectiveScope === 'subject-sparse-bg') {
            if (passD === 2 || (row + Math.round(x)) % 3 !== 0) continue;
          }
          tryPlaceHexPoint(x, y, passD, 0);
        }
        row++;
      }
    }
  } else {
    // ==========================================================================
    // DIRECTIONAL ROW EMBROIDERY ENGINE (Haute-Couture Contour & Fanning Strips)
    // ==========================================================================

    // A) Fill each foreground semantic element (petal, leaf, medallion, stem) using ordered rows
    const traceRegionOrderedRows = (sr: SheetRegion) => {
      // Background regions are handled by the guaranteed full-canvas directional background pass below
      if (sr.isBackground) return;

      const bounds = polygonBounds(sr.polyMm);
      if (bounds.area < 2.5) return;

      // Filter region polygon to local lasso bounding box if recalculating a subset
      if (
        regionPolygonMm &&
        (bounds.maxX < minX || bounds.minX > maxX || bounds.maxY < minY || bounds.minY > maxY)
      ) {
        return;
      }

      const d = resolveRegionDiameter(sr.region, bounds.area);
      const borderD: SequinDiameter =
        preferredRegionSize === 4 || preferredRegionSize === '3-4'
          ? pickClosestStockDiameter(3)
          : pickClosestStockDiameter(2);

      const alongStep = Math.max(0.95, d * (1 - overlapRatio));
      const rowPitch = Math.max(
        d * 0.68,
        d * (1 - crossRowOverlap)
      );

      const dominantRgb = sampleRegionDominantRgb(sr.polyMm);

      // Determine active stitch style for this region under user's selected flowMode
      let style: AiRegionStitchStyle = sr.region.stitchStyle ?? 'parallel_rows';
      if (flowMode === 'contour-rings') {
        style = 'contour_rings';
      } else if (flowMode === 'top-to-bottom') {
        style = 'parallel_rows';
      } else if (flowMode === 'center-out') {
        style = sr.region.stitchStyle === 'single_chain' ? 'single_chain' : 'contour_rings';
      }

      // 1. Thin stems / veins -> crisp single chain along spine
      if (style === 'single_chain' && sr.spineMm.length >= 2) {
        const resampled = resamplePolyline(sr.spineMm, alongStep, false);
        const strip = resampled.map((p, idx) => {
          const next = resampled[Math.min(resampled.length - 1, idx + 1)];
          const prev = resampled[Math.max(0, idx - 1)];
          return {
            xMm: p.xMm,
            yMm: p.yMm,
            angle: Math.atan2(next.yMm - prev.yMm, next.xMm - prev.xMm),
          };
        });
        placeOrderedStrip(strip, borderD, true, rowHashTolerance, dominantRgb);
        return;
      }

      // 2. Delicate rim outline on distinct petals/leaves (never blocks interior rows!)
      const shouldTraceBorder =
        bounds.area >= 35 &&
        variantId !== 'fast-sparkle' &&
        style !== 'contour_rings' &&
        style !== 'radial_center' &&
        flowMode !== 'top-to-bottom';

      if (shouldTraceBorder) {
        const borderInsetMm = Math.max(0.42, borderD * 0.38);
        const borderLoops = traceContourIsoline(sr.polyMm, borderInsetMm, 0.7);
        const borderStep = Math.max(
          1.0,
          borderD * (1 - Math.min(0.48, Math.max(0.22, overlapRatio * 0.85)))
        );
        for (const loop of borderLoops) {
          const closed =
            loop.length > 4 &&
            Math.hypot(
              loop[0].xMm - loop[loop.length - 1].xMm,
              loop[0].yMm - loop[loop.length - 1].yMm
            ) < 2.2;
          const resampled = resamplePolyline(loop, borderStep, closed);
          const strip = resampled.map((p, idx) => {
            const next = resampled[(idx + 1) % resampled.length];
            const prev = resampled[(idx - 1 + resampled.length) % resampled.length];
            return {
              xMm: p.xMm,
              yMm: p.yMm,
              angle: Math.atan2(next.yMm - prev.yMm, next.xMm - prev.xMm),
            };
          });
          if (strip.length >= 3) {
            placeOrderedStrip(strip, borderD, true, rowHashTolerance, dominantRgb);
          }
        }
      }

      // Gentle perimeter inset so interior rows sit right up against the delicate rim
      const interiorInset = Math.max(0.32, d * 0.18);

      // 3A. Concentric contour rings / radial flower center
      if (style === 'contour_rings' || style === 'radial_center') {
        const ringDiam = style === 'radial_center' ? pickClosestStockDiameter(2) : d;
        const ringStep = Math.max(0.95, ringDiam * (1 - overlapRatio));
        const ringPitch = Math.max(
          ringDiam * 0.68,
          ringDiam * (1 - crossRowOverlap)
        );
        const maxDist = Math.max(
          bounds.maxX - bounds.minX,
          bounds.maxY - bounds.minY
        ) * 0.6;

        const startDist = Math.max(0.45, ringDiam * 0.36);
        const ringDists: number[] = [];
        for (let dist = startDist; dist <= maxDist; dist += ringPitch) {
          ringDists.push(dist);
        }
        if (flowMode === 'center-out' || style === 'radial_center') {
          ringDists.reverse();
        }

        for (const dist of ringDists) {
          const loops = traceContourIsoline(sr.polyMm, dist, 0.65);
          if (loops.length === 0 && dist > startDist + ringPitch) continue;
          for (const loop of loops) {
            const closed =
              loop.length > 4 &&
              Math.hypot(
                loop[0].xMm - loop[loop.length - 1].xMm,
                loop[0].yMm - loop[loop.length - 1].yMm
              ) < 2.4;
            const resampled = resamplePolyline(loop, ringStep, closed);
            const strip = resampled.map((p, idx) => {
              const next = resampled[(idx + 1) % resampled.length];
              const prev = resampled[(idx - 1 + resampled.length) % resampled.length];
              return {
                xMm: p.xMm,
                yMm: p.yMm,
                angle: Math.atan2(next.yMm - prev.yMm, next.xMm - prev.xMm),
              };
            });
            placeOrderedStrip(strip, ringDiam, true, rowHashTolerance, dominantRgb);
          }
        }

        if (style === 'radial_center') {
          placeOrderedStrip(
            [{ xMm: bounds.cx, yMm: bounds.cy, angle: 0 }],
            ringDiam,
            true,
            rowHashTolerance,
            dominantRgb
          );
        }
        return;
      }

      // Resolve region growth axis (or vertical top-to-bottom override)
      const axisInfo =
        flowMode === 'top-to-bottom'
          ? {
              rootPt: { xMm: bounds.cx, yMm: bounds.minY },
              tipPt: { xMm: bounds.cx, yMm: bounds.maxY },
              ux: 0,
              uy: 1,
              px: -1,
              py: 0,
              bowMm: 0,
            }
          : resolveRegionAxis(sr);

      const { rootPt, ux, uy, px, py, bowMm } = axisInfo;

      // Project polygon onto (u, v) frame centered at rootPt
      let uMin = Infinity;
      let uMax = -Infinity;
      let vMin = Infinity;
      let vMax = -Infinity;
      for (const pt of sr.polyMm) {
        const dx = pt.xMm - rootPt.xMm;
        const dy = pt.yMm - rootPt.yMm;
        const u = dx * ux + dy * uy;
        const v = dx * px + dy * py;
        if (u < uMin) uMin = u;
        if (u > uMax) uMax = u;
        if (v < vMin) vMin = v;
        if (v > vMax) vMax = v;
      }
      const spanU = Math.max(1, uMax - uMin);

      // 3B. Fan rows radiating smoothly from base to wide edge (petals, fans, feathers)
      if (style === 'fan_rows' && spanU >= d * 1.6) {
        const focalBack = Math.max(3.5, spanU * 0.55);
        const pivotX = rootPt.xMm + ux * (uMin - focalBack);
        const pivotY = rootPt.yMm + uy * (uMin - focalBack);
        const centerAngle = Math.atan2(uy, ux);

        let thetaMin = Infinity;
        let thetaMax = -Infinity;
        let rMin = Infinity;
        let rMax = -Infinity;

        for (const pt of sr.polyMm) {
          const dx = pt.xMm - pivotX;
          const dy = pt.yMm - pivotY;
          const dist = Math.hypot(dx, dy);
          let relA = Math.atan2(dy, dx) - centerAngle;
          while (relA > Math.PI) relA -= Math.PI * 2;
          while (relA < -Math.PI) relA += Math.PI * 2;
          if (relA < thetaMin) thetaMin = relA;
          if (relA > thetaMax) thetaMax = relA;
          if (dist < rMin) rMin = dist;
          if (dist > rMax) rMax = dist;
        }

        const thetaSpan = Math.max(0.05, thetaMax - thetaMin);
        const rInner = Math.max(0.5, rMin + interiorInset);
        const rOuter = Math.max(rInner + 0.5, rMax - interiorInset * 0.5);

        const rMidBase = rInner + Math.min(spanU * 0.25, d * 2.0);
        const baseCount = Math.max(3, Math.round((thetaSpan * rMidBase) / rowPitch));
        const maxCountAtOuter = Math.max(baseCount, Math.ceil((thetaSpan * rOuter) / rowPitch));

        const rayAngles: number[] = [];
        const seenKey = new Set<string>();
        const pushRay = (t: number) => {
          const clamped = Math.max(0, Math.min(1, t));
          const key = clamped.toFixed(4);
          if (seenKey.has(key)) return;
          seenKey.add(key);
          rayAngles.push(centerAngle + thetaMin + clamped * thetaSpan);
        };

        let anchors: number[] = [];
        for (let i = 0; i <= baseCount; i++) {
          const t = baseCount === 0 ? 0.5 : i / baseCount;
          anchors.push(t);
          pushRay(t);
        }

        let currentCount = baseCount;
        for (let lvl = 0; lvl < 5 && currentCount < maxCountAtOuter * 1.5; lvl++) {
          const nextAnchors: number[] = [];
          for (let i = 0; i < anchors.length - 1; i++) {
            const a = anchors[i];
            const b = anchors[i + 1];
            const mid = (a + b) * 0.5;
            nextAnchors.push(a, mid);
            pushRay(mid);
            currentCount++;
          }
          nextAnchors.push(anchors[anchors.length - 1]);
          anchors = nextAnchors;
        }

        const clampedBow = Math.max(-spanU * 0.28, Math.min(spanU * 0.28, bowMm));

        for (const rayTheta of rayAngles) {
          if (generated.length >= MAX_NEW) break;
          const cosA = Math.cos(rayTheta);
          const sinA = Math.sin(rayTheta);
          const perpAx = -sinA;
          const perpAy = cosA;

          let currentSeg: Array<{ xMm: number; yMm: number; angle: number }> = [];
          const flushSeg = () => {
            if (currentSeg.length >= 1) {
              placeOrderedStrip(currentSeg, d, true, rowHashTolerance, dominantRgb);
            }
            currentSeg = [];
          };

          for (let r = rInner; r <= rOuter; r += alongStep) {
            const frac = (r - rInner) / Math.max(1, rOuter - rInner);
            const curveOff = Math.sin(frac * Math.PI) * clampedBow * 0.65;
            const xMm = pivotX + cosA * r + perpAx * curveOff;
            const yMm = pivotY + sinA * r + perpAy * curveOff;

            const inside =
              pointInPolygon(xMm, yMm, sr.polyMm) &&
              distToPolygonBoundary(xMm, yMm, sr.polyMm) >= interiorInset &&
              (!regionPolygonMm || pointInPolygon(xMm, yMm, regionPolygonMm));

            if (!inside) {
              flushSeg();
              continue;
            }
            if (!hash.canPlace(xMm, yMm, d / 2, rowHashTolerance)) {
              flushSeg();
              continue;
            }

            const dCurve =
              (Math.cos(frac * Math.PI) * Math.PI * (clampedBow * 0.65)) /
              Math.max(1, rOuter - rInner);
            const tanAngle = rayTheta + Math.atan(dCurve);
            const smoothT = sampleSmoothedTangentAtMm(
              smoothTangentField,
              xMm,
              yMm,
              physicalWidthMm,
              physicalHeightMm,
              imageOffsetXMm,
              imageOffsetYMm,
              imageScale
            );
            const guidedAngle =
              smoothT.strength > 0.14
                ? blendOrientedAngle(tanAngle, smoothT.tangentAngle, 0.26 * smoothT.strength)
                : tanAngle;
            currentSeg.push({ xMm, yMm, angle: guidedAngle });
          }
          flushSeg();
        }
        return;
      }

      // 3C. Parallel curved rows following region axis (leaves, ribbons, broad regions)
      const clampedBow =
        flowMode === 'top-to-bottom'
          ? 0
          : Math.max(-spanU * 0.3, Math.min(spanU * 0.3, bowMm));
      const baseAngle = Math.atan2(uy, ux);

      for (let v = vMin + d * 0.18; v <= vMax - d * 0.18; v += rowPitch) {
        if (generated.length >= MAX_NEW) break;

        let currentSeg: Array<{ xMm: number; yMm: number; angle: number }> = [];
        const flushSeg = () => {
          if (currentSeg.length >= 1) {
            placeOrderedStrip(currentSeg, d, true, rowHashTolerance, dominantRgb);
          }
          currentSeg = [];
        };

        for (let u = uMin + d * 0.18; u <= uMax - d * 0.18; u += alongStep) {
          const frac = (u - uMin) / spanU;
          const curveV = v + Math.sin(frac * Math.PI) * clampedBow * 0.7;
          const xMm = rootPt.xMm + ux * u + px * curveV;
          const yMm = rootPt.yMm + uy * u + py * curveV;

          const inside =
            pointInPolygon(xMm, yMm, sr.polyMm) &&
            distToPolygonBoundary(xMm, yMm, sr.polyMm) >= interiorInset &&
            (!regionPolygonMm || pointInPolygon(xMm, yMm, regionPolygonMm));

          if (!inside) {
            flushSeg();
            continue;
          }
          if (!hash.canPlace(xMm, yMm, d / 2, rowHashTolerance)) {
            flushSeg();
            continue;
          }

          const slope = (Math.cos(frac * Math.PI) * Math.PI * (clampedBow * 0.7)) / spanU;
          const curveAngle = baseAngle + Math.atan(slope);
          const smoothT =
            flowMode === 'top-to-bottom'
              ? { strength: 0, tangentAngle: 0 }
              : sampleSmoothedTangentAtMm(
                  smoothTangentField,
                  xMm,
                  yMm,
                  physicalWidthMm,
                  physicalHeightMm,
                  imageOffsetXMm,
                  imageOffsetYMm,
                  imageScale
                );
          const guidedAngle =
            flowMode !== 'top-to-bottom' && smoothT.strength > 0.14
              ? blendOrientedAngle(curveAngle, smoothT.tangentAngle, 0.28 * smoothT.strength)
              : curveAngle;
          currentSeg.push({ xMm, yMm, angle: guidedAngle });
        }
        flushSeg();
      }
    };

    // Pass 1: Delicate explicit contour paths from AI (only keep paths backed by real image edges)
    if (
      analysis &&
      analysis.contourPaths.length > 0 &&
      preferredRegionSize !== 4 &&
      preferredRegionSize !== '3-4' &&
      flowMode !== 'top-to-bottom'
    ) {
      for (const path of analysis.contourPaths) {
        const pts = path.pointsNorm.map(([nx, ny]) => ({
          xMm: (nx / 1000) * physicalWidthMm,
          yMm: (ny / 1000) * physicalHeightMm,
        }));
        if (pts.length < 2) continue;

        let edgeSupportSum = 0;
        for (const p of pts) {
          edgeSupportSum += sampleEdgeAtMm(
            edgeField,
            p.xMm,
            p.yMm,
            physicalWidthMm,
            physicalHeightMm,
            imageOffsetXMm,
            imageOffsetYMm,
            imageScale
          ).strength;
        }
        const meanEdge = edgeSupportSum / pts.length;
        if (meanEdge < 0.06 && variantId !== 'detailed') continue;

        const pathD = pickClosestStockDiameter(
          preferredRegionSize === 2 || preferredRegionSize === 3
            ? preferredRegionSize
            : variantId === 'fast-sparkle'
              ? path.diameterMm
              : 2
        );
        const stepMm = Math.max(1.05, pathD * (1 - Math.max(0.2, overlapRatio * 0.78)));
        const resampled = resamplePolyline(pts, stepMm, false);
        const strip = resampled
          .map((p, idx) => {
            const next = resampled[Math.min(resampled.length - 1, idx + 1)];
            const prev = resampled[Math.max(0, idx - 1)];
            return {
              xMm: p.xMm,
              yMm: p.yMm,
              angle: Math.atan2(next.yMm - prev.yMm, next.xMm - prev.xMm),
            };
          })
          .filter((p) => isInsideFillTarget(p.xMm, p.yMm).allowed);
        placeOrderedStrip(strip, pathD, true, rowHashTolerance);
      }
    }

    // Pass 2A: Directional row embroidery for every segmented subject element
    for (const sr of sheetRegions) {
      if (generated.length >= MAX_NEW) break;
      traceRegionOrderedRows(sr);
    }

    // Pass 2B: Full-canvas directional background sweep OR uncovered foreground petal/leaf sweep
    // Ensures 100% of canvas in full-canvas mode AND 100% of uncovered foreground in subject-only mode
    const isSubjectOnlyRecovery =
      effectiveScope === 'subject-only' && foregroundMask !== null;
    const shouldFillCanvasField =
      effectiveScope === 'full-canvas' ||
      effectiveScope === 'subject-sparse-bg' ||
      subjectRegions.length === 0 ||
      isSubjectOnlyRecovery;

    if (shouldFillCanvasField && generated.length < MAX_NEW) {
      const bgRegion = sheetRegions.find((r) => r.isBackground);
      const bgD = pickClosestStockDiameter(
        preferredRegionSize === 2 || preferredRegionSize === 3 || preferredRegionSize === 4
          ? preferredRegionSize
          : preferredRegionSize === '3-4'
            ? 3
            : isSubjectOnlyRecovery
              ? variantId === 'fast-sparkle'
                ? 3
                : minCanvasDim <= 135
                  ? 2
                  : 3
              : bgRegion
                ? resolveRegionDiameter(bgRegion.region, physicalWidthMm * physicalHeightMm * 0.6)
                : variantId === 'fast-sparkle'
                  ? 4
                  : minCanvasDim <= 135
                    ? 3
                    : 4
      );

      const isSparse = effectiveScope === 'subject-sparse-bg' && subjectRegions.length > 0;
      const bgAlong = isSparse
        ? bgD * 1.45
        : Math.max(1.0, bgD * (1 - overlapRatio));
      const bgPitch = isSparse
        ? bgD * 1.95
        : Math.max(bgD * 0.68, bgD * (1 - crossRowOverlap));

      if (flowMode === 'contour-rings' || flowMode === 'center-out') {
        const cx = (minX + maxX) * 0.5;
        const cy = (minY + maxY) * 0.5;
        const halfW = Math.max(2, (maxX - minX) * 0.5);
        const halfH = Math.max(2, (maxY - minY) * 0.5);
        const maxR = Math.hypot(halfW, halfH);
        const radii: number[] = [];
        for (let r = bgD * 0.6; r <= maxR; r += bgPitch) {
          radii.push(r);
        }
        if (flowMode === 'contour-rings') {
          radii.reverse();
        }
        for (const r of radii) {
          if (generated.length >= MAX_NEW) break;
          const circ = 2 * Math.PI * r;
          const nPts = Math.max(8, Math.round(circ / bgAlong));
          let seg: Array<{ xMm: number; yMm: number; angle: number }> = [];
          const flushRingSeg = () => {
            if (seg.length >= 1) {
              placeOrderedStrip(seg, bgD, true, isSparse ? 0 : rowHashTolerance, null);
            }
            seg = [];
          };
          for (let i = 0; i < nPts; i++) {
            const a = (i / nPts) * Math.PI * 2;
            const xMm = cx + Math.cos(a) * r;
            const yMm = cy + Math.sin(a) * r;
            if (xMm < minX + 0.8 || xMm > maxX - 0.8 || yMm < minY + 0.8 || yMm > maxY - 0.8) {
              flushRingSeg();
              continue;
            }
            if (
              isSubjectOnlyRecovery &&
              !sampleForegroundMask(foregroundMask, xMm, yMm, physicalWidthMm, physicalHeightMm)
            ) {
              flushRingSeg();
              continue;
            }
            if (isSparse && subjectRegions.some((sub) => pointInPolygon(xMm, yMm, sub.polyMm))) {
              flushRingSeg();
              continue;
            }
            seg.push({ xMm, yMm, angle: a + Math.PI / 2 });
          }
          flushRingSeg();
        }
      } else {
        // Estimate dominant edge flow on the active target area
        let cosSum = 0;
        let sinSum = 0;
        if (flowMode !== 'top-to-bottom') {
          for (let sy = minY + 4; sy < maxY - 4; sy += 5) {
            for (let sx = minX + 4; sx < maxX - 4; sx += 5) {
              if (
                isSubjectOnlyRecovery &&
                !sampleForegroundMask(foregroundMask, sx, sy, physicalWidthMm, physicalHeightMm)
              ) {
                continue;
              }
              const st = sampleSmoothedTangentAtMm(
                smoothTangentField,
                sx,
                sy,
                physicalWidthMm,
                physicalHeightMm,
                imageOffsetXMm,
                imageOffsetYMm,
                imageScale
              );
              if (st.strength > 0.14) {
                cosSum += Math.cos(st.tangentAngle * 2) * st.strength;
                sinSum += Math.sin(st.tangentAngle * 2) * st.strength;
              }
            }
          }
        }

        const domAngle =
          flowMode === 'top-to-bottom'
            ? Math.PI / 2
            : Math.hypot(cosSum, sinSum) > 0.1
              ? 0.5 * Math.atan2(sinSum, cosSum)
              : 0;
        const ux = Math.cos(domAngle);
        const uy = Math.sin(domAngle);
        const px = -uy;
        const py = ux;

        const corners = [
          { x: minX, y: minY },
          { x: maxX, y: minY },
          { x: maxX, y: maxY },
          { x: minX, y: maxY },
        ];
        let uMin = Infinity;
        let uMax = -Infinity;
        let vMin = Infinity;
        let vMax = -Infinity;
        const cx = (minX + maxX) * 0.5;
        const cy = (minY + maxY) * 0.5;
        for (const c of corners) {
          const u = (c.x - cx) * ux + (c.y - cy) * uy;
          const v = (c.x - cx) * px + (c.y - cy) * py;
          if (u < uMin) uMin = u;
          if (u > uMax) uMax = u;
          if (v < vMin) vMin = v;
          if (v > vMax) vMax = v;
        }

        for (let v = vMin + bgD * 0.4; v <= vMax - bgD * 0.4; v += bgPitch) {
          if (generated.length >= MAX_NEW) break;
          let seg: Array<{ xMm: number; yMm: number; angle: number }> = [];
          const flush = () => {
            if (seg.length >= 1) {
              placeOrderedStrip(seg, bgD, true, isSparse ? 0 : rowHashTolerance, null);
            }
            seg = [];
          };

          for (let u = uMin + bgD * 0.4; u <= uMax - bgD * 0.4; u += bgAlong) {
            const xMm = cx + ux * u + px * v;
            const yMm = cy + uy * u + py * v;
            if (
              xMm < minX + 0.8 ||
              xMm > maxX - 0.8 ||
              yMm < minY + 0.8 ||
              yMm > maxY - 0.8
            ) {
              flush();
              continue;
            }
            if (regionPolygonMm && !pointInPolygon(xMm, yMm, regionPolygonMm)) {
              flush();
              continue;
            }
            if (
              isSubjectOnlyRecovery &&
              !sampleForegroundMask(foregroundMask, xMm, yMm, physicalWidthMm, physicalHeightMm)
            ) {
              flush();
              continue;
            }
            if (isSparse && subjectRegions.some((sub) => pointInPolygon(xMm, yMm, sub.polyMm))) {
              flush();
              continue;
            }
            if (!hash.canPlace(xMm, yMm, bgD / 2, isSparse ? 0 : rowHashTolerance)) {
              flush();
              continue;
            }

            const smoothT =
              flowMode === 'top-to-bottom'
                ? { strength: 0, tangentAngle: 0 }
                : sampleSmoothedTangentAtMm(
                    smoothTangentField,
                    xMm,
                    yMm,
                    physicalWidthMm,
                    physicalHeightMm,
                    imageOffsetXMm,
                    imageOffsetYMm,
                    imageScale
                  );
            const flowWeight = isSubjectOnlyRecovery ? 0.38 : 0.24;
            const guidedAngle =
              flowMode !== 'top-to-bottom' && smoothT.strength > 0.12
                ? blendOrientedAngle(domAngle, smoothT.tangentAngle, flowWeight * smoothT.strength)
                : domAngle;
            seg.push({ xMm, yMm, angle: guidedAngle });
          }
          flush();
        }
      }
    }

    // Pass 3: Gap-free completion so genuine bare holes between petals or edges are filled
    // without cluttering the crisp seams of already-laid directional rows
    if (generated.length < MAX_NEW && effectiveScope !== 'subject-sparse-bg') {
      const gapOverlap = Math.min(0.22, Math.max(0.08, crossRowOverlap * 0.85));
      const fillD = pickClosestStockDiameter(
        preferredRegionSize === 2 || preferredRegionSize === 3 || preferredRegionSize === 4
          ? preferredRegionSize
          : preferredRegionSize === '3-4'
            ? 3
            : minCanvasDim <= 135
              ? 2
              : 3
      );
      const step = Math.max(1.0, fillD * (1 - gapOverlap * 0.85));

      for (let y = minY + fillD * 0.45; y <= maxY - fillD * 0.45; y += step) {
        if (generated.length >= MAX_NEW) break;
        let seg: Array<{ xMm: number; yMm: number; angle: number }> = [];
        const flush = () => {
          if (seg.length >= 1) {
            placeOrderedStrip(seg, fillD, true, gapOverlap, null);
          }
          seg = [];
        };

        for (let x = minX + fillD * 0.45; x <= maxX - fillD * 0.45; x += step) {
          if (regionPolygonMm && !pointInPolygon(x, y, regionPolygonMm)) {
            flush();
            continue;
          }
          if (effectiveScope === 'subject-only') {
            const insideFg =
              subjectRegions.some((sub) => pointInPolygon(x, y, sub.polyMm)) ||
              sampleForegroundMask(foregroundMask, x, y, physicalWidthMm, physicalHeightMm);
            if (!insideFg) {
              flush();
              continue;
            }
          }
          if (!hash.canPlace(x, y, fillD / 2, gapOverlap)) {
            flush();
            continue;
          }
          const smoothT = sampleSmoothedTangentAtMm(
            smoothTangentField,
            x,
            y,
            physicalWidthMm,
            physicalHeightMm,
            imageOffsetXMm,
            imageOffsetYMm,
            imageScale
          );
          const e =
            smoothT.strength > 0.08
              ? smoothT
              : sampleEdgeAtMm(
                  edgeField,
                  x,
                  y,
                  physicalWidthMm,
                  physicalHeightMm,
                  imageOffsetXMm,
                  imageOffsetYMm,
                  imageScale
                );
          seg.push({
            xMm: x,
            yMm: y,
            angle: flowMode === 'top-to-bottom' ? Math.PI / 2 : e.tangentAngle,
          });
        }
        flush();
      }
    }
  }

  // Final BOM stats
  const byDiameter: Record<SequinDiameter, number> = { 2: 0, 3: 0, 4: 0 };
  const uniqueKeys = new Set<string>();
  let totalWeight = 0;

  for (const s of generated) {
    byDiameter[s.diameterMm] += 1;
    totalWeight += GRAMS_PER_SEQUIN[s.diameterMm];
    uniqueKeys.add(`${s.series}|${s.colorHex}`);
  }

  return {
    id: variantId,
    ...titles[variantId],
    sequins: generated,
    totalCount: generated.length,
    weightGrams: Math.round(totalWeight * 10) / 10,
    uniqueColorsCount: uniqueKeys.size,
    byDiameter,
  };
}

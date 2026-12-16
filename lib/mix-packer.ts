import { findNearestPaletteColor, rgbToHex } from './sequin-palettes';
import { sampleImageRgb } from './sequin-renderer';
import {
  AutoColorMode,
  SequinDiameter,
  SequinItem,
  SequinSeries,
} from './sequin-types';

export interface PointMm {
  xMm: number;
  yMm: number;
}

function pointInPolygon(x: number, y: number, poly: PointMm[]): boolean {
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

  /**
   * Check whether a new sequin of radius r at (x, y) fits given allowed overlap ratio.
   */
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

export function resolveSequinColor(params: {
  xMm: number;
  yMm: number;
  physicalWidthMm: number;
  physicalHeightMm: number;
  imageData: ImageData | null;
  imageOffsetXMm?: number;
  imageOffsetYMm?: number;
  imageScale?: number;
  autoColorMode: AutoColorMode;
  activeSeries: SequinSeries;
  activeColorCode?: string;
  activeColorHex: string;
  activeColorName: string;
}): { series: SequinSeries; colorCode?: string; colorHex: string; colorName: string } {
  const {
    xMm,
    yMm,
    physicalWidthMm,
    physicalHeightMm,
    imageData,
    imageOffsetXMm = 0,
    imageOffsetYMm = 0,
    imageScale = 1,
    autoColorMode,
    activeSeries,
    activeColorCode,
    activeColorHex,
    activeColorName,
  } = params;

  if (autoColorMode === 'off' || !imageData) {
    return {
      series: activeSeries,
      colorCode: activeColorCode,
      colorHex: activeColorHex,
      colorName: activeColorName,
    };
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
  if (!sampled || sampled.a < 20) {
    return {
      series: activeSeries,
      colorCode: activeColorCode,
      colorHex: activeColorHex,
      colorName: activeColorName,
    };
  }

  if (autoColorMode === 'exact-pixel') {
    const hex = rgbToHex(sampled.r, sampled.g, sampled.b);
    return {
      series: activeSeries,
      colorCode: undefined,
      colorHex: hex,
      colorName: `Оттенок ${hex}`,
    };
  }

  if (autoColorMode === 'nearest-series' && activeSeries !== 'custom') {
    const match = findNearestPaletteColor(sampled.r, sampled.g, sampled.b, activeSeries);
    return {
      series: match.series,
      colorCode: match.code,
      colorHex: match.hex,
      colorName: match.name,
    };
  }

  const matchAll = findNearestPaletteColor(sampled.r, sampled.g, sampled.b);
  return {
    series: matchAll.series,
    colorCode: matchAll.code,
    colorHex: matchAll.hex,
    colorName: matchAll.name,
  };
}

/**
 * Hierarchically pack 4mm, 3mm, and 2mm sequins inside a closed polygon region
 * with overlap ("чешуя") so large sequins fill broad interiors and smaller ones
 * hug narrow regions and edges.
 */
export function packMixPolygon(params: {
  polygon: PointMm[];
  existingSequins: SequinItem[];
  allowedSizes: SequinDiameter[];
  overlapPercent: number;
  physicalWidthMm: number;
  physicalHeightMm: number;
  imageData: ImageData | null;
  imageOffsetXMm?: number;
  imageOffsetYMm?: number;
  imageScale?: number;
  autoColorMode: AutoColorMode;
  activeSeries: SequinSeries;
  activeColorCode?: string;
  activeColorHex: string;
  activeColorName: string;
  colorOpacity: number;
}): SequinItem[] {
  const {
    polygon,
    existingSequins,
    allowedSizes,
    overlapPercent,
    physicalWidthMm,
    physicalHeightMm,
    imageData,
    imageOffsetXMm = 0,
    imageOffsetYMm = 0,
    imageScale = 1,
    autoColorMode,
    activeSeries,
    activeColorCode,
    activeColorHex,
    activeColorName,
    colorOpacity,
  } = params;

  if (polygon.length < 3 || allowedSizes.length === 0) return [];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of polygon) {
    if (p.xMm < minX) minX = p.xMm;
    if (p.yMm < minY) minY = p.yMm;
    if (p.xMm > maxX) maxX = p.xMm;
    if (p.yMm > maxY) maxY = p.yMm;
  }

  minX = Math.max(0, minX);
  minY = Math.max(0, minY);
  maxX = Math.min(physicalWidthMm, maxX);
  maxY = Math.min(physicalHeightMm, maxY);

  const hash = new SpatialHash(existingSequins);
  const generated: SequinItem[] = [];
  const overlapRatio = Math.max(0, Math.min(0.6, overlapPercent / 100));

  // Sort largest to smallest: 4 -> 3 -> 2
  const sortedSizes = [...allowedSizes].sort((a, b) => b - a);
  const smallestAllowed = sortedSizes[sortedSizes.length - 1];

  // Safety cap to keep UI crisp
  const MAX_NEW = 6000;

  for (let passIdx = 0; passIdx < sortedSizes.length; passIdx++) {
    const d = sortedSizes[passIdx];
    const r = d / 2;
    const isSmallest = d === smallestAllowed;

    // Larger sequins stay further inside boundary so smaller sizes can hug edges
    const minEdgeDist = isSmallest ? r * 0.25 : r * 0.85;
    const step = d * (1 - overlapRatio * 0.85);
    const rowStep = step * 0.866; // hex stagger

    let row = 0;
    for (let y = minY + r * 0.4; y <= maxY - r * 0.4; y += rowStep) {
      const offsetX = row % 2 === 1 ? step * 0.5 : 0;
      for (let x = minX + r * 0.4 + offsetX; x <= maxX - r * 0.4; x += step) {
        if (generated.length >= MAX_NEW) break;

        // Slight natural hand-embroidered jitter (up to 6% of diameter)
        const jx = x + (Math.sin(x * 12.9898 + y * 78.233) * 0.5) * d * 0.06;
        const jy = y + (Math.cos(x * 39.346 + y * 11.135) * 0.5) * d * 0.06;

        if (jx < 0 || jx > physicalWidthMm || jy < 0 || jy > physicalHeightMm) continue;
        if (!pointInPolygon(jx, jy, polygon)) continue;
        if (distToPolygonBoundary(jx, jy, polygon) < minEdgeDist) continue;
        if (!hash.canPlace(jx, jy, r, overlapRatio)) continue;

        const resolved = resolveSequinColor({
          xMm: jx,
          yMm: jy,
          physicalWidthMm,
          physicalHeightMm,
          imageData,
          imageOffsetXMm,
          imageOffsetYMm,
          imageScale,
          autoColorMode,
          activeSeries,
          activeColorCode,
          activeColorHex,
          activeColorName,
        });

        const item: SequinItem = {
          id: `mix-${Date.now()}-${generated.length}-${Math.random().toString(36).slice(2, 6)}`,
          xMm: jx,
          yMm: jy,
          diameterMm: d,
          series: resolved.series,
          colorCode: resolved.colorCode,
          colorHex: resolved.colorHex,
          colorName: resolved.colorName,
          opacity: colorOpacity,
          rotation: ((jx + jy) % 1) * 0.5 - 0.25,
        };

        hash.insert(jx, jy, r);
        generated.push(item);
      }
      row++;
      if (generated.length >= MAX_NEW) break;
    }
  }

  return generated;
}

/**
 * Brush-mix: place a localized mix cluster (4 -> 3 -> 2 mm) within brushRadiusMm around (cxMm, cyMm).
 */
export function packMixBrushCluster(params: {
  cxMm: number;
  cyMm: number;
  brushRadiusMm: number;
  existingSequins: SequinItem[];
  allowedSizes: SequinDiameter[];
  overlapPercent: number;
  physicalWidthMm: number;
  physicalHeightMm: number;
  imageData: ImageData | null;
  imageOffsetXMm?: number;
  imageOffsetYMm?: number;
  imageScale?: number;
  autoColorMode: AutoColorMode;
  activeSeries: SequinSeries;
  activeColorCode?: string;
  activeColorHex: string;
  activeColorName: string;
  colorOpacity: number;
}): SequinItem[] {
  const { cxMm, cyMm, brushRadiusMm } = params;
  // Build circular polygon approximation
  const poly: PointMm[] = [];
  const sides = 18;
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    poly.push({
      xMm: cxMm + Math.cos(a) * brushRadiusMm,
      yMm: cyMm + Math.sin(a) * brushRadiusMm,
    });
  }
  return packMixPolygon({ ...params, polygon: poly });
}

export type SequinSeries = 'opaline' | 'satinati' | 'metallizzati' | 'custom';

export type SequinDiameter = 2 | 3 | 4;

export type ToolMode =
  | 'stamp'
  | 'line'
  | 'mix-brush'
  | 'mix-lasso'
  | 'select-move'
  | 'eraser'
  | 'eyedropper';

export type ZOrderMode = 'top' | 'bottom';

export type ViewMode = 'realistic' | 'schematic';

export type AutoColorMode = 'off' | 'nearest-series' | 'nearest-all' | 'exact-pixel';

export interface PaletteColor {
  id: string;
  series: SequinSeries;
  name: string;
  hex: string;
}

export interface SequinItem {
  id: string;
  xMm: number;
  yMm: number;
  diameterMm: SequinDiameter;
  series: SequinSeries;
  colorHex: string;
  colorName: string;
  opacity: number; // 0.1 - 1.0
  rotation: number; // radians
}

export interface CostSettings {
  reservePercent: 0 | 5 | 10 | 15;
  pricingMode: 'per-gram' | 'per-100';
  pricePerUnit: number;
  laborCost: number;
  currency: string;
}

export type CanvasInteractionMode = 'draw' | 'pan-canvas' | 'move-image';

export interface CanvasConfig {
  physicalWidthMm: number;
  physicalHeightMm: number;
  clothColor: string;
  imageOpacity: number; // 0 - 100
  imageOffsetXMm: number;
  imageOffsetYMm: number;
  imageScale: number; // 0.25 - 3.0
  lightAngleDeg: number; // 0 - 360
  showGrid: boolean;
  viewMode: ViewMode;
}

export interface BrushConfig {
  tool: ToolMode;
  diameterMm: SequinDiameter;
  mixSizes: SequinDiameter[];
  overlapPercent: number; // 0 - 60
  zOrder: ZOrderMode;
  series: SequinSeries;
  colorHex: string;
  colorName: string;
  colorOpacity: number; // 0.15 - 1.0
  autoColorMode: AutoColorMode;
  mixBrushRadiusMm: number;
}

export interface BomLineItem {
  key: string;
  series: SequinSeries;
  colorHex: string;
  colorName: string;
  diameterMm: SequinDiameter;
  count: number;
  countWithReserve: number;
  weightGrams: number;
  weightWithReserveGrams: number;
}

export interface BomSummary {
  totalCount: number;
  totalWithReserve: number;
  byDiameter: Record<SequinDiameter, { count: number; withReserve: number; grams: number }>;
  items: BomLineItem[];
  totalWeightGrams: number;
  totalWeightWithReserveGrams: number;
  materialsCost: number;
  totalEstimatedCost: number;
}

export interface SerializedProject {
  version: 1;
  savedAt: string;
  imageDataUrl: string | null;
  imageNaturalWidth: number;
  imageNaturalHeight: number;
  canvasConfig: CanvasConfig;
  costSettings: CostSettings;
  sequins: SequinItem[];
}

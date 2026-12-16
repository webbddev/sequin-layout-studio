export type SequinSeries = 'opaline' | 'satinati' | 'metallizzati' | 'custom';

export type SequinDiameter = 2 | 3 | 4;

export type ToolMode =
  | 'stamp'
  | 'line'
  | 'shape-arc'
  | 'mix-brush'
  | 'mix-lasso'
  | 'align-lasso'
  | 'ai-region'
  | 'select-move'
  | 'eraser'
  | 'eyedropper';

export type ZOrderMode = 'top' | 'bottom';

export type ViewMode = 'realistic' | 'schematic';

export type AutoColorMode = 'off' | 'nearest-series' | 'nearest-all' | 'exact-pixel';

export interface PaletteColor {
  id: string;
  code: string;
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
  colorCode?: string;
  colorHex: string;
  colorName: string;
  opacity: number; // 0.01 - 1.0
  rotation: number; // radians
}

export interface CostSettings {
  reservePercent: 0 | 5 | 10 | 15;
  pricingMode: 'per-gram' | 'per-100';
  pricePerUnit: number;
  laborCost: number;
  currency: string;
}

export type CanvasInteractionMode =
  | 'draw'
  | 'pan-canvas'
  | 'move-image'
  | 'calibrate-photo';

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
  colorCode?: string;
  colorHex: string;
  colorName: string;
  colorOpacity: number; // 0.01 - 1.0
  autoColorMode: AutoColorMode;
  mixBrushRadiusMm: number;
  lineSmoothing?: number; // 0 - 100
  alignSubMode?: 'align' | 'duplicate';
}

export interface BomLineItem {
  key: string;
  series: SequinSeries;
  colorCode?: string;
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

export type StockSeriesKey = Exclude<SequinSeries, 'custom'>;

export interface InventoryColorEntry {
  enabled: boolean;
  sizes: SequinDiameter[];
}

export interface InventoryProfile {
  enabledSeries: Record<StockSeriesKey, boolean>;
  colors: Record<string, InventoryColorEntry>;
  maxColors: number; // 0 = unlimited, or 3..18
}

export type AiFillScope = 'subject-only' | 'subject-sparse-bg' | 'full-canvas';

export type AiFlowMode =
  | 'contour-flow'
  | 'contour-rings'
  | 'top-to-bottom'
  | 'center-out'
  | 'hex-scale';

export type AiZoneRole =
  | 'contour_detail'
  | 'hero_fill'
  | 'secondary_fill'
  | 'highlight_accent'
  | 'background';

export type AiRegionStitchStyle =
  | 'fan_rows'
  | 'parallel_rows'
  | 'contour_rings'
  | 'single_chain'
  | 'radial_center';

export interface AiSemanticRegion {
  label: string;
  role: AiZoneRole;
  preferredDiameterMm: SequinDiameter;
  flowAngleDeg: number;
  polygonNorm: Array<[number, number]>; // [x, y] normalized 0..1000
  stitchStyle?: AiRegionStitchStyle;
  spineNorm?: Array<[number, number]>; // [x, y] base->tip centerline 0..1000
}

export interface AiContourPath {
  label: string;
  diameterMm: 2 | 3;
  pointsNorm: Array<[number, number]>; // [x, y] normalized 0..1000
}

export interface AiAnalysisResult {
  subjectSummary: string;
  regions: AiSemanticRegion[];
  contourPaths: AiContourPath[];
  modelUsed?: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';
  usedFallbackModel?: boolean;
}

export type AiVariantId = 'detailed' | 'balanced' | 'fast-sparkle';

export interface AiVariantPreview {
  id: AiVariantId;
  title: string;
  subtitle: string;
  sequins: SequinItem[];
  totalCount: number;
  weightGrams: number;
  uniqueColorsCount: number;
  byDiameter: Record<SequinDiameter, number>;
}


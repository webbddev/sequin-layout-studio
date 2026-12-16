'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Hand,
  Move,
  PenTool,
  RotateCcw,
  Trash2,
  ArrowUp,
  ArrowDown,
  X,
  Eraser,
  CircleDashed,
  Ruler,
  Wand2,
  Loader2,
  Eye,
  ChevronDown,
  Check,
  ArrowLeftRight,
  Copy,
  Plus,
  RotateCw,
  FlipHorizontal2,
  FlipVertical2,
  ArrowUpDown,
  Lock,
  Unlock,
} from 'lucide-react';
import CalibrationModal from './CalibrationModal';
import {
  AlignDraft,
  CurveBendPoint,
  DuplicateGroupDraft,
  ShapeDraft,
  ShapeKind,
  computeAlignedSequinUpdates,
  computeDuplicateGroupSequins,
  createDuplicateDraftFromSequins,
  estimateOverlapFromAlignDraft,
  findClosestPointOnDraftPath,
  fitBestGeometryForSequins,
  getCurveBends,
  insertCurveBendAtPathT,
  isPointInOrNearPolygon,
  midpointMm,
  offsetShapeDraftParallel,
  rescaleAlignDraftOverlap,
  sampleEvenPointsOnCircle,
  sampleEvenPointsOnLineOrArc,
  snapPoint45Deg,
  solveArcFromThreePoints,
  solveCurveFromPoints,
  toggleCurveBendLock,
} from '@/lib/geometry-align';
import {
  packMixBrushCluster,
  packMixPolygon,
  PointMm,
  resolveSequinColor,
} from '@/lib/mix-packer';
import { drawSequin, renderComposition, sampleImageRgb } from '@/lib/sequin-renderer';
import {
  formatSequinColorLabel,
  getSwatchBackground,
  resolveSequinColorCode,
  rgbToHex,
  SEQUIN_PALETTES,
  SERIES_INFO,
} from '@/lib/sequin-palettes';
import {
  AiFlowMode,
  BrushConfig,
  CanvasConfig,
  CanvasInteractionMode,
  SequinDiameter,
  SequinItem,
  SequinSeries,
} from '@/lib/sequin-types';

interface SequinCanvasProps {
  config: CanvasConfig;
  brush: BrushConfig;
  sequins: SequinItem[];
  selectedSequinId: string | null;
  refImage: HTMLImageElement | HTMLCanvasElement | null;
  imageData: ImageData | null;
  interactionMode: CanvasInteractionMode;
  onChangeInteractionMode: (mode: CanvasInteractionMode) => void;
  onActivateDrawMode: () => void;
  onToggleEraser: () => void;
  onChangeConfig: (patch: Partial<CanvasConfig>) => void;
  onSelectSequin: (id: string | null) => void;
  onMoveSequin: (id: string, xMm: number, yMm: number) => void;
  onUpdateSelectedSequin: (id: string, patch: Partial<SequinItem>) => void;
  onUpdateSequinsBatch?: (
    updates: Array<{ id: string; xMm: number; yMm: number; rotation?: number }>
  ) => void;
  onScaleProject?: (factor: number, includeSequins: boolean) => void;
  scaleIncludeSequins?: boolean;
  onChangeScaleIncludeSequins?: (include: boolean) => void;
  hasSequins?: boolean;
  onDeleteSelectedSequin: (id: string) => void;
  onReorderSelectedSequin: (id: string, to: 'front' | 'back') => void;
  onAddSequins: (items: SequinItem[], zOrder: 'top' | 'bottom', commitLabel?: string) => void;
  onEraseAt: (xMm: number, yMm: number, radiusMm: number, commitOnEnd?: boolean) => void;
  onEndStroke: () => void;
  onPickEyedropper: (picked: {
    colorCode?: string;
    colorHex: string;
    colorName: string;
    series?: BrushConfig['series'];
  }) => void;
  onRecalculateAiRegion?: (
    polygonMm: PointMm[],
    options: {
      overlapPercent: number;
      preferredSize: 'auto' | SequinDiameter | '3-4';
      flowMode: AiFlowMode;
    }
  ) => Promise<boolean>;
  isRecalculatingRegion?: boolean;
  regionError?: string | null;
  externalModalOpen?: boolean;
}

const CSS_PX_PER_MM = 96 / 25.4; // Default CSS millimeter scale (~3.7795 CSS px per mm)
const CALIBRATION_STORAGE_KEY = 'paillette_screen_px_per_mm_v1';
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 12;
const RULER_LEFT_W = 30;
const RULER_BOTTOM_H = 24;

function getOverlapArrowDelta(e: React.KeyboardEvent<HTMLInputElement>): number | null {
  if (e.altKey || e.metaKey || e.ctrlKey) return null;
  if (e.key === 'ArrowRight') return 1;
  if (e.key === 'ArrowLeft') return -1;
  if (e.key === 'ArrowUp') return 5;
  if (e.key === 'ArrowDown') return -5;
  return null;
}

function getRulerSteps(pxPerMm: number): {
  minorMm: number;
  mediumMm: number;
  majorMm: number;
} {
  if (pxPerMm >= 16) return { minorMm: 0.5, mediumMm: 1, majorMm: 5 };
  if (pxPerMm >= 8) return { minorMm: 1, mediumMm: 5, majorMm: 5 };
  if (pxPerMm >= 3.2) return { minorMm: 1, mediumMm: 5, majorMm: 10 };
  if (pxPerMm >= 1.6) return { minorMm: 5, mediumMm: 10, majorMm: 20 };
  return { minorMm: 10, mediumMm: 25, majorMm: 50 };
}

function drawMillimeterRulers(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  panX: number,
  panY: number,
  pxPerMm: number,
  physicalWidthMm: number,
  physicalHeightMm: number,
  cursorMm: PointMm | null
) {
  const sheetLeft = panX;
  const sheetTop = panY;
  const sheetRight = panX + physicalWidthMm * pxPerMm;
  const sheetBottom = panY + physicalHeightMm * pxPerMm;

  const yRulerX = Math.max(0, Math.min(vw - RULER_LEFT_W, sheetLeft - RULER_LEFT_W));
  const xRulerY = Math.min(vh - RULER_BOTTOM_H, Math.max(0, sheetBottom));

  const ySpanTop = Math.max(0, sheetTop);
  const ySpanBottom = Math.min(xRulerY, sheetBottom);
  const xSpanLeft = Math.max(yRulerX + RULER_LEFT_W, sheetLeft);
  const xSpanRight = Math.min(vw, sheetRight);

  const { minorMm, mediumMm, majorMm } = getRulerSteps(pxPerMm);

  const showYRuler = ySpanBottom > ySpanTop + 4;
  const showXRuler = xSpanRight > xSpanLeft + 4;

  // Vertical Y-axis ruler (left edge of canvas)
  if (showYRuler) {
    const h = ySpanBottom - ySpanTop;
    ctx.save();
    ctx.fillStyle = 'rgba(24, 27, 34, 0.94)';
    ctx.fillRect(yRulerX, ySpanTop, RULER_LEFT_W, h);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(
      Math.round(yRulerX) + 0.5,
      Math.round(ySpanTop) + 0.5,
      RULER_LEFT_W - 1,
      Math.max(1, h - 1)
    );

    ctx.beginPath();
    ctx.rect(yRulerX, ySpanTop, RULER_LEFT_W, h);
    ctx.clip();

    const minMm = Math.max(0, (ySpanTop - panY) / pxPerMm);
    const maxMm = Math.min(physicalHeightMm, (ySpanBottom - panY) / pxPerMm);
    const startIdx = Math.max(0, Math.floor(minMm / minorMm));
    const endIdx = Math.min(
      Math.floor(physicalHeightMm / minorMm + 1e-6),
      Math.ceil(maxMm / minorMm)
    );

    ctx.font = '500 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'right';

    for (let idx = startIdx; idx <= endIdx; idx++) {
      const mm = idx * minorMm;
      const py = panY + mm * pxPerMm;
      const tickY = Math.round(py) + 0.5;
      const isMajor = Math.abs(mm / majorMm - Math.round(mm / majorMm)) < 1e-6;
      const isMedium =
        !isMajor && Math.abs(mm / mediumMm - Math.round(mm / mediumMm)) < 1e-6;

      const tickLen = isMajor ? 9 : isMedium ? 6 : 3.5;
      ctx.strokeStyle = isMajor
        ? 'rgba(230, 233, 239, 0.8)'
        : isMedium
        ? 'rgba(203, 210, 222, 0.5)'
        : 'rgba(203, 210, 222, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(yRulerX + RULER_LEFT_W - tickLen, tickY);
      ctx.lineTo(yRulerX + RULER_LEFT_W, tickY);
      ctx.stroke();

      if (isMajor) {
        const label = String(Math.round(mm * 10) / 10);
        ctx.fillStyle = '#CBD2DE';
        if (mm === 0) {
          ctx.textBaseline = 'top';
          ctx.fillText(label, yRulerX + RULER_LEFT_W - 11, py + 2);
        } else if (py <= ySpanBottom - 7 && py >= ySpanTop + 6) {
          ctx.textBaseline = 'middle';
          ctx.fillText(label, yRulerX + RULER_LEFT_W - 11, py);
        }
      }
    }

    if (cursorMm && cursorMm.yMm >= 0 && cursorMm.yMm <= physicalHeightMm) {
      const cy = Math.round(panY + cursorMm.yMm * pxPerMm) + 0.5;
      ctx.strokeStyle = '#E2B86B';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(yRulerX + RULER_LEFT_W - 11, cy);
      ctx.lineTo(yRulerX + RULER_LEFT_W, cy);
      ctx.stroke();
    }

    ctx.restore();
  }

  // Horizontal X-axis ruler (bottom line of canvas)
  if (showXRuler) {
    const w = xSpanRight - xSpanLeft;
    ctx.save();
    ctx.fillStyle = 'rgba(24, 27, 34, 0.94)';
    ctx.fillRect(xSpanLeft, xRulerY, w, RULER_BOTTOM_H);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(
      Math.round(xSpanLeft) + 0.5,
      Math.round(xRulerY) + 0.5,
      Math.max(1, w - 1),
      RULER_BOTTOM_H - 1
    );

    ctx.beginPath();
    ctx.rect(xSpanLeft, xRulerY, w, RULER_BOTTOM_H);
    ctx.clip();

    const minMm = Math.max(0, (xSpanLeft - panX) / pxPerMm);
    const maxMm = Math.min(physicalWidthMm, (xSpanRight - panX) / pxPerMm);
    const startIdx = Math.max(0, Math.floor(minMm / minorMm));
    const endIdx = Math.min(
      Math.floor(physicalWidthMm / minorMm + 1e-6),
      Math.ceil(maxMm / minorMm)
    );

    ctx.font = '500 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'top';

    for (let idx = startIdx; idx <= endIdx; idx++) {
      const mm = idx * minorMm;
      const px = panX + mm * pxPerMm;
      const tickX = Math.round(px) + 0.5;
      const isMajor = Math.abs(mm / majorMm - Math.round(mm / majorMm)) < 1e-6;
      const isMedium =
        !isMajor && Math.abs(mm / mediumMm - Math.round(mm / mediumMm)) < 1e-6;

      const tickLen = isMajor ? 8 : isMedium ? 5.5 : 3.5;
      ctx.strokeStyle = isMajor
        ? 'rgba(230, 233, 239, 0.8)'
        : isMedium
        ? 'rgba(203, 210, 222, 0.5)'
        : 'rgba(203, 210, 222, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tickX, xRulerY);
      ctx.lineTo(tickX, xRulerY + tickLen);
      ctx.stroke();

      if (isMajor) {
        const label = String(Math.round(mm * 10) / 10);
        ctx.fillStyle = '#CBD2DE';
        if (mm === 0) {
          ctx.textAlign = 'left';
          ctx.fillText(label, px + 3, xRulerY + 10);
        } else if (px >= xSpanRight - 10) {
          ctx.textAlign = 'right';
          ctx.fillText(label, px - 2, xRulerY + 10);
        } else if (px >= xSpanLeft + 10) {
          ctx.textAlign = 'center';
          ctx.fillText(label, px, xRulerY + 10);
        }
      }
    }

    if (cursorMm && cursorMm.xMm >= 0 && cursorMm.xMm <= physicalWidthMm) {
      const cx = Math.round(panX + cursorMm.xMm * pxPerMm) + 0.5;
      ctx.strokeStyle = '#E2B86B';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, xRulerY);
      ctx.lineTo(cx, xRulerY + 10);
      ctx.stroke();
    }

    ctx.restore();
  }

  // Corner unit badge ("мм") where left & bottom rulers meet
  if (showYRuler && showXRuler) {
    ctx.save();
    ctx.fillStyle = 'rgba(24, 27, 34, 0.96)';
    ctx.fillRect(yRulerX, xRulerY, RULER_LEFT_W, RULER_BOTTOM_H);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(
      Math.round(yRulerX) + 0.5,
      Math.round(xRulerY) + 0.5,
      RULER_LEFT_W - 1,
      RULER_BOTTOM_H - 1
    );
    ctx.fillStyle = '#E2B86B';
    ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('мм', yRulerX + RULER_LEFT_W / 2, xRulerY + RULER_BOTTOM_H / 2);
    ctx.restore();
  }
}

export default function SequinCanvas({
  config,
  brush,
  sequins,
  selectedSequinId,
  refImage,
  imageData,
  interactionMode,
  onChangeInteractionMode,
  onActivateDrawMode,
  onToggleEraser,
  onChangeConfig,
  onSelectSequin,
  onMoveSequin,
  onUpdateSelectedSequin,
  onUpdateSequinsBatch,
  onScaleProject,
  scaleIncludeSequins = false,
  onChangeScaleIncludeSequins,
  hasSequins = false,
  onDeleteSelectedSequin,
  onReorderSelectedSequin,
  onAddSequins,
  onEraseAt,
  onEndStroke,
  onPickEyedropper,
  onRecalculateAiRegion,
  isRecalculatingRegion = false,
  regionError = null,
  externalModalOpen = false,
}: SequinCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement>(null);

  const [view, setView] = useState({ zoom: 1, panX: 0, panY: 0 });
  const { zoom, panX, panY } = view;
  const [zoomEditing, setZoomEditing] = useState(false);
  const [zoomInputVal, setZoomInputVal] = useState('100');
  const zoomInputRef = useRef<HTMLInputElement>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [metaPressed, setMetaPressed] = useState(false);
  const [altPressed, setAltPressed] = useState(false);

  // Active interaction state kept in refs for zero-latency pointer handling
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    lastDist: number;
    lastMidX: number;
    lastMidY: number;
  } | null>(null);
  const isPanningRef = useRef(false);
  const lastPanPosRef = useRef({ x: 0, y: 0 });
  const [isDraggingMove, setIsDraggingMove] = useState(false);

  const draggingSequinRef = useRef<{
    id: string;
    grabOffsetXMm: number;
    grabOffsetYMm: number;
    didMove: boolean;
  } | null>(null);

  const isMovingImageRef = useRef(false);
  const didMoveImageRef = useRef(false);
  const didScaleImageRef = useRef(false);
  const moveImageStartRef = useRef({
    clientX: 0,
    clientY: 0,
    offsetXMm: 0,
    offsetYMm: 0,
  });

  const isDrawingRef = useRef(false);
  const lastPlacedMmRef = useRef<{ xMm: number; yMm: number } | null>(null);
  const smoothedCursorMmRef = useRef<PointMm | null>(null);
  const shiftAnchorMmRef = useRef<PointMm | null>(null);
  const shiftGuideRef = useRef<{ from: PointMm; to: PointMm } | null>(null);
  const strokeTempSequinsRef = useRef<SequinItem[]>([]);
  const lassoPointsRef = useRef<PointMm[]>([]);
  const didEraseRef = useRef(false);
  const copiedSequinRef = useRef<{
    template: SequinItem;
    lastXMm: number;
    lastYMm: number;
  } | null>(null);
  const [shiftPressed, setShiftPressed] = useState(false);
  const shiftPressedRef = useRef(false);
  const [hoverMm, setHoverMm] = useState<PointMm | null>(null);
  const cursorMmRef = useRef<PointMm | null>(null);
  const [previewEnabled, setPreviewEnabled] = useState(false);
  const [originalHold, setOriginalHold] = useState(false);
  const [originalPinned, setOriginalPinned] = useState(false);
  const isShowingOriginal = Boolean(refImage) && (originalHold || originalPinned);
  const [pendingAiRegion, setPendingAiRegion] = useState<PointMm[] | null>(null);
  const [regionOverlap, setRegionOverlap] = useState(35);
  const [regionSizePref, setRegionSizePref] = useState<'auto' | SequinDiameter | '3-4'>('auto');
  const [regionFlow, setRegionFlow] = useState<AiFlowMode>('contour-flow');

  const [pendingShapeDraft, setPendingShapeDraft] = useState<ShapeDraft | null>(null);
  const [pendingAlignDraft, setPendingAlignDraft] = useState<AlignDraft | null>(null);
  const [pendingDuplicateDraft, setPendingDuplicateDraft] =
    useState<DuplicateGroupDraft | null>(null);
  const [canvasNotice, setCanvasNotice] = useState<string | null>(null);
  const [photoSamplePts, setPhotoSamplePts] = useState<{
    p1: PointMm;
    p2: PointMm;
  } | null>(null);
  const [photoTargetDiameterMm, setPhotoTargetDiameterMm] = useState<SequinDiameter>(4);
  const photoSampleDragRef = useRef<{
    handle: 'p1' | 'p2' | 'create';
    pointerType: string;
  } | null>(null);
  const shapeCreatingRef = useRef<{
    a: PointMm;
    startClientX: number;
    startClientY: number;
    movedFar: boolean;
    awaitingSecondClick: boolean;
  } | null>(null);
  const draggingHandleRef = useRef<{
    mode: 'shape' | 'align';
    handle: 'a' | 'm' | 'b';
    bendIndex?: number;
    pointerType: string;
    promoteToCurve?: boolean;
  } | null>(null);
  const draggingDuplicateRef = useRef<{
    startCursorMm: PointMm;
    startOffsetXMm: number;
    startOffsetYMm: number;
    pointerType: string;
  } | null>(null);
  const hoveredHandleRef = useRef<{ handle: 'a' | 'm' | 'b'; bendIndex?: number } | null>(null);
  const hoveredCurvePointRef = useRef<(PointMm & { isAdd?: boolean }) | null>(null);
  const isHoveringDraftControlRef = useRef(false);
  const [isHoveringDraftControl, setIsHoveringDraftControl] = useState(false);
  const [selectedBendIndex, setSelectedBendIndex] = useState<number>(0);

  const activeShapeDraft =
    interactionMode === 'draw' && brush.tool === 'shape-arc' ? pendingShapeDraft : null;
  const activeAlignDraft =
    interactionMode === 'draw' && brush.tool === 'align-lasso' ? pendingAlignDraft : null;
  const activeDuplicateDraft =
    interactionMode === 'draw' && brush.tool === 'align-lasso'
      ? pendingDuplicateDraft
      : null;

  const isEraserActive =
    interactionMode === 'draw' &&
    brush.tool === 'eraser' &&
    !spacePressed &&
    !metaPressed &&
    !altPressed;
  const eraserRadiusMm = Math.max(1.25, brush.diameterMm * 0.45);

  const isPlacementPreviewActive =
    previewEnabled &&
    interactionMode === 'draw' &&
    (brush.tool === 'line' || brush.tool === 'stamp' || brush.tool === 'mix-brush') &&
    !spacePressed &&
    !metaPressed &&
    !altPressed;

  // Loupe overlay UI state
  const [loupePos, setLoupePos] = useState<{
    visible: boolean;
    screenX: number;
    screenY: number;
    xMm: number;
    yMm: number;
  }>({ visible: false, screenX: 0, screenY: 0, xMm: 0, yMm: 0 });

  const [calibratedPxPerMm, setCalibratedPxPerMm] = useState<number>(CSS_PX_PER_MM);
  const [calibrationOpen, setCalibrationOpen] = useState(false);
  const [sequinColorPicker, setSequinColorPicker] = useState<{
    sequinId: string;
    series: Exclude<SequinSeries, 'custom'>;
  } | null>(null);
  const [hoveredReplaceColorName, setHoveredReplaceColorName] = useState<string | null>(null);

  // Restore saved physical screen calibration from localStorage
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const raw = window.localStorage.getItem(CALIBRATION_STORAGE_KEY);
        if (!raw) return;
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed >= 2.5 && parsed <= 8.5) {
          setCalibratedPxPerMm(parsed);
        }
      } catch {
        // ignore storage errors
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Base pixels-per-mm at zoom = 1 (100% = calibrated 1:1 physical millimeter scale)
  const getBasePxPerMm = useCallback(() => calibratedPxPerMm, [calibratedPxPerMm]);

  const clampPanToViewport = useCallback(
    (nextPanX: number, nextPanY: number, targetZoom: number, vw: number, vh: number) => {
      const pxPerMm = calibratedPxPerMm * targetZoom;
      const sheetW = config.physicalWidthMm * pxPerMm;
      const sheetH = config.physicalHeightMm * pxPerMm;
      const minVisX = Math.min(80, sheetW * 0.5);
      const minVisY = Math.min(80, sheetH * 0.5);
      return {
        panX: Math.max(minVisX - sheetW, Math.min(vw - minVisX, nextPanX)),
        panY: Math.max(minVisY - sheetH, Math.min(vh - minVisY, nextPanY)),
      };
    },
    [calibratedPxPerMm, config.physicalHeightMm, config.physicalWidthMm]
  );

  const resetToRealScale = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const sheetW = config.physicalWidthMm * calibratedPxPerMm;
    const sheetH = config.physicalHeightMm * calibratedPxPerMm;
    setView({
      zoom: 1,
      panX: Math.round((rect.width - sheetW + RULER_LEFT_W) / 2),
      panY: Math.round((rect.height - sheetH - RULER_BOTTOM_H) / 2),
    });
  }, [calibratedPxPerMm, config.physicalHeightMm, config.physicalWidthMm]);

  const fitToViewport = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const availW = Math.max(160, rect.width - RULER_LEFT_W - 48);
    const availH = Math.max(160, rect.height - RULER_BOTTOM_H - 88);
    const fitZoom = Math.max(
      MIN_ZOOM,
      Math.min(
        MAX_ZOOM,
        Math.min(
          availW / (config.physicalWidthMm * calibratedPxPerMm),
          availH / (config.physicalHeightMm * calibratedPxPerMm)
        )
      )
    );
    const sheetW = config.physicalWidthMm * calibratedPxPerMm * fitZoom;
    const sheetH = config.physicalHeightMm * calibratedPxPerMm * fitZoom;
    setView({
      zoom: fitZoom,
      panX: Math.round((rect.width - sheetW + RULER_LEFT_W) / 2),
      panY: Math.round((rect.height - sheetH - RULER_BOTTOM_H + 24) / 2),
    });
  }, [calibratedPxPerMm, config.physicalHeightMm, config.physicalWidthMm]);

  const handleApplyCalibration = useCallback((nextPxPerMm: number) => {
    setCalibratedPxPerMm(nextPxPerMm);
    try {
      window.localStorage.setItem(CALIBRATION_STORAGE_KEY, String(nextPxPerMm));
    } catch {
      // ignore storage errors
    }
  }, []);

  // Open at true 1:1 millimeter scale when the sheet fits the viewport; otherwise fit cleanly
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const sheetW1to1 = config.physicalWidthMm * calibratedPxPerMm;
    const sheetH1to1 = config.physicalHeightMm * calibratedPxPerMm;
    if (
      sheetW1to1 <= rect.width - RULER_LEFT_W - 48 &&
      sheetH1to1 <= rect.height - RULER_BOTTOM_H - 88
    ) {
      resetToRealScale();
    } else {
      fitToViewport();
    }
  }, [
    calibratedPxPerMm,
    config.physicalHeightMm,
    config.physicalWidthMm,
    fitToViewport,
    resetToRealScale,
  ]);

  const applyZoomFactor = useCallback(
    (nextZoomRaw: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      const clampedZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoomRaw));

      setView((prev) => {
        const ratio = clampedZoom / prev.zoom;
        const prevSheetW = config.physicalWidthMm * calibratedPxPerMm * prev.zoom;
        const prevSheetH = config.physicalHeightMm * calibratedPxPerMm * prev.zoom;
        // Anchor on viewport center if over sheet, otherwise on nearest point of sheet
        const anchorX = Math.max(prev.panX, Math.min(prev.panX + prevSheetW, cx));
        const anchorY = Math.max(prev.panY, Math.min(prev.panY + prevSheetH, cy));
        const rawPanX = cx - (anchorX - prev.panX) * ratio;
        const rawPanY = cy - (anchorY - prev.panY) * ratio;
        const clamped = clampPanToViewport(
          rawPanX,
          rawPanY,
          clampedZoom,
          rect.width,
          rect.height
        );
        return { zoom: clampedZoom, ...clamped };
      });
    },
    [calibratedPxPerMm, clampPanToViewport, config.physicalHeightMm, config.physicalWidthMm]
  );

  const stepZoomByPercent = useCallback(
    (deltaPercent: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      setView((prev) => {
        const currentPct = Math.round(prev.zoom * 100);
        const clampedZoom = Math.max(
          MIN_ZOOM,
          Math.min(MAX_ZOOM, (currentPct + deltaPercent) / 100)
        );
        const ratio = clampedZoom / prev.zoom;
        const rawPanX = cx - (cx - prev.panX) * ratio;
        const rawPanY = cy - (cy - prev.panY) * ratio;
        const clamped = clampPanToViewport(
          rawPanX,
          rawPanY,
          clampedZoom,
          rect.width,
          rect.height
        );
        return { zoom: clampedZoom, ...clamped };
      });
    },
    [clampPanToViewport]
  );

  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showCanvasNotice = useCallback((msg: string) => {
    setCanvasNotice(msg);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setCanvasNotice(null), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const sequinsById = React.useMemo(() => {
    const map = new Map<string, SequinItem>();
    for (const s of sequins) map.set(s.id, s);
    return map;
  }, [sequins]);

  const shapeDraftPreview = React.useMemo(() => {
    if (!activeShapeDraft) return null;
    if (activeShapeDraft.kind === 'circle') {
      const res = sampleEvenPointsOnCircle(
        activeShapeDraft.a,
        activeShapeDraft.b,
        brush.diameterMm,
        activeShapeDraft.overlapPercent
      );
      return {
        kind: 'circle' as const,
        points: res.points,
        stepMm: res.stepMm,
        lengthMm: res.lengthMm,
        radiusMm: res.radiusMm,
        arc: null,
      };
    }
    const res = sampleEvenPointsOnLineOrArc(
      activeShapeDraft.kind,
      activeShapeDraft.a,
      activeShapeDraft.m,
      activeShapeDraft.b,
      brush.diameterMm,
      activeShapeDraft.overlapPercent,
      activeShapeDraft.bends,
      selectedBendIndex
    );
    return {
      kind: activeShapeDraft.kind,
      points: res.points,
      stepMm: res.stepMm,
      lengthMm: res.lengthMm,
      radiusMm: res.radiusMm,
      arc: res.arc,
    };
  }, [activeShapeDraft, brush.diameterMm, selectedBendIndex]);

  const nextParallelShapePreview = React.useMemo(() => {
    if (!activeShapeDraft) return null;
    const nextDraft = offsetShapeDraftParallel(activeShapeDraft, brush.diameterMm);
    if (nextDraft.kind === 'circle') {
      return {
        draft: nextDraft,
        points: sampleEvenPointsOnCircle(
          nextDraft.a,
          nextDraft.b,
          brush.diameterMm,
          nextDraft.overlapPercent
        ).points,
      };
    }
    return {
      draft: nextDraft,
      points: sampleEvenPointsOnLineOrArc(
        nextDraft.kind,
        nextDraft.a,
        nextDraft.m,
        nextDraft.b,
        brush.diameterMm,
        nextDraft.overlapPercent,
        nextDraft.bends
      ).points,
    };
  }, [activeShapeDraft, brush.diameterMm]);

  const alignDraftPreview = React.useMemo(() => {
    if (!activeAlignDraft) return null;
    return computeAlignedSequinUpdates(sequinsById, activeAlignDraft, selectedBendIndex);
  }, [activeAlignDraft, selectedBendIndex, sequinsById]);

  const duplicateDraftPreview = React.useMemo(() => {
    if (!activeDuplicateDraft) return null;
    const computed = computeDuplicateGroupSequins(activeDuplicateDraft);
    const items: SequinItem[] = computed.items.map((entry, idx) => {
      if (activeDuplicateDraft.resamplePhotoColors && imageData) {
        const mode = brush.autoColorMode === 'off' ? 'nearest-all' : brush.autoColorMode;
        const resolved = resolveSequinColor({
          xMm: entry.xMm,
          yMm: entry.yMm,
          physicalWidthMm: config.physicalWidthMm,
          physicalHeightMm: config.physicalHeightMm,
          imageData,
          imageOffsetXMm: config.imageOffsetXMm,
          imageOffsetYMm: config.imageOffsetYMm,
          imageScale: config.imageScale,
          autoColorMode: mode,
          activeSeries: entry.template.series,
          activeColorCode: entry.template.colorCode,
          activeColorHex: entry.template.colorHex,
          activeColorName: entry.template.colorName,
        });
        return {
          ...entry.template,
          id: `dup-preview-${idx}`,
          xMm: entry.xMm,
          yMm: entry.yMm,
          rotation: entry.rotation,
          series: resolved.series,
          colorCode: resolved.colorCode,
          colorHex: resolved.colorHex,
          colorName: resolved.colorName,
        };
      }
      return {
        ...entry.template,
        id: `dup-preview-${idx}`,
        xMm: entry.xMm,
        yMm: entry.yMm,
        rotation: entry.rotation,
      };
    });
    return { items, bbox: computed.bbox };
  }, [
    activeDuplicateDraft,
    brush.autoColorMode,
    config.imageOffsetXMm,
    config.imageOffsetYMm,
    config.imageScale,
    config.physicalHeightMm,
    config.physicalWidthMm,
    imageData,
  ]);

  const buildCurrentShapeSequins = useCallback((): SequinItem[] => {
    if (!activeShapeDraft || !shapeDraftPreview) return [];
    const validPoints = shapeDraftPreview.points.filter(
      (p) =>
        p.xMm >= 0 &&
        p.xMm <= config.physicalWidthMm &&
        p.yMm >= 0 &&
        p.yMm <= config.physicalHeightMm
    );
    if (validPoints.length === 0) return [];

    const ordered = activeShapeDraft.reverseOrder
      ? [...validPoints].reverse()
      : validPoints;

    return ordered.map((pt, idx) => {
      const resolved = resolveSequinColor({
        xMm: pt.xMm,
        yMm: pt.yMm,
        physicalWidthMm: config.physicalWidthMm,
        physicalHeightMm: config.physicalHeightMm,
        imageData,
        imageOffsetXMm: config.imageOffsetXMm,
        imageOffsetYMm: config.imageOffsetYMm,
        imageScale: config.imageScale,
        autoColorMode: brush.autoColorMode,
        activeSeries: brush.series,
        activeColorCode: brush.colorCode,
        activeColorHex: brush.colorHex,
        activeColorName: brush.colorName,
      });
      return {
        id: `seq-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        xMm: Math.round(pt.xMm * 100) / 100,
        yMm: Math.round(pt.yMm * 100) / 100,
        diameterMm: brush.diameterMm,
        series: resolved.series,
        colorCode: resolved.colorCode,
        colorHex: resolved.colorHex,
        colorName: resolved.colorName,
        opacity: brush.colorOpacity,
        rotation: pt.rotation,
      };
    });
  }, [
    activeShapeDraft,
    brush.autoColorMode,
    brush.colorCode,
    brush.colorHex,
    brush.colorName,
    brush.colorOpacity,
    brush.diameterMm,
    brush.series,
    config.imageOffsetXMm,
    config.imageOffsetYMm,
    config.imageScale,
    config.physicalHeightMm,
    config.physicalWidthMm,
    imageData,
    shapeDraftPreview,
  ]);

  const commitShapeDraft = useCallback(() => {
    if (!activeShapeDraft || !shapeDraftPreview) return;
    const items = buildCurrentShapeSequins();
    if (items.length > 0) {
      onAddSequins(items, brush.zOrder);
      onEndStroke();
    }
    setPendingShapeDraft(null);
  }, [
    activeShapeDraft,
    brush.zOrder,
    buildCurrentShapeSequins,
    onAddSequins,
    onEndStroke,
    shapeDraftPreview,
  ]);

  const stepShapeDraftParallel = useCallback(() => {
    if (!activeShapeDraft || !shapeDraftPreview) return;
    const items = buildCurrentShapeSequins();
    if (items.length > 0) {
      onAddSequins(items, brush.zOrder);
      onEndStroke();
    }
    const nextDraft = offsetShapeDraftParallel(activeShapeDraft, brush.diameterMm);
    setPendingShapeDraft(nextDraft);
  }, [
    activeShapeDraft,
    brush.diameterMm,
    brush.zOrder,
    buildCurrentShapeSequins,
    onAddSequins,
    onEndStroke,
    shapeDraftPreview,
  ]);

  const commitAlignDraft = useCallback(() => {
    if (!activeAlignDraft || !alignDraftPreview || !onUpdateSequinsBatch) return;
    const clamped = alignDraftPreview.updates.map((u) => ({
      ...u,
      xMm: Math.round(Math.max(0, Math.min(config.physicalWidthMm, u.xMm)) * 100) / 100,
      yMm: Math.round(Math.max(0, Math.min(config.physicalHeightMm, u.yMm)) * 100) / 100,
    }));
    onUpdateSequinsBatch(clamped);
    setPendingAlignDraft(null);
  }, [
    activeAlignDraft,
    alignDraftPreview,
    config.physicalHeightMm,
    config.physicalWidthMm,
    onUpdateSequinsBatch,
  ]);

  const openDuplicateFromAlignDraft = useCallback(() => {
    if (!activeAlignDraft || !alignDraftPreview) return;
    const sourceItems: SequinItem[] = activeAlignDraft.hasManualEdit
      ? alignDraftPreview.updates
          .map((u) => {
            const orig = sequinsById.get(u.id);
            if (!orig) return null;
            return {
              ...orig,
              xMm: u.xMm,
              yMm: u.yMm,
              rotation: u.rotation,
            };
          })
          .filter((s): s is SequinItem => Boolean(s))
      : activeAlignDraft.sequinIds
          .map((id) => sequinsById.get(id))
          .filter((s): s is SequinItem => Boolean(s));

    const draft = createDuplicateDraftFromSequins(
      sourceItems,
      config.physicalWidthMm,
      config.physicalHeightMm
    );
    if (draft) {
      setPendingAlignDraft(null);
      setPendingDuplicateDraft(draft);
    }
  }, [
    activeAlignDraft,
    alignDraftPreview,
    config.physicalHeightMm,
    config.physicalWidthMm,
    sequinsById,
  ]);

  const commitDuplicateDraft = useCallback(
    (keepStepping: boolean) => {
      if (!activeDuplicateDraft || !duplicateDraftPreview) return;
      const stamped: SequinItem[] = duplicateDraftPreview.items
        .filter(
          (s) =>
            s.xMm >= 0 &&
            s.xMm <= config.physicalWidthMm &&
            s.yMm >= 0 &&
            s.yMm <= config.physicalHeightMm
        )
        .map((s, idx) => ({
          ...s,
          id: `seq-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
          xMm: Math.round(s.xMm * 100) / 100,
          yMm: Math.round(s.yMm * 100) / 100,
        }));

      if (stamped.length > 0) {
        onAddSequins(stamped, brush.zOrder);
        onEndStroke();
      } else if (!keepStepping) {
        setPendingDuplicateDraft(null);
        return;
      }

      if (!keepStepping) {
        setPendingDuplicateDraft(null);
        return;
      }

      setPendingDuplicateDraft((prev) => {
        if (!prev) return null;
        let stepX = prev.offsetXMm - prev.anchorOffsetXMm;
        let stepY = prev.offsetYMm - prev.anchorOffsetYMm;
        if (Math.hypot(stepX, stepY) < 0.2) {
          stepX = prev.defaultStepXMm;
          stepY = prev.defaultStepYMm;
        }
        return {
          ...prev,
          anchorOffsetXMm: prev.offsetXMm,
          anchorOffsetYMm: prev.offsetYMm,
          offsetXMm: Math.round((prev.offsetXMm + stepX) * 100) / 100,
          offsetYMm: Math.round((prev.offsetYMm + stepY) * 100) / 100,
        };
      });
    },
    [
      activeDuplicateDraft,
      brush.zOrder,
      config.physicalHeightMm,
      config.physicalWidthMm,
      duplicateDraftPreview,
      onAddSequins,
      onEndStroke,
    ]
  );

  const switchShapeDraftKind = useCallback((nextKind: ShapeKind) => {
    setSelectedBendIndex(0);
    setPendingShapeDraft((prev) => {
      if (!prev || prev.kind === nextKind) return prev;
      if (nextKind === 'circle') {
        if (prev.kind === 'arc' || prev.kind === 'curve') {
          const solved = solveArcFromThreePoints(prev.a, prev.m, prev.b);
          if (!solved.isLine && solved.radiusMm <= Math.hypot(prev.b.xMm - prev.a.xMm, prev.b.yMm - prev.a.yMm) * 1.4) {
            const center = { xMm: solved.cx, yMm: solved.cy };
            const rim = { xMm: solved.cx + solved.radiusMm, yMm: solved.cy };
            return { ...prev, kind: 'circle', a: center, m: midpointMm(center, rim), b: rim, bends: undefined };
          }
        }
        const center = midpointMm(prev.a, prev.b);
        const radius = Math.max(2.5, Math.hypot(prev.b.xMm - prev.a.xMm, prev.b.yMm - prev.a.yMm) / 2);
        const rim = { xMm: center.xMm + radius, yMm: center.yMm };
        return { ...prev, kind: 'circle', a: center, m: midpointMm(center, rim), b: rim, bends: undefined };
      }

      let nextA = prev.a;
      let nextB = prev.b;
      let nextM = prev.m;
      if (prev.kind === 'circle') {
        const radius = Math.max(2.5, Math.hypot(prev.b.xMm - prev.a.xMm, prev.b.yMm - prev.a.yMm));
        nextA = { xMm: prev.a.xMm - radius, yMm: prev.a.yMm };
        nextB = { xMm: prev.a.xMm + radius, yMm: prev.a.yMm };
        nextM =
          nextKind === 'arc' || nextKind === 'curve'
            ? { xMm: prev.a.xMm, yMm: prev.a.yMm - radius }
            : midpointMm(nextA, nextB);
        return {
          ...prev,
          kind: nextKind,
          a: nextA,
          m: nextM,
          b: nextB,
          bends: nextKind === 'curve' ? [{ xMm: nextM.xMm, yMm: nextM.yMm }] : undefined,
        };
      }

      if (nextKind === 'line') {
        return {
          ...prev,
          kind: 'line',
          m: midpointMm(nextA, nextB),
          bends: undefined,
          hasManualBend: false,
        };
      }

      if (nextKind === 'arc') {
        const primaryM =
          prev.bends && prev.bends.length > 0
            ? { xMm: prev.bends[0].xMm, yMm: prev.bends[0].yMm }
            : nextM;
        nextM = primaryM;
      }

      // Switching to arc or curve: nudge M slightly if currently collinear so handle visibly bends
      const dx = nextB.xMm - nextA.xMm;
      const dy = nextB.yMm - nextA.yMm;
      const len = Math.hypot(dx, dy) || 1;
      const sagitta = Math.abs((nextM.xMm - nextA.xMm) * dy - (nextM.yMm - nextA.yMm) * dx) / len;
      if (sagitta < 0.35) {
        const offset = Math.max(2.5, len * 0.16);
        nextM = { xMm: nextM.xMm - (dy / len) * offset, yMm: nextM.yMm + (dx / len) * offset };
      }
      return {
        ...prev,
        kind: nextKind,
        m: nextM,
        bends:
          nextKind === 'curve'
            ? prev.bends && prev.bends.length > 0
              ? prev.bends
              : [{ xMm: nextM.xMm, yMm: nextM.yMm }]
            : undefined,
      };
    });
  }, []);

  const switchAlignDraftKind = useCallback(
    (nextKind: ShapeKind) => {
      setSelectedBendIndex(0);
      setPendingAlignDraft((prev) => {
        if (!prev || prev.kind === nextKind) return prev;
        const items = prev.sequinIds
          .map((id) => sequinsById.get(id))
          .filter((s): s is SequinItem => Boolean(s));
        if (items.length < 2) return prev;
        if (items.length < 3 && nextKind !== 'line') return prev;
        const fitted = fitBestGeometryForSequins(items, nextKind);
        return fitted ? { ...fitted, hasManualEdit: true } : prev;
      });
    },
    [sequinsById]
  );

  const toggleActiveBendLock = useCallback(
    (targetIdx?: number) => {
      const idx = targetIdx ?? selectedBendIndex;
      if (activeShapeDraft && (activeShapeDraft.kind === 'arc' || activeShapeDraft.kind === 'curve')) {
        const res = toggleCurveBendLock(activeShapeDraft, idx);
        setPendingShapeDraft((prev) =>
          prev
            ? {
                ...prev,
                kind: res.kind,
                bends: res.bends,
                m: res.bends[0] ? { xMm: res.bends[0].xMm, yMm: res.bends[0].yMm } : prev.m,
                hasManualBend: true,
              }
            : prev
        );
        return;
      }
      if (
        activeAlignDraft &&
        activeAlignDraft.sequinIds.length >= 3 &&
        (activeAlignDraft.kind === 'arc' || activeAlignDraft.kind === 'curve')
      ) {
        const res = toggleCurveBendLock(activeAlignDraft, idx);
        setPendingAlignDraft((prev) =>
          prev
            ? {
                ...prev,
                kind: res.kind,
                bends: res.bends,
                m: res.bends[0] ? { xMm: res.bends[0].xMm, yMm: res.bends[0].yMm } : prev.m,
                hasManualEdit: true,
              }
            : prev
        );
      }
    },
    [activeAlignDraft, activeShapeDraft, selectedBendIndex]
  );

  const removeActiveBendPoint = useCallback(
    (targetIdx?: number) => {
      const removeFromDraft = <
        T extends { kind: ShapeKind; m: PointMm; bends?: CurveBendPoint[] }
      >(
        prev: T | null
      ): T | null => {
        if (!prev || prev.kind !== 'curve') return prev;
        const current = getCurveBends(prev);
        if (current.length <= 1) return prev;
        const idx = Math.max(0, Math.min(current.length - 1, targetIdx ?? selectedBendIndex));
        const nextBends = current.filter((_, i) => i !== idx);
        setSelectedBendIndex(Math.max(0, Math.min(idx, nextBends.length - 1)));
        return {
          ...prev,
          bends: nextBends,
          m: { xMm: nextBends[0].xMm, yMm: nextBends[0].yMm },
        };
      };

      if (activeShapeDraft) {
        setPendingShapeDraft((prev) => removeFromDraft(prev));
      } else if (activeAlignDraft) {
        setPendingAlignDraft((prev) => {
          const next = removeFromDraft(prev);
          return next ? { ...next, hasManualEdit: true } : null;
        });
      }
    },
    [activeAlignDraft, activeShapeDraft, selectedBendIndex]
  );

  const photoCalibrationPreview = React.useMemo(() => {
    if (interactionMode !== 'calibrate-photo' || !photoSamplePts) return null;
    const dx = photoSamplePts.p2.xMm - photoSamplePts.p1.xMm;
    const dy = photoSamplePts.p2.yMm - photoSamplePts.p1.yMm;
    const measuredMm = Math.hypot(dx, dy);
    if (measuredMm < 0.25) return null;
    const rawFactor = photoTargetDiameterMm / measuredMm;
    const curW = Math.max(1, config.physicalWidthMm);
    const curH = Math.max(1, config.physicalHeightMm);
    const minFactor = Math.max(20 / curW, 20 / curH);
    const maxFactor = Math.min(800 / curW, 800 / curH);
    const safeFactor = Math.max(minFactor, Math.min(maxFactor, rawFactor));
    const clamped = Math.abs(safeFactor - rawFactor) > 0.01;
    return {
      measuredMm,
      rawFactor,
      safeFactor,
      clamped,
      nextW: Math.round(curW * safeFactor * 10) / 10,
      nextH: Math.round(curH * safeFactor * 10) / 10,
    };
  }, [
    config.physicalHeightMm,
    config.physicalWidthMm,
    interactionMode,
    photoSamplePts,
    photoTargetDiameterMm,
  ]);

  const commitPhotoCalibration = useCallback(() => {
    if (!photoCalibrationPreview || !onScaleProject) return;
    onScaleProject(photoCalibrationPreview.safeFactor, Boolean(scaleIncludeSequins));
    setPhotoSamplePts(null);
    onChangeInteractionMode('draw');
    showCanvasNotice(
      `Масштаб обновлён: ${Math.round(photoCalibrationPreview.nextW)} × ${Math.round(
        photoCalibrationPreview.nextH
      )} мм`
    );
  }, [
    onChangeInteractionMode,
    onScaleProject,
    photoCalibrationPreview,
    scaleIncludeSequins,
    showCanvasNotice,
  ]);

  // Spacebar/Command pan, Option (Alt) zoom mode + sequin pick, 'A' reticle toggle, 'O' hold-to-peek original, 'F' move-photo toggle, and selected sequin nudge/delete
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (calibrationOpen || externalModalOpen) return;
      const activeEl = document.activeElement;
      const isTextEntry =
        activeEl instanceof HTMLTextAreaElement ||
        activeEl instanceof HTMLSelectElement ||
        (activeEl instanceof HTMLInputElement &&
          activeEl.type !== 'range' &&
          activeEl.type !== 'checkbox');
      if (isTextEntry) return;

      if (e.key === 'Alt' || e.altKey) {
        setAltPressed(true);
      }

      if ((e.altKey || e.key === 'Alt') && e.key === 'ArrowUp') {
        e.preventDefault();
        stepZoomByPercent(5);
        return;
      }
      if ((e.altKey || e.key === 'Alt') && e.key === 'ArrowDown') {
        e.preventDefault();
        stepZoomByPercent(-5);
        return;
      }

      if (e.key === 'Meta') {
        setMetaPressed(true);
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        (e.code === 'KeyO' || e.key.toLowerCase() === 'o')
      ) {
        e.preventDefault();
        setOriginalHold(true);
        return;
      }

      if (
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.repeat &&
        (e.code === 'KeyA' || e.key.toLowerCase() === 'a')
      ) {
        e.preventDefault();
        setPreviewEnabled((prev) => !prev);
        return;
      }

      if (
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.repeat &&
        (e.code === 'KeyS' || e.key.toLowerCase() === 's')
      ) {
        e.preventDefault();
        onActivateDrawMode();
        return;
      }

      if (
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.repeat &&
        (e.code === 'KeyH' || e.key.toLowerCase() === 'h')
      ) {
        e.preventDefault();
        onChangeInteractionMode(
          interactionMode === 'pan-canvas' ? 'draw' : 'pan-canvas'
        );
        return;
      }

      if (
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.repeat &&
        (e.code === 'KeyF' || e.key.toLowerCase() === 'f')
      ) {
        e.preventDefault();
        onChangeInteractionMode(
          interactionMode === 'move-image' ? 'draw' : 'move-image'
        );
        return;
      }

      if (
        !isShowingOriginal &&
        interactionMode === 'draw' &&
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        !e.shiftKey
      ) {
        const lowerKey = e.key.toLowerCase();
        if (e.code === 'KeyC' || lowerKey === 'c') {
          if (selectedSequinId) {
            const selected = sequins.find((s) => s.id === selectedSequinId);
            if (selected) {
              e.preventDefault();
              copiedSequinRef.current = {
                template: { ...selected },
                lastXMm: selected.xMm,
                lastYMm: selected.yMm,
              };
              return;
            }
          }
        } else if (e.code === 'KeyV' || lowerKey === 'v') {
          const copied = copiedSequinRef.current;
          if (copied) {
            e.preventDefault();
            const src = copied.template;
            const r = src.diameterMm / 2;
            const stepMm = Math.max(
              1.2,
              src.diameterMm * (1 - brush.overlapPercent / 100)
            );
            const stepX = stepMm;
            const stepY = Math.round(stepMm * 0.25 * 100) / 100;
            const minX = Math.min(config.physicalWidthMm * 0.5, r);
            const maxX = Math.max(minX, config.physicalWidthMm - r);
            const minY = Math.min(config.physicalHeightMm * 0.5, r);
            const maxY = Math.max(minY, config.physicalHeightMm - r);

            let nextX = copied.lastXMm + stepX;
            let nextY = copied.lastYMm + stepY;
            if (nextX > maxX) {
              nextX = Math.max(minX, copied.lastXMm - stepX);
              nextY = Math.min(maxY, copied.lastYMm + stepMm);
            }
            if (nextY > maxY) {
              nextY = Math.max(minY, copied.lastYMm - stepMm);
            }

            const pasted: SequinItem = {
              ...src,
              id: `seq-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              xMm: Math.round(nextX * 100) / 100,
              yMm: Math.round(nextY * 100) / 100,
            };
            copiedSequinRef.current = {
              template: src,
              lastXMm: pasted.xMm,
              lastYMm: pasted.yMm,
            };
            onAddSequins([pasted], brush.zOrder);
            onSelectSequin(pasted.id);
            onEndStroke();
            return;
          }
        }
      }

      if (
        selectedSequinId &&
        !(activeEl instanceof HTMLInputElement && activeEl.type === 'range')
      ) {
        const selected = sequins.find((s) => s.id === selectedSequinId);
        if (!selected) return;
        const step = e.shiftKey ? 1 : 0.25;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          onMoveSequin(
            selected.id,
            Math.max(0, selected.xMm - step),
            selected.yMm
          );
          onEndStroke();
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          onMoveSequin(
            selected.id,
            Math.min(config.physicalWidthMm, selected.xMm + step),
            selected.yMm
          );
          onEndStroke();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          onMoveSequin(
            selected.id,
            selected.xMm,
            Math.max(0, selected.yMm - step)
          );
          onEndStroke();
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          onMoveSequin(
            selected.id,
            selected.xMm,
            Math.min(config.physicalHeightMm, selected.yMm + step)
          );
          onEndStroke();
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          onDeleteSelectedSequin(selected.id);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
      if (e.key === 'Meta') setMetaPressed(false);
      if (e.key === 'Alt' || !e.altKey) setAltPressed(false);
      if (e.code === 'KeyO' || e.key.toLowerCase() === 'o') setOriginalHold(false);
    };
    const onWindowBlur = () => {
      setSpacePressed(false);
      setMetaPressed(false);
      setAltPressed(false);
      setOriginalHold(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [
    brush.overlapPercent,
    brush.zOrder,
    calibrationOpen,
    config.physicalHeightMm,
    config.physicalWidthMm,
    externalModalOpen,
    interactionMode,
    isShowingOriginal,
    onActivateDrawMode,
    onAddSequins,
    onChangeInteractionMode,
    onDeleteSelectedSequin,
    onEndStroke,
    onMoveSequin,
    onSelectSequin,
    selectedSequinId,
    sequins,
    stepZoomByPercent,
  ]);

  const screenToMm = useCallback(
    (clientX: number, clientY: number): PointMm => {
      const el = containerRef.current;
      if (!el) return { xMm: 0, yMm: 0 };
      const rect = el.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const pxPerMm = getBasePxPerMm() * zoom;
      return {
        xMm: (sx - panX) / pxPerMm,
        yMm: (sy - panY) / pxPerMm,
      };
    },
    [getBasePxPerMm, panX, panY, zoom]
  );

  // Main render loop via requestAnimationFrame
  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.max(1, Math.round(rect.width * dpr));
    const targetH = Math.max(1, Math.round(rect.height * dpr));

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Outer dark studio backdrop
    ctx.fillStyle = '#111318';
    ctx.fillRect(0, 0, rect.width, rect.height);

    const pxPerMm = getBasePxPerMm() * zoom;
    const sheetW = config.physicalWidthMm * pxPerMm;
    const sheetH = config.physicalHeightMm * pxPerMm;

    ctx.save();
    ctx.translate(panX, panY);

    // Subtle drop shadow around embroidery sheet
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = config.clothColor;
    ctx.fillRect(0, 0, sheetW, sheetH);
    ctx.shadowColor = 'transparent';

    // Clip to sheet boundaries
    ctx.beginPath();
    ctx.rect(0, 0, sheetW, sheetH);
    ctx.clip();

    const alignHiddenIds =
      !isShowingOriginal && activeAlignDraft
        ? new Set(activeAlignDraft.sequinIds)
        : null;
    const baseSequinsForRender = isShowingOriginal
      ? []
      : alignHiddenIds
        ? sequins.filter((s) => !alignHiddenIds.has(s.id))
        : sequins;

    renderComposition(
      ctx,
      sheetW,
      sheetH,
      config,
      baseSequinsForRender,
      refImage,
      isShowingOriginal
        ? { showGrid: false, overrideViewMode: 'realistic', overrideImageOpacity: 100 }
        : undefined
    );

    // Draw active lasso preview polygon or confirmed pending AI region
    const activeLasso = !isShowingOriginal
      ? lassoPointsRef.current.length > 1
        ? lassoPointsRef.current
        : brush.tool === 'ai-region' && pendingAiRegion && pendingAiRegion.length >= 3
          ? pendingAiRegion
          : null
      : null;
    if (activeLasso) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(activeLasso[0].xMm * pxPerMm, activeLasso[0].yMm * pxPerMm);
      for (let i = 1; i < activeLasso.length; i++) {
        ctx.lineTo(activeLasso[i].xMm * pxPerMm, activeLasso[i].yMm * pxPerMm);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(226, 184, 107, 0.14)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#E2B86B';
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    // Sheet crisp hairline frame
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(panX, panY, sheetW, sheetH);

    // Shift 45-degree guide ray during Smart Дорожка stroke
    if (!isShowingOriginal && shiftGuideRef.current && brush.tool === 'line') {
      const { from, to } = shiftGuideRef.current;
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(226, 184, 107, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(panX + from.xMm * pxPerMm, panY + from.yMm * pxPerMm);
      ctx.lineTo(panX + to.xMm * pxPerMm, panY + to.yMm * pxPerMm);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    const drawControlHandle = (
      ptMm: PointMm,
      handleId: 'a' | 'm' | 'b',
      variant: 'endpoint' | 'mid' | 'center',
      opts?: { bendIndex?: number; locked?: boolean; selected?: boolean }
    ) => {
      const hx = panX + ptMm.xMm * pxPerMm;
      const hy = panY + ptMm.yMm * pxPerMm;
      const isHovered =
        hoveredHandleRef.current?.handle === handleId &&
        (handleId !== 'm' ||
          hoveredHandleRef.current?.bendIndex === (opts?.bendIndex ?? 0));
      const isDragged =
        draggingHandleRef.current?.handle === handleId &&
        (handleId !== 'm' ||
          draggingHandleRef.current?.bendIndex === (opts?.bendIndex ?? 0));
      const radius = variant === 'mid' ? 6.5 : 7.5;
      const isLocked = Boolean(opts?.locked);
      const isSelected = Boolean(opts?.selected);

      ctx.save();
      if (isSelected && variant === 'mid') {
        ctx.beginPath();
        ctx.arc(hx, hy, radius + 4.5, 0, Math.PI * 2);
        ctx.strokeStyle = isLocked
          ? 'rgba(226, 184, 107, 0.88)'
          : 'rgba(226, 184, 107, 0.42)';
        ctx.lineWidth = isLocked ? 1.8 : 1.25;
        ctx.stroke();
      }

      ctx.beginPath();
      if (variant === 'mid') {
        ctx.moveTo(hx, hy - radius);
        ctx.lineTo(hx + radius, hy);
        ctx.lineTo(hx, hy + radius);
        ctx.lineTo(hx - radius, hy);
        ctx.closePath();
      } else {
        ctx.arc(hx, hy, radius, 0, Math.PI * 2);
      }
      ctx.fillStyle = isLocked || isDragged || isHovered ? '#E2B86B' : '#181B22';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = isDragged || isHovered || isLocked ? '#FFFFFF' : '#E2B86B';
      ctx.stroke();

      if (variant === 'center') {
        ctx.strokeStyle = isDragged || isHovered ? '#111318' : '#E2B86B';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(hx - 3.5, hy);
        ctx.lineTo(hx + 3.5, hy);
        ctx.moveTo(hx, hy - 3.5);
        ctx.lineTo(hx, hy + 3.5);
        ctx.stroke();
      } else if (isLocked) {
        // Crisp inner pin square indicating fixed radius
        ctx.fillStyle = '#111318';
        ctx.fillRect(hx - 2.2, hy - 2.2, 4.4, 4.4);
      } else {
        ctx.beginPath();
        ctx.arc(hx, hy, 2, 0, Math.PI * 2);
        ctx.fillStyle = isDragged || isHovered ? '#111318' : '#E2B86B';
        ctx.fill();
      }
      ctx.restore();
    };

    const drawGeometryGuide = (
      kind: ShapeKind,
      a: PointMm,
      m: PointMm,
      b: PointMm,
      bends?: CurveBendPoint[]
    ) => {
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = 'rgba(226, 184, 107, 0.9)';
      ctx.beginPath();
      if (kind === 'circle') {
        const rPx = Math.max(2, Math.hypot(b.xMm - a.xMm, b.yMm - a.yMm) * pxPerMm);
        ctx.arc(panX + a.xMm * pxPerMm, panY + a.yMm * pxPerMm, rPx, 0, Math.PI * 2);
      } else if (kind === 'line') {
        ctx.moveTo(panX + a.xMm * pxPerMm, panY + a.yMm * pxPerMm);
        ctx.lineTo(panX + b.xMm * pxPerMm, panY + b.yMm * pxPerMm);
      } else if (kind === 'curve') {
        const solved = solveCurveFromPoints(
          a,
          bends && bends.length > 0 ? bends : [m],
          b
        );
        ctx.moveTo(panX + a.xMm * pxPerMm, panY + a.yMm * pxPerMm);
        if (solved.isLine || solved.segments.length === 0) {
          ctx.lineTo(panX + b.xMm * pxPerMm, panY + b.yMm * pxPerMm);
        } else {
          for (const seg of solved.segments) {
            ctx.bezierCurveTo(
              panX + seg.p1.xMm * pxPerMm,
              panY + seg.p1.yMm * pxPerMm,
              panX + seg.p2.xMm * pxPerMm,
              panY + seg.p2.yMm * pxPerMm,
              panX + seg.p3.xMm * pxPerMm,
              panY + seg.p3.yMm * pxPerMm
            );
          }
        }
      } else {
        const solved = solveArcFromThreePoints(a, m, b);
        if (solved.isLine) {
          ctx.moveTo(panX + a.xMm * pxPerMm, panY + a.yMm * pxPerMm);
          ctx.lineTo(panX + b.xMm * pxPerMm, panY + b.yMm * pxPerMm);
        } else {
          ctx.arc(
            panX + solved.cx * pxPerMm,
            panY + solved.cy * pxPerMm,
            solved.radiusMm * pxPerMm,
            solved.startAngle,
            solved.startAngle + solved.deltaAngle,
            solved.deltaAngle < 0
          );
        }
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    };

    // Creating initial Row / Arc / Circle (drag or 2nd-click hover preview)
    if (
      !isShowingOriginal &&
      interactionMode === 'draw' &&
      brush.tool === 'shape-arc' &&
      shapeCreatingRef.current &&
      cursorMmRef.current
    ) {
      const startPt = shapeCreatingRef.current.a;
      const rawEnd = cursorMmRef.current;
      const endPt = shiftPressedRef.current ? snapPoint45Deg(startPt, rawEnd) : rawEnd;
      const livePreview = sampleEvenPointsOnLineOrArc(
        'line',
        startPt,
        midpointMm(startPt, endPt),
        endPt,
        brush.diameterMm,
        brush.overlapPercent
      );
      drawGeometryGuide('line', startPt, midpointMm(startPt, endPt), endPt);
      const pr = Math.max(1.5, (brush.diameterMm / 2) * pxPerMm);
      for (const pt of livePreview.points) {
        const gx = panX + pt.xMm * pxPerMm;
        const gy = panY + pt.yMm * pxPerMm;
        ctx.save();
        ctx.beginPath();
        ctx.arc(gx, gy, pr, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(226, 184, 107, 0.14)';
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = '#E2B86B';
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
      drawControlHandle(startPt, 'a', 'endpoint');
      drawControlHandle(endPt, 'b', 'endpoint');
    }

    // Active Shape Draft (Row / Arc / Circle) preview + draggable handles
    if (!isShowingOriginal && activeShapeDraft && shapeDraftPreview) {
      // Subtle ghost preview for the next parallel / concentric row ("+ Ряд")
      if (nextParallelShapePreview) {
        const ghostPr = Math.max(1.5, (brush.diameterMm / 2) * pxPerMm);
        const { draft: gd, points: gp } = nextParallelShapePreview;
        ctx.save();
        ctx.globalAlpha = 0.32;
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.1;
        ctx.strokeStyle = '#E2B86B';
        ctx.beginPath();
        if (gd.kind === 'circle') {
          const grPx = Math.max(2, Math.hypot(gd.b.xMm - gd.a.xMm, gd.b.yMm - gd.a.yMm) * pxPerMm);
          ctx.arc(panX + gd.a.xMm * pxPerMm, panY + gd.a.yMm * pxPerMm, grPx, 0, Math.PI * 2);
        } else if (gd.kind === 'line') {
          ctx.moveTo(panX + gd.a.xMm * pxPerMm, panY + gd.a.yMm * pxPerMm);
          ctx.lineTo(panX + gd.b.xMm * pxPerMm, panY + gd.b.yMm * pxPerMm);
        } else if (gd.kind === 'curve') {
          const solved = solveCurveFromPoints(gd.a, getCurveBends(gd), gd.b);
          ctx.moveTo(panX + gd.a.xMm * pxPerMm, panY + gd.a.yMm * pxPerMm);
          if (solved.isLine || solved.segments.length === 0) {
            ctx.lineTo(panX + gd.b.xMm * pxPerMm, panY + gd.b.yMm * pxPerMm);
          } else {
            for (const seg of solved.segments) {
              ctx.bezierCurveTo(
                panX + seg.p1.xMm * pxPerMm,
                panY + seg.p1.yMm * pxPerMm,
                panX + seg.p2.xMm * pxPerMm,
                panY + seg.p2.yMm * pxPerMm,
                panX + seg.p3.xMm * pxPerMm,
                panY + seg.p3.yMm * pxPerMm
              );
            }
          }
        } else {
          const solved = solveArcFromThreePoints(gd.a, gd.m, gd.b);
          if (solved.isLine) {
            ctx.moveTo(panX + gd.a.xMm * pxPerMm, panY + gd.a.yMm * pxPerMm);
            ctx.lineTo(panX + gd.b.xMm * pxPerMm, panY + gd.b.yMm * pxPerMm);
          } else {
            ctx.arc(
              panX + solved.cx * pxPerMm,
              panY + solved.cy * pxPerMm,
              solved.radiusMm * pxPerMm,
              solved.startAngle,
              solved.startAngle + solved.deltaAngle,
              solved.deltaAngle < 0
            );
          }
        }
        ctx.stroke();

        for (const pt of gp) {
          const gx = panX + pt.xMm * pxPerMm;
          const gy = panY + pt.yMm * pxPerMm;
          ctx.beginPath();
          ctx.arc(gx, gy, ghostPr, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(226, 184, 107, 0.08)';
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = 'rgba(226, 184, 107, 0.55)';
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.restore();
      }

      drawGeometryGuide(
        activeShapeDraft.kind,
        activeShapeDraft.a,
        activeShapeDraft.m,
        activeShapeDraft.b,
        activeShapeDraft.bends
      );

      if (activeShapeDraft.kind === 'circle') {
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = 'rgba(226, 184, 107, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(
          panX + activeShapeDraft.a.xMm * pxPerMm,
          panY + activeShapeDraft.a.yMm * pxPerMm
        );
        ctx.lineTo(
          panX + activeShapeDraft.b.xMm * pxPerMm,
          panY + activeShapeDraft.b.yMm * pxPerMm
        );
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      const pr = Math.max(1.5, (brush.diameterMm / 2) * pxPerMm);
      for (const pt of shapeDraftPreview.points) {
        const inside =
          pt.xMm >= 0 &&
          pt.xMm <= config.physicalWidthMm &&
          pt.yMm >= 0 &&
          pt.yMm <= config.physicalHeightMm;
        const gx = panX + pt.xMm * pxPerMm;
        const gy = panY + pt.yMm * pxPerMm;
        const resolved = resolveSequinColor({
          xMm: pt.xMm,
          yMm: pt.yMm,
          physicalWidthMm: config.physicalWidthMm,
          physicalHeightMm: config.physicalHeightMm,
          imageData,
          imageOffsetXMm: config.imageOffsetXMm,
          imageOffsetYMm: config.imageOffsetYMm,
          imageScale: config.imageScale,
          autoColorMode: brush.autoColorMode,
          activeSeries: brush.series,
          activeColorCode: brush.colorCode,
          activeColorHex: brush.colorHex,
          activeColorName: brush.colorName,
        });

        ctx.save();
        ctx.globalAlpha = inside ? 1 : 0.35;
        ctx.beginPath();
        ctx.arc(gx, gy, pr, 0, Math.PI * 2);
        ctx.fillStyle = resolved.colorHex;
        ctx.globalAlpha = inside ? 0.24 : 0.08;
        ctx.fill();
        ctx.globalAlpha = inside ? 1 : 0.35;
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = 'rgba(17, 19, 24, 0.75)';
        ctx.stroke();
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 2.5]);
        ctx.strokeStyle = '#E2B86B';
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.beginPath();
        ctx.arc(gx, gy, Math.max(1.2, pr * 0.16), 0, Math.PI * 2);
        ctx.fillStyle = '#E2B86B';
        ctx.fill();
        ctx.restore();
      }

      if (activeShapeDraft.kind === 'circle') {
        drawControlHandle(activeShapeDraft.a, 'a', 'center');
        drawControlHandle(activeShapeDraft.b, 'b', 'endpoint');
      } else if (activeShapeDraft.kind === 'curve') {
        drawControlHandle(activeShapeDraft.a, 'a', 'endpoint');
        const bends = getCurveBends(activeShapeDraft);
        const clampedSel = Math.max(0, Math.min(bends.length - 1, selectedBendIndex));
        bends.forEach((bp, i) => {
          drawControlHandle(bp, 'm', 'mid', {
            bendIndex: i,
            locked: Boolean(bp.locked),
            selected: i === clampedSel,
          });
        });
        drawControlHandle(activeShapeDraft.b, 'b', 'endpoint');
      } else {
        drawControlHandle(activeShapeDraft.a, 'a', 'endpoint');
        drawControlHandle(activeShapeDraft.m, 'm', 'mid', {
          bendIndex: 0,
          selected: activeShapeDraft.kind === 'arc',
        });
        drawControlHandle(activeShapeDraft.b, 'b', 'endpoint');
      }
    }

    // Active Auto-Align Draft preview (existing sequins aligned evenly) + draggable handles
    if (!isShowingOriginal && activeAlignDraft && alignDraftPreview) {
      // Faint original markers + tethers
      for (const u of alignDraftPreview.updates) {
        const orig = sequinsById.get(u.id);
        if (!orig) continue;
        const ox = panX + orig.xMm * pxPerMm;
        const oy = panY + orig.yMm * pxPerMm;
        const nx = panX + u.xMm * pxPerMm;
        const ny = panY + u.yMm * pxPerMm;

        ctx.save();
        ctx.strokeStyle = 'rgba(226, 184, 107, 0.32)';
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(nx, ny);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(ox, oy, 3, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      drawGeometryGuide(
        activeAlignDraft.kind,
        activeAlignDraft.a,
        activeAlignDraft.m,
        activeAlignDraft.b,
        activeAlignDraft.bends
      );

      // Render aligned sequins at preview positions
      for (const u of alignDraftPreview.updates) {
        const orig = sequinsById.get(u.id);
        if (!orig) continue;
        const previewSeq: SequinItem = {
          ...orig,
          xMm: u.xMm,
          yMm: u.yMm,
          rotation: u.rotation,
        };
        const sx = panX + u.xMm * pxPerMm;
        const sy = panY + u.yMm * pxPerMm;
        const sr = (orig.diameterMm / 2) * pxPerMm;
        drawSequin(ctx, previewSeq, sx, sy, sr, config.lightAngleDeg, config.viewMode);

        ctx.save();
        ctx.beginPath();
        ctx.arc(sx, sy, sr + 1.5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(226, 184, 107, 0.72)';
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.restore();
      }

      if (activeAlignDraft.kind === 'circle') {
        drawControlHandle(activeAlignDraft.a, 'a', 'center');
        drawControlHandle(activeAlignDraft.b, 'b', 'endpoint');
      } else if (activeAlignDraft.kind === 'curve' && activeAlignDraft.sequinIds.length >= 3) {
        drawControlHandle(activeAlignDraft.a, 'a', 'endpoint');
        const bends = getCurveBends(activeAlignDraft);
        const clampedSel = Math.max(0, Math.min(bends.length - 1, selectedBendIndex));
        bends.forEach((bp, i) => {
          drawControlHandle(bp, 'm', 'mid', {
            bendIndex: i,
            locked: Boolean(bp.locked),
            selected: i === clampedSel,
          });
        });
        drawControlHandle(activeAlignDraft.b, 'b', 'endpoint');
      } else {
        drawControlHandle(activeAlignDraft.a, 'a', 'endpoint');
        if (activeAlignDraft.sequinIds.length >= 3) {
          drawControlHandle(activeAlignDraft.m, 'm', 'mid', {
            bendIndex: 0,
            selected: activeAlignDraft.kind === 'arc',
          });
        }
        drawControlHandle(activeAlignDraft.b, 'b', 'endpoint');
      }
    }

    // Visual grab / "+" add-bend indicator on any point along active line/arc/curve when hovering
    if (
      !isShowingOriginal &&
      (activeShapeDraft || activeAlignDraft) &&
      hoveredCurvePointRef.current &&
      !draggingHandleRef.current
    ) {
      const cp = hoveredCurvePointRef.current;
      const hx = panX + cp.xMm * pxPerMm;
      const hy = panY + cp.yMm * pxPerMm;
      ctx.save();
      ctx.beginPath();
      ctx.arc(hx, hy, cp.isAdd ? 7 : 5.5, 0, Math.PI * 2);
      ctx.fillStyle = cp.isAdd ? 'rgba(24, 27, 34, 0.92)' : 'rgba(226, 184, 107, 0.35)';
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#E2B86B';
      ctx.stroke();
      if (cp.isAdd) {
        ctx.beginPath();
        ctx.moveTo(hx - 3.2, hy);
        ctx.lineTo(hx + 3.2, hy);
        ctx.moveTo(hx, hy - 3.2);
        ctx.lineTo(hx, hy + 3.2);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#E2B86B';
        ctx.stroke();
      }
      ctx.restore();
    }

    // Active Duplicate Group Draft preview (draggable, rotatable, mirrorable copy)
    if (!isShowingOriginal && activeDuplicateDraft && duplicateDraftPreview) {
      const { items, bbox } = duplicateDraftPreview;
      if (items.length > 0) {
        const padMm = 1.4;
        const bx = panX + (bbox.minX - padMm) * pxPerMm;
        const by = panY + (bbox.minY - padMm) * pxPerMm;
        const bw = (bbox.maxX - bbox.minX + padMm * 2) * pxPerMm;
        const bh = (bbox.maxY - bbox.minY + padMm * 2) * pxPerMm;

        ctx.save();
        ctx.fillStyle = 'rgba(226, 184, 107, 0.04)';
        ctx.fillRect(bx, by, bw, bh);
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = 'rgba(226, 184, 107, 0.55)';
        ctx.lineWidth = 1.25;
        ctx.strokeRect(bx, by, bw, bh);
        ctx.setLineDash([]);
        ctx.restore();

        for (const item of items) {
          const sx = panX + item.xMm * pxPerMm;
          const sy = panY + item.yMm * pxPerMm;
          const sr = (item.diameterMm / 2) * pxPerMm;
          drawSequin(ctx, item, sx, sy, sr, config.lightAngleDeg, config.viewMode);

          ctx.save();
          ctx.beginPath();
          ctx.arc(sx, sy, sr + 1.5, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(226, 184, 107, 0.72)';
          ctx.lineWidth = 1.25;
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // Highlight active/selected sequin with a crisp halo ring
    if (!isShowingOriginal && selectedSequinId) {
      const sel = sequins.find((s) => s.id === selectedSequinId);
      if (sel) {
        const sx = panX + sel.xMm * pxPerMm;
        const sy = panY + sel.yMm * pxPerMm;
        const sr = (sel.diameterMm / 2) * pxPerMm;
        ctx.save();
        ctx.strokeStyle = '#E2B86B';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy, sr + 4, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(17, 19, 24, 0.85)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(sx, sy, sr + 2.2, 0, Math.PI * 2);
        ctx.stroke();

        // Crosshair handles around ring
        const tick = 5;
        ctx.strokeStyle = '#E2B86B';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx - sr - 4 - tick, sy);
        ctx.lineTo(sx - sr - 4, sy);
        ctx.moveTo(sx + sr + 4, sy);
        ctx.lineTo(sx + sr + 4 + tick, sy);
        ctx.moveTo(sx, sy - sr - 4 - tick);
        ctx.lineTo(sx, sy - sr - 4);
        ctx.moveTo(sx, sy + sr + 4);
        ctx.lineTo(sx, sy + sr + 4 + tick);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Visual guide box around reference photo when in 'move-image' mode
    if (interactionMode === 'move-image' && refImage) {
      const imgScale = config.imageScale ?? 1;
      const drawW = sheetW * imgScale;
      const drawH = sheetH * imgScale;
      const imgX = panX + sheetW / 2 + (config.imageOffsetXMm ?? 0) * pxPerMm - drawW / 2;
      const imgY = panY + sheetH / 2 + (config.imageOffsetYMm ?? 0) * pxPerMm - drawH / 2;

      ctx.save();
      ctx.strokeStyle = '#E2B86B';
      ctx.lineWidth = 1.75;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(imgX, imgY, drawW, drawH);
      ctx.setLineDash([]);

      // Corner handles
      const handleSize = 8;
      ctx.fillStyle = '#E2B86B';
      for (const [hx, hy] of [
        [imgX, imgY],
        [imgX + drawW, imgY],
        [imgX, imgY + drawH],
        [imgX + drawW, imgY + drawH],
      ]) {
        ctx.fillRect(hx - handleSize / 2, hy - handleSize / 2, handleSize, handleSize);
      }
      ctx.restore();
    }

    // Live eraser ring & target sequin highlight when Eraser tool is active
    if (!isShowingOriginal && isEraserActive && hoverMm) {
      const ex = panX + hoverMm.xMm * pxPerMm;
      const ey = panY + hoverMm.yMm * pxPerMm;
      const er = eraserRadiusMm * pxPerMm;

      ctx.save();
      for (let i = 0; i < sequins.length; i++) {
        const s = sequins[i];
        const hitDist = eraserRadiusMm + s.diameterMm / 2;
        if (Math.hypot(s.xMm - hoverMm.xMm, s.yMm - hoverMm.yMm) <= hitDist) {
          ctx.beginPath();
          ctx.arc(
            panX + s.xMm * pxPerMm,
            panY + s.yMm * pxPerMm,
            (s.diameterMm / 2) * pxPerMm + 2,
            0,
            Math.PI * 2
          );
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.85)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }

      ctx.beginPath();
      ctx.arc(ex, ey, er, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(244, 63, 94, 0.16)';
      ctx.fill();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = '#FB7185';
      ctx.lineWidth = 1.75;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Dashed sequin placement preview when enabled with 'A'
    if (
      !isShowingOriginal &&
      isPlacementPreviewActive &&
      hoverMm &&
      hoverMm.xMm >= 0 &&
      hoverMm.xMm <= config.physicalWidthMm &&
      hoverMm.yMm >= 0 &&
      hoverMm.yMm <= config.physicalHeightMm
    ) {
      const px = panX + hoverMm.xMm * pxPerMm;
      const py = panY + hoverMm.yMm * pxPerMm;
      const pr = Math.max(1.5, (brush.diameterMm / 2) * pxPerMm);
      const resolved = resolveSequinColor({
        xMm: hoverMm.xMm,
        yMm: hoverMm.yMm,
        physicalWidthMm: config.physicalWidthMm,
        physicalHeightMm: config.physicalHeightMm,
        imageData,
        imageOffsetXMm: config.imageOffsetXMm,
        imageOffsetYMm: config.imageOffsetYMm,
        imageScale: config.imageScale,
        autoColorMode: brush.autoColorMode,
        activeSeries: brush.series,
        activeColorCode: brush.colorCode,
        activeColorHex: brush.colorHex,
        activeColorName: brush.colorName,
      });

      ctx.save();

      if (brush.tool === 'mix-brush') {
        const br = Math.max(4, brush.mixBrushRadiusMm * pxPerMm);
        ctx.beginPath();
        ctx.arc(px, py, br, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(226, 184, 107, 0.03)';
        ctx.fill();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = 'rgba(17, 19, 24, 0.75)';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.strokeStyle = '#E2B86B';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Ultra-light preview tint so the underlying photo stays sharp inside the ring
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.globalAlpha = Math.min(0.06, Math.max(0.02, brush.colorOpacity * 0.06));
      ctx.fillStyle = resolved.colorHex;
      ctx.fill();
      ctx.globalAlpha = 1;

      // High-contrast dashed outline
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(17, 19, 24, 0.85)';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      ctx.strokeStyle = '#E2B86B';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);

      // Hollow center needle hole & hairline precision crosshair (fully see-through center)
      const holeR = Math.max(1.2, (brush.diameterMm <= 2 ? 0.35 : 0.45) * pxPerMm);
      ctx.beginPath();
      ctx.arc(px, py, holeR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(17, 19, 24, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(226, 184, 107, 0.75)';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      const tickOut = pr + 4;
      const tickIn = Math.max(2, holeR + 1.5);
      ctx.strokeStyle = 'rgba(226, 184, 107, 0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px - tickOut, py);
      ctx.lineTo(px - tickIn, py);
      ctx.moveTo(px + tickIn, py);
      ctx.lineTo(px + tickOut, py);
      ctx.moveTo(px, py - tickOut);
      ctx.lineTo(px, py - tickIn);
      ctx.moveTo(px, py + tickIn);
      ctx.lineTo(px, py + tickOut);
      ctx.stroke();

      ctx.restore();
    }

    // Visual calibration ring overlay when measuring a sample element on the photo
    if (!isShowingOriginal && interactionMode === 'calibrate-photo' && photoSamplePts) {
      const { p1, p2 } = photoSamplePts;
      const sx1 = panX + p1.xMm * pxPerMm;
      const sy1 = panY + p1.yMm * pxPerMm;
      const sx2 = panX + p2.xMm * pxPerMm;
      const sy2 = panY + p2.yMm * pxPerMm;
      const cx = (sx1 + sx2) / 2;
      const cy = (sy1 + sy2) / 2;
      const measuredMm = Math.hypot(p2.xMm - p1.xMm, p2.yMm - p1.yMm);
      const radiusPx = (measuredMm / 2) * pxPerMm;

      ctx.save();
      if (radiusPx >= 1.5) {
        ctx.beginPath();
        ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(226, 184, 107, 0.1)';
        ctx.fill();

        ctx.setLineDash([5, 3]);
        ctx.strokeStyle = 'rgba(17, 19, 24, 0.85)';
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.strokeStyle = '#E2B86B';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Diameter chord between p1 and p2
      ctx.beginPath();
      ctx.moveTo(sx1, sy1);
      ctx.lineTo(sx2, sy2);
      ctx.strokeStyle = 'rgba(226, 184, 107, 0.75)';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Draggable edge handles p1 / p2
      for (const [hx, hy] of [
        [sx1, sy1],
        [sx2, sy2],
      ]) {
        ctx.beginPath();
        ctx.arc(hx, hy, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#181B22';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#E2B86B';
        ctx.stroke();
      }

      if (measuredMm >= 0.25) {
        const label = `Ø ${measuredMm.toFixed(1)} мм → ${photoTargetDiameterMm} мм`;
        ctx.font = '600 11px ui-monospace, monospace';
        const metrics = ctx.measureText(label);
        const boxW = metrics.width + 14;
        const boxH = 22;
        const boxX = cx - boxW / 2;
        const boxY = Math.max(10, cy - radiusPx - 30);

        ctx.fillStyle = 'rgba(24, 27, 34, 0.92)';
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, 6);
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(226, 184, 107, 0.6)';
        ctx.stroke();

        ctx.fillStyle = '#E2B86B';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, cx, boxY + boxH / 2);
      }

      ctx.restore();
    }

    drawMillimeterRulers(
      ctx,
      rect.width,
      rect.height,
      panX,
      panY,
      pxPerMm,
      config.physicalWidthMm,
      config.physicalHeightMm,
      cursorMmRef.current
    );

    ctx.restore();
  }, [
    activeAlignDraft,
    activeDuplicateDraft,
    activeShapeDraft,
    alignDraftPreview,
    brush.autoColorMode,
    brush.colorCode,
    brush.colorHex,
    brush.colorName,
    brush.colorOpacity,
    brush.diameterMm,
    brush.mixBrushRadiusMm,
    brush.overlapPercent,
    brush.series,
    brush.tool,
    config,
    duplicateDraftPreview,
    eraserRadiusMm,
    getBasePxPerMm,
    hoverMm,
    imageData,
    interactionMode,
    isEraserActive,
    isPlacementPreviewActive,
    isShowingOriginal,
    nextParallelShapePreview,
    panX,
    panY,
    pendingAiRegion,
    photoSamplePts,
    photoTargetDiameterMm,
    refImage,
    selectedBendIndex,
    selectedSequinId,
    sequins,
    sequinsById,
    shapeDraftPreview,
    zoom,
  ]);

  useEffect(() => {
    const id = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(id);
  }, [drawFrame]);

  // Capture-phase Enter / Escape & Shift tracking for active drafts and Shift line lock
  useEffect(() => {
    const onCaptureKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift' || e.shiftKey) {
        shiftPressedRef.current = true;
        setShiftPressed(true);
      }

      if (calibrationOpen || externalModalOpen) return;
      const activeEl = document.activeElement;
      const isTextEntry =
        activeEl instanceof HTMLTextAreaElement ||
        activeEl instanceof HTMLSelectElement ||
        (activeEl instanceof HTMLInputElement &&
          activeEl.type !== 'range' &&
          activeEl.type !== 'checkbox');
      if (isTextEntry) return;

      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        (e.code === 'KeyD' || e.key.toLowerCase() === 'd')
      ) {
        if (activeAlignDraft) {
          e.preventDefault();
          e.stopPropagation();
          openDuplicateFromAlignDraft();
          return;
        }
        if (activeShapeDraft) {
          e.preventDefault();
          e.stopPropagation();
          stepShapeDraftParallel();
          return;
        }
        if (activeDuplicateDraft) {
          e.preventDefault();
          e.stopPropagation();
          commitDuplicateDraft(true);
          return;
        }
      }

      if (e.key === 'Enter') {
        if (interactionMode === 'calibrate-photo' && photoCalibrationPreview) {
          e.preventDefault();
          e.stopPropagation();
          commitPhotoCalibration();
          return;
        }
        if (activeShapeDraft) {
          e.preventDefault();
          e.stopPropagation();
          if (e.shiftKey || e.ctrlKey || e.metaKey) {
            stepShapeDraftParallel();
          } else {
            commitShapeDraft();
          }
          return;
        }
        if (activeAlignDraft) {
          e.preventDefault();
          e.stopPropagation();
          commitAlignDraft();
          return;
        }
        if (activeDuplicateDraft) {
          e.preventDefault();
          e.stopPropagation();
          commitDuplicateDraft(false);
          return;
        }
      }

      if (e.key === 'Escape') {
        if (interactionMode === 'calibrate-photo') {
          e.preventDefault();
          e.stopPropagation();
          if (photoSamplePts) {
            setPhotoSamplePts(null);
          } else {
            onChangeInteractionMode('draw');
          }
          return;
        }
        if (activeShapeDraft) {
          e.preventDefault();
          e.stopPropagation();
          setPendingShapeDraft(null);
          return;
        }
        if (shapeCreatingRef.current) {
          e.preventDefault();
          e.stopPropagation();
          shapeCreatingRef.current = null;
          requestAnimationFrame(drawFrame);
          return;
        }
        if (activeAlignDraft) {
          e.preventDefault();
          e.stopPropagation();
          setPendingAlignDraft(null);
          return;
        }
        if (activeDuplicateDraft) {
          e.preventDefault();
          e.stopPropagation();
          setPendingDuplicateDraft(null);
          return;
        }
        if (brush.tool === 'ai-region' && pendingAiRegion) {
          e.preventDefault();
          e.stopPropagation();
          setPendingAiRegion(null);
          return;
        }
      }

      if (
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        (e.code === 'KeyL' || e.key.toLowerCase() === 'l')
      ) {
        if (
          (activeShapeDraft &&
            (activeShapeDraft.kind === 'arc' || activeShapeDraft.kind === 'curve')) ||
          (activeAlignDraft &&
            activeAlignDraft.sequinIds.length >= 3 &&
            (activeAlignDraft.kind === 'arc' || activeAlignDraft.kind === 'curve'))
        ) {
          e.preventDefault();
          e.stopPropagation();
          toggleActiveBendLock();
          return;
        }
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (
          (activeShapeDraft &&
            activeShapeDraft.kind === 'curve' &&
            getCurveBends(activeShapeDraft).length > 1) ||
          (activeAlignDraft &&
            activeAlignDraft.kind === 'curve' &&
            getCurveBends(activeAlignDraft).length > 1)
        ) {
          e.preventDefault();
          e.stopPropagation();
          removeActiveBendPoint();
          return;
        }
      }
    };

    const onCaptureKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift' || !e.shiftKey) {
        shiftPressedRef.current = false;
        setShiftPressed(false);
        shiftGuideRef.current = null;
      }
    };

    const onWindowBlurCapture = () => {
      shiftPressedRef.current = false;
      setShiftPressed(false);
      shiftGuideRef.current = null;
    };

    window.addEventListener('keydown', onCaptureKeyDown, true);
    window.addEventListener('keyup', onCaptureKeyUp, true);
    window.addEventListener('blur', onWindowBlurCapture);
    return () => {
      window.removeEventListener('keydown', onCaptureKeyDown, true);
      window.removeEventListener('keyup', onCaptureKeyUp, true);
      window.removeEventListener('blur', onWindowBlurCapture);
    };
  }, [
    activeAlignDraft,
    activeDuplicateDraft,
    activeShapeDraft,
    brush.tool,
    calibrationOpen,
    commitAlignDraft,
    commitDuplicateDraft,
    commitPhotoCalibration,
    commitShapeDraft,
    drawFrame,
    externalModalOpen,
    interactionMode,
    onChangeInteractionMode,
    openDuplicateFromAlignDraft,
    pendingAiRegion,
    photoCalibrationPreview,
    photoSamplePts,
    removeActiveBendPoint,
    stepShapeDraftParallel,
    toggleActiveBendLock,
  ]);

  // Keep canvas & millimeter rulers crisp and clamped when container resizes
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setView((prev) => {
        const clamped = clampPanToViewport(
          prev.panX,
          prev.panY,
          prev.zoom,
          width,
          height
        );
        if (clamped.panX === prev.panX && clamped.panY === prev.panY) {
          return prev;
        }
        return { ...prev, ...clamped };
      });
      requestAnimationFrame(drawFrame);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [clampPanToViewport, drawFrame]);

  // Draw floating magnifier loupe when visible
  useEffect(() => {
    if (!loupePos.visible || !loupeCanvasRef.current || !canvasRef.current) return;
    const lCanvas = loupeCanvasRef.current;
    const lCtx = lCanvas.getContext('2d');
    if (!lCtx) return;

    const size = 112;
    const dpr = window.devicePixelRatio || 1;
    lCanvas.width = size * dpr;
    lCanvas.height = size * dpr;

    lCtx.save();
    lCtx.scale(dpr, dpr);
    lCtx.fillStyle = '#111318';
    lCtx.fillRect(0, 0, size, size);

    const magZoom = 2.4;
    const pxPerMm = getBasePxPerMm() * zoom * magZoom;
    const sheetW = config.physicalWidthMm * pxPerMm;
    const sheetH = config.physicalHeightMm * pxPerMm;

    lCtx.save();
    lCtx.translate(size / 2 - loupePos.xMm * pxPerMm, size / 2 - loupePos.yMm * pxPerMm);
    renderComposition(
      lCtx,
      sheetW,
      sheetH,
      config,
      isShowingOriginal ? [] : sequins,
      refImage,
      isShowingOriginal
        ? { showGrid: false, overrideViewMode: 'realistic', overrideImageOpacity: 100 }
        : { showGrid: false }
    );
    lCtx.restore();

    // Crosshair & active sequin preview ring
    const previewR = (brush.diameterMm / 2) * pxPerMm;
    lCtx.strokeStyle = 'rgba(226, 184, 107, 0.9)';
    lCtx.lineWidth = 1.5;
    lCtx.beginPath();
    lCtx.arc(size / 2, size / 2, Math.max(3, previewR), 0, Math.PI * 2);
    lCtx.stroke();

    lCtx.strokeStyle = 'rgba(255,255,255,0.6)';
    lCtx.lineWidth = 1;
    lCtx.beginPath();
    lCtx.moveTo(size / 2 - 8, size / 2);
    lCtx.lineTo(size / 2 + 8, size / 2);
    lCtx.moveTo(size / 2, size / 2 - 8);
    lCtx.lineTo(size / 2, size / 2 + 8);
    lCtx.stroke();

    lCtx.restore();
  }, [
    brush.diameterMm,
    config,
    getBasePxPerMm,
    isShowingOriginal,
    loupePos,
    refImage,
    sequins,
    zoom,
  ]);

  const makeSequinAt = useCallback(
    (xMm: number, yMm: number, rotation = 0): SequinItem => {
      const resolved = resolveSequinColor({
        xMm,
        yMm,
        physicalWidthMm: config.physicalWidthMm,
        physicalHeightMm: config.physicalHeightMm,
        imageData,
        imageOffsetXMm: config.imageOffsetXMm,
        imageOffsetYMm: config.imageOffsetYMm,
        imageScale: config.imageScale,
        autoColorMode: brush.autoColorMode,
        activeSeries: brush.series,
        activeColorCode: brush.colorCode,
        activeColorHex: brush.colorHex,
        activeColorName: brush.colorName,
      });

      return {
        id: `seq-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        xMm,
        yMm,
        diameterMm: brush.diameterMm,
        series: resolved.series,
        colorCode: resolved.colorCode,
        colorHex: resolved.colorHex,
        colorName: resolved.colorName,
        opacity: brush.colorOpacity,
        rotation,
      };
    },
    [
      brush.autoColorMode,
      brush.colorCode,
      brush.colorHex,
      brush.colorName,
      brush.colorOpacity,
      brush.diameterMm,
      brush.series,
      config.imageOffsetXMm,
      config.imageOffsetYMm,
      config.imageScale,
      config.physicalHeightMm,
      config.physicalWidthMm,
      imageData,
    ]
  );

  const isInsideSheet = useCallback(
    (xMm: number, yMm: number) =>
      xMm >= 0 && xMm <= config.physicalWidthMm && yMm >= 0 && yMm <= config.physicalHeightMm,
    [config.physicalHeightMm, config.physicalWidthMm]
  );

  const hitTestDraftHandle = useCallback(
    (
      clientX: number,
      clientY: number,
      pointerType: string
    ): {
      mode: 'shape' | 'align';
      handle: 'a' | 'm' | 'b';
      bendIndex?: number;
      onPathPoint?: PointMm;
      pathT?: number;
      isAddBend?: boolean;
    } | null => {
      const pxPerMm = getBasePxPerMm() * zoom;
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return null;
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const tol = pointerType === 'touch' ? 24 : 14;
      const tolMm = tol / Math.max(0.1, pxPerMm);

      const checkDraft = (
        draft: {
          kind: ShapeKind;
          a: PointMm;
          m: PointMm;
          b: PointMm;
          bends?: CurveBendPoint[];
          hasManualBend?: boolean;
        },
        hasMid: boolean,
        isShapeMode: boolean
      ): {
        handle: 'a' | 'm' | 'b';
        bendIndex?: number;
        onPathPoint?: PointMm;
        pathT?: number;
        isAddBend?: boolean;
      } | null => {
        if (draft.kind === 'circle') {
          for (const h of ['b', 'a'] as const) {
            const pt = draft[h];
            const hx = panX + pt.xMm * pxPerMm;
            const hy = panY + pt.yMm * pxPerMm;
            if (Math.hypot(sx - hx, sy - hy) <= tol) return { handle: h };
          }
          return null;
        }

        if (hasMid) {
          const bends = draft.kind === 'curve' ? getCurveBends(draft) : [draft.m];
          for (let i = 0; i < bends.length; i++) {
            const pt = bends[i];
            const hx = panX + pt.xMm * pxPerMm;
            const hy = panY + pt.yMm * pxPerMm;
            if (Math.hypot(sx - hx, sy - hy) <= tol) {
              return { handle: 'm', bendIndex: i };
            }
          }
        }

        for (const h of ['a', 'b'] as const) {
          const pt = draft[h];
          const hx = panX + pt.xMm * pxPerMm;
          const hy = panY + pt.yMm * pxPerMm;
          if (Math.hypot(sx - hx, sy - hy) <= tol) return { handle: h };
        }

        if (hasMid) {
          const targetMm = {
            xMm: (sx - panX) / pxPerMm,
            yMm: (sy - panY) / pxPerMm,
          };
          const closest = findClosestPointOnDraftPath(
            draft.kind,
            draft.a,
            draft.m,
            draft.b,
            targetMm,
            draft.bends
          );
          if (
            closest &&
            closest.distMm <= tolMm &&
            closest.t >= 0.04 &&
            closest.t <= 0.96
          ) {
            const alreadyBent =
              draft.kind === 'curve' ||
              (isShapeMode && draft.kind === 'arc' && Boolean(draft.hasManualBend));
            return {
              handle: 'm',
              onPathPoint: closest.closestMm,
              pathT: closest.t,
              isAddBend: alreadyBent,
            };
          }
        }
        return null;
      };

      if (activeShapeDraft) {
        const h = checkDraft(activeShapeDraft, true, true);
        if (h) return { mode: 'shape', ...h };
      }
      if (activeAlignDraft) {
        const h = checkDraft(activeAlignDraft, activeAlignDraft.sequinIds.length >= 3, false);
        if (h) return { mode: 'align', ...h };
      }
      return null;
    },
    [activeAlignDraft, activeShapeDraft, getBasePxPerMm, panX, panY, zoom]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setSequinColorPicker(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // 2 fingers -> switch immediately to pinch-zoom & pan
    if (activePointersRef.current.size === 2) {
      isDrawingRef.current = false;
      draggingHandleRef.current = null;
      draggingDuplicateRef.current = null;
      shapeCreatingRef.current = null;
      lassoPointsRef.current = [];
      shiftGuideRef.current = null;
      setLoupePos((p) => ({ ...p, visible: false }));
      const pts = Array.from(activePointersRef.current.values());
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      pinchStateRef.current = {
        lastDist: Math.hypot(dx, dy),
        lastMidX: (pts[0].x + pts[1].x) / 2,
        lastMidY: (pts[0].y + pts[1].y) / 2,
      };
      return;
    }

    if (activePointersRef.current.size > 2) return;

    if (metaPressed && !e.metaKey) setMetaPressed(false);
    if (altPressed && !e.altKey) setAltPressed(false);
    if (e.shiftKey) {
      shiftPressedRef.current = true;
      setShiftPressed(true);
    }

    // Middle mouse, Spacebar, Command (Meta), or active 'pan-canvas' (Hand) mode
    if (
      e.button === 1 ||
      spacePressed ||
      metaPressed ||
      e.metaKey ||
      interactionMode === 'pan-canvas'
    ) {
      isPanningRef.current = true;
      lastPanPosRef.current = { x: e.clientX, y: e.clientY };
      setIsDraggingMove(true);
      return;
    }

    // Active 'move-image' mode: drag the uploaded photo underlay itself
    if (interactionMode === 'move-image') {
      isMovingImageRef.current = true;
      didMoveImageRef.current = false;
      moveImageStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        offsetXMm: config.imageOffsetXMm ?? 0,
        offsetYMm: config.imageOffsetYMm ?? 0,
      };
      setIsDraggingMove(true);
      return;
    }

    const { xMm, yMm } = screenToMm(e.clientX, e.clientY);
    if (isEraserActive || isPlacementPreviewActive) {
      setHoverMm({ xMm, yMm });
    }
    const rect = containerRef.current?.getBoundingClientRect();
    if (e.pointerType === 'touch' && rect) {
      setLoupePos({
        visible: true,
        screenX: e.clientX - rect.left,
        screenY: e.clientY - rect.top,
        xMm,
        yMm,
      });
    }

    if (interactionMode === 'calibrate-photo') {
      const pxPerMm = getBasePxPerMm() * zoom;
      if (photoSamplePts && rect) {
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const tol = e.pointerType === 'touch' ? 24 : 14;
        for (const h of ['p1', 'p2'] as const) {
          const pt = photoSamplePts[h];
          const hx = panX + pt.xMm * pxPerMm;
          const hy = panY + pt.yMm * pxPerMm;
          if (Math.hypot(sx - hx, sy - hy) <= tol) {
            photoSampleDragRef.current = { handle: h, pointerType: e.pointerType };
            setIsDraggingMove(true);
            return;
          }
        }
      }
      photoSampleDragRef.current = { handle: 'create', pointerType: e.pointerType };
      setPhotoSamplePts({ p1: { xMm, yMm }, p2: { xMm, yMm } });
      requestAnimationFrame(drawFrame);
      return;
    }

    // Priority hit-test on draggable geometry control handles or any point on curve (Row / Arc / Curve / Circle / Auto-Align)
    if (!e.altKey) {
      const handleHit = hitTestDraftHandle(e.clientX, e.clientY, e.pointerType);
      if (handleHit) {
        // Double-clicking a bend handle toggles its lock ("Фикс") immediately
        if (e.detail === 2 && handleHit.handle === 'm' && !handleHit.isAddBend) {
          const targetIdx = handleHit.bendIndex ?? 0;
          setSelectedBendIndex(targetIdx);
          toggleActiveBendLock(targetIdx);
          return;
        }

        if (
          handleHit.isAddBend &&
          handleHit.onPathPoint &&
          handleHit.pathT !== undefined
        ) {
          const targetDraft =
            handleHit.mode === 'shape' ? activeShapeDraft : activeAlignDraft;
          if (targetDraft) {
            const { bends: nextBends, insertedIndex } = insertCurveBendAtPathT(
              targetDraft,
              handleHit.onPathPoint,
              handleHit.pathT
            );
            setSelectedBendIndex(insertedIndex);
            if (handleHit.mode === 'shape') {
              setPendingShapeDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      kind: 'curve',
                      bends: nextBends,
                      m: { xMm: nextBends[0].xMm, yMm: nextBends[0].yMm },
                      hasManualBend: true,
                    }
                  : prev
              );
            } else {
              setPendingAlignDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      kind: 'curve',
                      bends: nextBends,
                      m: { xMm: nextBends[0].xMm, yMm: nextBends[0].yMm },
                      hasManualEdit: true,
                    }
                  : prev
              );
            }
            draggingHandleRef.current = {
              mode: handleHit.mode,
              handle: 'm',
              bendIndex: insertedIndex,
              pointerType: e.pointerType,
            };
            setIsDraggingMove(true);
            return;
          }
        }

        if (handleHit.handle === 'm') {
          const targetIdx = handleHit.bendIndex ?? 0;
          const targetDraft =
            handleHit.mode === 'shape' ? activeShapeDraft : activeAlignDraft;
          const targetBends = targetDraft ? getCurveBends(targetDraft) : [];
          setSelectedBendIndex(targetIdx);
          if (
            targetDraft?.kind === 'curve' &&
            targetBends[targetIdx]?.locked &&
            !handleHit.onPathPoint
          ) {
            showCanvasNotice(
              'Точка зафиксирована — нажмите «Фикс» (L) или дважды кликните по ней для изменения'
            );
            return;
          }
        }

        const promoteToCurve =
          handleHit.pathT !== undefined && Math.abs(handleHit.pathT - 0.5) > 0.14;
        if (handleHit.onPathPoint) {
          const snappedPt = handleHit.onPathPoint;
          const nextBend: CurveBendPoint = { xMm: snappedPt.xMm, yMm: snappedPt.yMm };
          if (handleHit.mode === 'shape') {
            setPendingShapeDraft((prev) =>
              prev
                ? {
                    ...prev,
                    m: snappedPt,
                    bends: prev.kind === 'curve' ? [nextBend] : prev.bends,
                    hasManualBend: true,
                  }
                : prev
            );
          } else {
            setPendingAlignDraft((prev) =>
              prev
                ? {
                    ...prev,
                    m: snappedPt,
                    bends: prev.kind === 'curve' ? [nextBend] : prev.bends,
                  }
                : prev
            );
          }
        }

        draggingHandleRef.current = {
          mode: handleHit.mode,
          handle: handleHit.handle,
          bendIndex: handleHit.bendIndex ?? 0,
          pointerType: e.pointerType,
          promoteToCurve,
        };
        setIsDraggingMove(true);
        return;
      }

      if (activeDuplicateDraft && duplicateDraftPreview) {
        const hitSlop = e.pointerType === 'touch' ? 4 : 2.5;
        const { items, bbox } = duplicateDraftPreview;
        const inBBox =
          xMm >= bbox.minX - hitSlop &&
          xMm <= bbox.maxX + hitSlop &&
          yMm >= bbox.minY - hitSlop &&
          yMm <= bbox.maxY + hitSlop;
        const hitsSequin = items.some(
          (s) => Math.hypot(xMm - s.xMm, yMm - s.yMm) <= s.diameterMm / 2 + hitSlop
        );
        if (inBBox || hitsSequin) {
          draggingDuplicateRef.current = {
            startCursorMm: { xMm, yMm },
            startOffsetXMm: activeDuplicateDraft.offsetXMm,
            startOffsetYMm: activeDuplicateDraft.offsetYMm,
            pointerType: e.pointerType,
          };
          setIsDraggingMove(true);
        }
        return;
      }
    }

    // Alt + Click/Drag OR dedicated 'select-move' tool -> activate and move placed sequin
    if (e.altKey || brush.tool === 'select-move') {
      const hitSlop = e.pointerType === 'touch' ? 1.8 : 0.7;
      let hit: SequinItem | null = null;
      // Search top-down in Z-order
      for (let i = sequins.length - 1; i >= 0; i--) {
        const s = sequins[i];
        const r = s.diameterMm / 2 + hitSlop;
        if (Math.hypot(xMm - s.xMm, yMm - s.yMm) <= r) {
          hit = s;
          break;
        }
      }

      if (hit) {
        onSelectSequin(hit.id);
        draggingSequinRef.current = {
          id: hit.id,
          grabOffsetXMm: hit.xMm - xMm,
          grabOffsetYMm: hit.yMm - yMm,
          didMove: false,
        };
        setIsDraggingMove(true);
      } else {
        onSelectSequin(null);
        setLoupePos((p) => ({ ...p, visible: false }));
      }
      return;
    }

    if (brush.tool === 'eyedropper') {
      // First check if tapping an existing sequin
      for (let i = sequins.length - 1; i >= 0; i--) {
        const s = sequins[i];
        const r = s.diameterMm / 2;
        if (Math.hypot(xMm - s.xMm, yMm - s.yMm) <= r) {
          onPickEyedropper({
            colorCode: s.colorCode ?? resolveSequinColorCode(s),
            colorHex: s.colorHex,
            colorName: s.colorName,
            series: s.series,
          });
          return;
        }
      }
      // Otherwise sample from reference image
      if (imageData && isInsideSheet(xMm, yMm)) {
        const sampled = sampleImageRgb(
          imageData,
          config.physicalWidthMm,
          config.physicalHeightMm,
          xMm,
          yMm,
          config.imageOffsetXMm,
          config.imageOffsetYMm,
          config.imageScale
        );
        if (sampled) {
          const hex = rgbToHex(sampled.r, sampled.g, sampled.b);
          onPickEyedropper({
            colorCode: undefined,
            colorHex: hex,
            colorName: `С фото ${hex}`,
          });
        }
      }
      return;
    }

    // Precision Row / Arc / Circle tool: 2-click or drag creation
    if (brush.tool === 'shape-arc') {
      if (shapeCreatingRef.current?.awaitingSecondClick) {
        const startA = shapeCreatingRef.current.a;
        const rawEnd = { xMm, yMm };
        const endB = e.shiftKey || shiftPressedRef.current ? snapPoint45Deg(startA, rawEnd) : rawEnd;
        shapeCreatingRef.current = null;
        if (Math.hypot(endB.xMm - startA.xMm, endB.yMm - startA.yMm) >= 1.2) {
          setPendingShapeDraft({
            kind: 'line',
            a: startA,
            m: midpointMm(startA, endB),
            b: endB,
            overlapPercent: brush.overlapPercent,
            reverseOrder: false,
          });
        }
        requestAnimationFrame(drawFrame);
        return;
      }

      if (activeShapeDraft) {
        // Keep active draft safe while clicking outside handles; user edits handles or presses Cancel/Enter
        return;
      }

      if (isInsideSheet(xMm, yMm)) {
        shapeCreatingRef.current = {
          a: { xMm, yMm },
          startClientX: e.clientX,
          startClientY: e.clientY,
          movedFar: false,
          awaitingSecondClick: false,
        };
        requestAnimationFrame(drawFrame);
      }
      return;
    }

    isDrawingRef.current = true;
    strokeTempSequinsRef.current = [];
    didEraseRef.current = false;

    if (brush.tool === 'stamp') {
      if (isInsideSheet(xMm, yMm)) {
        const seq = makeSequinAt(xMm, yMm, 0);
        onAddSequins([seq], brush.zOrder);
        onEndStroke();
      }
      isDrawingRef.current = false;
      return;
    }

    if (brush.tool === 'line') {
      smoothedCursorMmRef.current = { xMm, yMm };
      shiftAnchorMmRef.current = { xMm, yMm };
      shiftGuideRef.current = null;
      if (isInsideSheet(xMm, yMm)) {
        const seq = makeSequinAt(xMm, yMm, 0);
        strokeTempSequinsRef.current = [seq];
        lastPlacedMmRef.current = { xMm, yMm };
        onAddSequins([seq], brush.zOrder);
      } else {
        lastPlacedMmRef.current = null;
      }
      return;
    }

    if (brush.tool === 'mix-brush') {
      if (isInsideSheet(xMm, yMm)) {
        const cluster = packMixBrushCluster({
          cxMm: xMm,
          cyMm: yMm,
          brushRadiusMm: brush.mixBrushRadiusMm,
          existingSequins: sequins,
          allowedSizes: brush.mixSizes,
          overlapPercent: brush.overlapPercent,
          physicalWidthMm: config.physicalWidthMm,
          physicalHeightMm: config.physicalHeightMm,
          imageData,
          imageOffsetXMm: config.imageOffsetXMm,
          imageOffsetYMm: config.imageOffsetYMm,
          imageScale: config.imageScale,
          autoColorMode: brush.autoColorMode,
          activeSeries: brush.series,
          activeColorCode: brush.colorCode,
          activeColorHex: brush.colorHex,
          activeColorName: brush.colorName,
          colorOpacity: brush.colorOpacity,
        });
        if (cluster.length > 0) {
          strokeTempSequinsRef.current.push(...cluster);
          onAddSequins(cluster, brush.zOrder);
        }
        lastPlacedMmRef.current = { xMm, yMm };
      }
      return;
    }

    if (brush.tool === 'mix-lasso' || brush.tool === 'ai-region' || brush.tool === 'align-lasso') {
      if (brush.tool === 'ai-region') {
        setPendingAiRegion(null);
      }
      if (brush.tool === 'align-lasso') {
        setPendingAlignDraft(null);
      }
      lassoPointsRef.current = [{ xMm, yMm }];
      requestAnimationFrame(drawFrame);
      return;
    }

    if (brush.tool === 'eraser') {
      onEraseAt(xMm, yMm, eraserRadiusMm, false);
      didEraseRef.current = true;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (metaPressed && !e.metaKey) setMetaPressed(false);
    if (altPressed && !e.altKey) setAltPressed(false);
    if (e.shiftKey !== shiftPressedRef.current) {
      shiftPressedRef.current = e.shiftKey;
      setShiftPressed(e.shiftKey);
      if (!e.shiftKey) {
        shiftGuideRef.current = null;
      } else if (isDrawingRef.current && brush.tool === 'line' && lastPlacedMmRef.current) {
        shiftAnchorMmRef.current = lastPlacedMmRef.current;
      }
    }
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    const nextCursorMm = screenToMm(e.clientX, e.clientY);
    cursorMmRef.current = nextCursorMm;

    if (!draggingHandleRef.current && !isDrawingRef.current && (activeShapeDraft || activeAlignDraft)) {
      const hit = hitTestDraftHandle(e.clientX, e.clientY, e.pointerType);
      hoveredHandleRef.current =
        hit && !hit.onPathPoint
          ? { handle: hit.handle, bendIndex: hit.bendIndex }
          : null;
      hoveredCurvePointRef.current = hit?.onPathPoint
        ? { ...hit.onPathPoint, isAdd: hit.isAddBend }
        : null;
      const nextHover = Boolean(hit);
      if (nextHover !== isHoveringDraftControlRef.current) {
        isHoveringDraftControlRef.current = nextHover;
        setIsHoveringDraftControl(nextHover);
      }
    } else {
      if (!draggingHandleRef.current) {
        if (hoveredHandleRef.current !== null) hoveredHandleRef.current = null;
        if (hoveredCurvePointRef.current !== null) hoveredCurvePointRef.current = null;
      }
      if (isHoveringDraftControlRef.current) {
        isHoveringDraftControlRef.current = false;
        setIsHoveringDraftControl(false);
      }
    }

    requestAnimationFrame(drawFrame);

    if ((isEraserActive || isPlacementPreviewActive) && activePointersRef.current.size <= 1) {
      setHoverMm(nextCursorMm);
    } else if (hoverMm !== null) {
      setHoverMm(null);
    }

    // Pinch-to-zoom & 2-finger pan
    if (activePointersRef.current.size === 2 && pinchStateRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      const dist = Math.hypot(dx, dy);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;

      const rect = containerRef.current?.getBoundingClientRect();
      if (rect && pinchStateRef.current.lastDist > 0) {
        const scaleFactor = dist / pinchStateRef.current.lastDist;
        const localMidX = midX - rect.left;
        const localMidY = midY - rect.top;
        const panDx = midX - pinchStateRef.current.lastMidX;
        const panDy = midY - pinchStateRef.current.lastMidY;

        setView((prev) => {
          const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev.zoom * scaleFactor));
          const ratio = nextZoom / prev.zoom;
          const rawPanX = localMidX - (localMidX - prev.panX) * ratio + panDx;
          const rawPanY = localMidY - (localMidY - prev.panY) * ratio + panDy;
          const clamped = clampPanToViewport(
            rawPanX,
            rawPanY,
            nextZoom,
            rect.width,
            rect.height
          );
          return { zoom: nextZoom, ...clamped };
        });
      }

      pinchStateRef.current = { lastDist: dist, lastMidX: midX, lastMidY: midY };
      return;
    }

    if (isPanningRef.current) {
      const dx = e.clientX - lastPanPosRef.current.x;
      const dy = e.clientY - lastPanPosRef.current.y;
      lastPanPosRef.current = { x: e.clientX, y: e.clientY };
      const rect = containerRef.current?.getBoundingClientRect();
      setView((prev) => {
        const rawX = prev.panX + dx;
        const rawY = prev.panY + dy;
        if (!rect) return { ...prev, panX: rawX, panY: rawY };
        const clamped = clampPanToViewport(
          rawX,
          rawY,
          prev.zoom,
          rect.width,
          rect.height
        );
        return { ...prev, ...clamped };
      });
      return;
    }

    if (isMovingImageRef.current) {
      const pxPerMm = getBasePxPerMm() * zoom;
      const dxMm = (e.clientX - moveImageStartRef.current.clientX) / pxPerMm;
      const dyMm = (e.clientY - moveImageStartRef.current.clientY) / pxPerMm;
      const nextOffsetX =
        Math.round((moveImageStartRef.current.offsetXMm + dxMm) * 10) / 10;
      const nextOffsetY =
        Math.round((moveImageStartRef.current.offsetYMm + dyMm) * 10) / 10;
      if (
        nextOffsetX !== moveImageStartRef.current.offsetXMm ||
        nextOffsetY !== moveImageStartRef.current.offsetYMm
      ) {
        didMoveImageRef.current = true;
      }
      onChangeConfig({
        imageOffsetXMm: nextOffsetX,
        imageOffsetYMm: nextOffsetY,
      });
      return;
    }

    if (photoSampleDragRef.current) {
      const { handle, pointerType } = photoSampleDragRef.current;
      const pt = nextCursorMm;
      setPhotoSamplePts((prev) => {
        if (!prev) return { p1: pt, p2: pt };
        if (handle === 'p1') return { p1: pt, p2: prev.p2 };
        return { p1: prev.p1, p2: pt };
      });
      const rect = containerRef.current?.getBoundingClientRect();
      if (pointerType === 'touch' && rect) {
        setLoupePos({
          visible: true,
          screenX: e.clientX - rect.left,
          screenY: e.clientY - rect.top,
          xMm: pt.xMm,
          yMm: pt.yMm,
        });
      }
      return;
    }

    // Dragging handle on active Shape or Auto-Align draft
    if (draggingHandleRef.current) {
      const { mode, handle, bendIndex, pointerType, promoteToCurve } = draggingHandleRef.current;
      const rawPt = nextCursorMm;
      const useShift = e.shiftKey || shiftPressedRef.current;

      const updateHandles = <
        T extends {
          kind: ShapeKind;
          a: PointMm;
          m: PointMm;
          b: PointMm;
          bends?: CurveBendPoint[];
          hasManualBend?: boolean;
        }
      >(
        prev: T | null
      ): T | null => {
        if (!prev) return null;
        if (prev.kind === 'circle') {
          if (handle === 'a') {
            const dx = rawPt.xMm - prev.a.xMm;
            const dy = rawPt.yMm - prev.a.yMm;
            const nextA = rawPt;
            const nextB = { xMm: prev.b.xMm + dx, yMm: prev.b.yMm + dy };
            return { ...prev, a: nextA, m: midpointMm(nextA, nextB), b: nextB };
          }
          const nextB = rawPt;
          return { ...prev, b: nextB, m: midpointMm(prev.a, nextB) };
        }

        if (handle === 'm') {
          const nextKind: ShapeKind =
            prev.kind === 'line'
              ? promoteToCurve
                ? 'curve'
                : 'arc'
              : prev.kind;
          if (nextKind === 'curve') {
            const currentBends = getCurveBends(prev).map((bp) => ({ ...bp }));
            const idx = Math.max(0, Math.min(currentBends.length - 1, bendIndex ?? 0));
            currentBends[idx] = {
              ...currentBends[idx],
              xMm: rawPt.xMm,
              yMm: rawPt.yMm,
            };
            return {
              ...prev,
              kind: 'curve',
              m: { xMm: currentBends[0].xMm, yMm: currentBends[0].yMm },
              bends: currentBends,
              hasManualBend: true,
            };
          }
          return { ...prev, kind: nextKind, m: rawPt, hasManualBend: true };
        }

        if (handle === 'a') {
          const nextA = useShift && prev.kind === 'line' ? snapPoint45Deg(prev.b, rawPt) : rawPt;
          return {
            ...prev,
            a: nextA,
            m: prev.kind === 'line' ? midpointMm(nextA, prev.b) : prev.m,
          };
        }

        const nextB = useShift && prev.kind === 'line' ? snapPoint45Deg(prev.a, rawPt) : rawPt;
        return {
          ...prev,
          b: nextB,
          m: prev.kind === 'line' ? midpointMm(prev.a, nextB) : prev.m,
        };
      };

      if (mode === 'shape') {
        setPendingShapeDraft((prev) => updateHandles(prev));
      } else {
        setPendingAlignDraft((prev) => {
          const next = updateHandles(prev);
          if (!next) return null;
          return {
            ...next,
            hasManualEdit: true,
            overlapPercent: estimateOverlapFromAlignDraft(next, sequinsById),
          };
        });
      }

      const rect = containerRef.current?.getBoundingClientRect();
      if (pointerType === 'touch' && rect) {
        setLoupePos({
          visible: true,
          screenX: e.clientX - rect.left,
          screenY: e.clientY - rect.top,
          xMm: rawPt.xMm,
          yMm: rawPt.yMm,
        });
      }
      return;
    }

    if (draggingDuplicateRef.current) {
      const { startCursorMm, startOffsetXMm, startOffsetYMm, pointerType } =
        draggingDuplicateRef.current;
      let dx = nextCursorMm.xMm - startCursorMm.xMm;
      let dy = nextCursorMm.yMm - startCursorMm.yMm;
      if (e.shiftKey || shiftPressedRef.current) {
        const snapped = snapPoint45Deg({ xMm: 0, yMm: 0 }, { xMm: dx, yMm: dy });
        dx = snapped.xMm;
        dy = snapped.yMm;
      }
      setPendingDuplicateDraft((prev) =>
        prev
          ? {
              ...prev,
              offsetXMm: Math.round((startOffsetXMm + dx) * 100) / 100,
              offsetYMm: Math.round((startOffsetYMm + dy) * 100) / 100,
            }
          : null
      );

      const rect = containerRef.current?.getBoundingClientRect();
      if (pointerType === 'touch' && rect) {
        setLoupePos({
          visible: true,
          screenX: e.clientX - rect.left,
          screenY: e.clientY - rect.top,
          xMm: nextCursorMm.xMm,
          yMm: nextCursorMm.yMm,
        });
      }
      return;
    }

    if (draggingSequinRef.current) {
      const { xMm, yMm } = nextCursorMm;
      const nextX = Math.max(
        0,
        Math.min(config.physicalWidthMm, xMm + draggingSequinRef.current.grabOffsetXMm)
      );
      const nextY = Math.max(
        0,
        Math.min(config.physicalHeightMm, yMm + draggingSequinRef.current.grabOffsetYMm)
      );
      draggingSequinRef.current.didMove = true;
      onMoveSequin(draggingSequinRef.current.id, nextX, nextY);

      const rect = containerRef.current?.getBoundingClientRect();
      if (e.pointerType === 'touch' && rect) {
        setLoupePos({
          visible: true,
          screenX: e.clientX - rect.left,
          screenY: e.clientY - rect.top,
          xMm: nextX,
          yMm: nextY,
        });
      }
      return;
    }

    if (brush.tool === 'shape-arc' && shapeCreatingRef.current) {
      const st = shapeCreatingRef.current;
      if (
        !st.movedFar &&
        Math.hypot(e.clientX - st.startClientX, e.clientY - st.startClientY) >= 6
      ) {
        st.movedFar = true;
      }
      const rect = containerRef.current?.getBoundingClientRect();
      if (e.pointerType === 'touch' && rect) {
        setLoupePos({
          visible: true,
          screenX: e.clientX - rect.left,
          screenY: e.clientY - rect.top,
          xMm: nextCursorMm.xMm,
          yMm: nextCursorMm.yMm,
        });
      }
      return;
    }

    if (!isDrawingRef.current) return;

    const { xMm, yMm } = nextCursorMm;
    const rect = containerRef.current?.getBoundingClientRect();
    if (e.pointerType === 'touch' && rect) {
      setLoupePos({
        visible: true,
        screenX: e.clientX - rect.left,
        screenY: e.clientY - rect.top,
        xMm,
        yMm,
      });
    }

    if (brush.tool === 'line') {
      const stepMm = Math.max(0.5, brush.diameterMm * (1 - brush.overlapPercent / 100));
      const isShift = e.shiftKey || shiftPressedRef.current;

      let targetX = xMm;
      let targetY = yMm;

      if (isShift) {
        const anchor =
          shiftAnchorMmRef.current ?? lastPlacedMmRef.current ?? { xMm, yMm };
        shiftAnchorMmRef.current = anchor;
        const snapped = snapPoint45Deg(anchor, { xMm, yMm });
        shiftGuideRef.current = { from: anchor, to: snapped };
        smoothedCursorMmRef.current = snapped;
        targetX = snapped.xMm;
        targetY = snapped.yMm;
      } else {
        shiftGuideRef.current = null;
        const smoothingPct = Math.max(0, Math.min(100, brush.lineSmoothing ?? 45));
        const alpha = 1 - (smoothingPct / 100) * 0.82;
        const prevSm = smoothedCursorMmRef.current ?? { xMm, yMm };
        const smX = prevSm.xMm + alpha * (xMm - prevSm.xMm);
        const smY = prevSm.yMm + alpha * (yMm - prevSm.yMm);
        smoothedCursorMmRef.current = { xMm: smX, yMm: smY };
        targetX = smX;
        targetY = smY;
      }

      if (!lastPlacedMmRef.current) {
        if (isInsideSheet(targetX, targetY)) {
          const seq = makeSequinAt(targetX, targetY, 0);
          strokeTempSequinsRef.current.push(seq);
          lastPlacedMmRef.current = { xMm: targetX, yMm: targetY };
          onAddSequins([seq], brush.zOrder);
        }
        return;
      }

      let curX = lastPlacedMmRef.current.xMm;
      let curY = lastPlacedMmRef.current.yMm;
      const dx = targetX - curX;
      const dy = targetY - curY;
      const dist = Math.hypot(dx, dy);

      if (dist >= stepMm) {
        const angle = Math.atan2(dy, dx);
        const ux = dx / dist;
        const uy = dy / dist;
        let remaining = dist;
        const batch: SequinItem[] = [];

        while (remaining >= stepMm) {
          curX += ux * stepMm;
          curY += uy * stepMm;
          remaining -= stepMm;
          if (isInsideSheet(curX, curY)) {
            batch.push(makeSequinAt(curX, curY, angle));
          }
        }

        lastPlacedMmRef.current = { xMm: curX, yMm: curY };
        if (batch.length > 0) {
          strokeTempSequinsRef.current.push(...batch);
          onAddSequins(batch, brush.zOrder);
        }
      }
      return;
    }

    if (brush.tool === 'mix-brush') {
      const last = lastPlacedMmRef.current;
      const minMove = Math.max(2, brush.mixBrushRadiusMm * 0.45);
      if (!last || Math.hypot(xMm - last.xMm, yMm - last.yMm) >= minMove) {
        if (isInsideSheet(xMm, yMm)) {
          const cluster = packMixBrushCluster({
            cxMm: xMm,
            cyMm: yMm,
            brushRadiusMm: brush.mixBrushRadiusMm,
            existingSequins: sequins,
            allowedSizes: brush.mixSizes,
            overlapPercent: brush.overlapPercent,
            physicalWidthMm: config.physicalWidthMm,
            physicalHeightMm: config.physicalHeightMm,
            imageData,
            imageOffsetXMm: config.imageOffsetXMm,
            imageOffsetYMm: config.imageOffsetYMm,
            imageScale: config.imageScale,
            autoColorMode: brush.autoColorMode,
            activeSeries: brush.series,
            activeColorCode: brush.colorCode,
            activeColorHex: brush.colorHex,
            activeColorName: brush.colorName,
            colorOpacity: brush.colorOpacity,
          });
          if (cluster.length > 0) {
            strokeTempSequinsRef.current.push(...cluster);
            onAddSequins(cluster, brush.zOrder);
          }
          lastPlacedMmRef.current = { xMm, yMm };
        }
      }
      return;
    }

    if (
      brush.tool === 'mix-lasso' ||
      brush.tool === 'ai-region' ||
      brush.tool === 'align-lasso'
    ) {
      const pts = lassoPointsRef.current;
      const prev = pts[pts.length - 1];
      if (!prev || Math.hypot(xMm - prev.xMm, yMm - prev.yMm) >= 1.5) {
        pts.push({ xMm, yMm });
        requestAnimationFrame(drawFrame);
      }
      return;
    }

    if (brush.tool === 'eraser') {
      onEraseAt(xMm, yMm, eraserRadiusMm, false);
      didEraseRef.current = true;
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStateRef.current = null;
    }

    if (isPanningRef.current) {
      isPanningRef.current = false;
      setIsDraggingMove(false);
      return;
    }

    if (isMovingImageRef.current) {
      isMovingImageRef.current = false;
      setIsDraggingMove(false);
      if (didMoveImageRef.current) {
        didMoveImageRef.current = false;
        onEndStroke();
      }
      return;
    }

    if (draggingHandleRef.current) {
      draggingHandleRef.current = null;
      setIsDraggingMove(false);
      setLoupePos((p) => ({ ...p, visible: false }));
      return;
    }

    if (draggingDuplicateRef.current) {
      draggingDuplicateRef.current = null;
      setIsDraggingMove(false);
      setLoupePos((p) => ({ ...p, visible: false }));
      return;
    }

    if (photoSampleDragRef.current) {
      photoSampleDragRef.current = null;
      setIsDraggingMove(false);
      setLoupePos((p) => ({ ...p, visible: false }));
      setPhotoSamplePts((prev) => {
        if (!prev) return null;
        if (Math.hypot(prev.p2.xMm - prev.p1.xMm, prev.p2.yMm - prev.p1.yMm) < 0.25) {
          return null;
        }
        return prev;
      });
      return;
    }

    if (draggingSequinRef.current) {
      const { didMove } = draggingSequinRef.current;
      draggingSequinRef.current = null;
      setIsDraggingMove(false);
      setLoupePos((p) => ({ ...p, visible: false }));
      if (didMove) {
        onEndStroke();
      }
      return;
    }

    setLoupePos((p) => ({ ...p, visible: false }));

    if (brush.tool === 'shape-arc' && shapeCreatingRef.current) {
      const st = shapeCreatingRef.current;
      if (e.type === 'pointercancel') {
        shapeCreatingRef.current = null;
        requestAnimationFrame(drawFrame);
        return;
      }
      if (st.movedFar) {
        const rawEnd = screenToMm(e.clientX, e.clientY);
        const endPt =
          e.shiftKey || shiftPressedRef.current ? snapPoint45Deg(st.a, rawEnd) : rawEnd;
        shapeCreatingRef.current = null;
        if (Math.hypot(endPt.xMm - st.a.xMm, endPt.yMm - st.a.yMm) >= 1.2) {
          setPendingShapeDraft({
            kind: 'line',
            a: st.a,
            m: midpointMm(st.a, endPt),
            b: endPt,
            overlapPercent: brush.overlapPercent,
            reverseOrder: false,
          });
        }
        requestAnimationFrame(drawFrame);
      } else if (!st.awaitingSecondClick) {
        st.awaitingSecondClick = true;
      }
      return;
    }

    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    shiftGuideRef.current = null;
    smoothedCursorMmRef.current = null;
    shiftAnchorMmRef.current = null;

    if (brush.tool === 'mix-lasso') {
      const pts = lassoPointsRef.current;
      lassoPointsRef.current = [];
      if (pts.length >= 3) {
        const packed = packMixPolygon({
          polygon: pts,
          existingSequins: sequins,
          allowedSizes: brush.mixSizes,
          overlapPercent: brush.overlapPercent,
          physicalWidthMm: config.physicalWidthMm,
          physicalHeightMm: config.physicalHeightMm,
          imageData,
          imageOffsetXMm: config.imageOffsetXMm,
          imageOffsetYMm: config.imageOffsetYMm,
          imageScale: config.imageScale,
          autoColorMode: brush.autoColorMode,
          activeSeries: brush.series,
          activeColorCode: brush.colorCode,
          activeColorHex: brush.colorHex,
          activeColorName: brush.colorName,
          colorOpacity: brush.colorOpacity,
        });
        if (packed.length > 0) {
          onAddSequins(packed, brush.zOrder);
          onEndStroke();
        }
      }
      requestAnimationFrame(drawFrame);
      return;
    }

    if (brush.tool === 'align-lasso') {
      const pts = lassoPointsRef.current;
      lassoPointsRef.current = [];
      if (pts.length >= 3) {
        const captured = sequins.filter((s) =>
          isPointInOrNearPolygon(s.xMm, s.yMm, pts, Math.max(0.35, s.diameterMm * 0.25))
        );
        if ((brush.alignSubMode ?? 'align') === 'duplicate') {
          if (captured.length === 0) {
            showCanvasNotice('Обведите минимум 1 пайетку для копирования');
          } else {
            const draft = createDuplicateDraftFromSequins(
              captured,
              config.physicalWidthMm,
              config.physicalHeightMm
            );
            if (draft) {
              setPendingDuplicateDraft(draft);
            }
          }
        } else if (captured.length < 2) {
          showCanvasNotice('Обведите минимум 2 пайетки для выравнивания');
        } else {
          const fitted = fitBestGeometryForSequins(captured);
          if (fitted) {
            setPendingAlignDraft(fitted);
          }
        }
      }
      requestAnimationFrame(drawFrame);
      return;
    }

    if (brush.tool === 'ai-region') {
      const pts = lassoPointsRef.current;
      lassoPointsRef.current = [];
      if (pts.length >= 3) {
        setPendingAiRegion(pts);
        setRegionOverlap(brush.overlapPercent);
      }
      requestAnimationFrame(drawFrame);
      return;
    }

    if (strokeTempSequinsRef.current.length > 0 || didEraseRef.current) {
      onEndStroke();
    }
    strokeTempSequinsRef.current = [];
    lastPlacedMmRef.current = null;
    didEraseRef.current = false;
  };

  // Non-passive wheel listener: Command/Space/pan-mode pans smoothly on trackpad, otherwise zooms
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;

      if (
        e.metaKey ||
        metaPressed ||
        spacePressed ||
        interactionMode === 'pan-canvas'
      ) {
        setView((prev) => {
          const clamped = clampPanToViewport(
            prev.panX - e.deltaX,
            prev.panY - e.deltaY,
            prev.zoom,
            rect.width,
            rect.height
          );
          return { ...prev, ...clamped };
        });
        return;
      }

      if (e.deltaY === 0) return;
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 16;
      else if (e.deltaMode === 2) dy *= 100;
      const clampedDy = Math.max(-80, Math.min(80, dy));
      const sensitivity = e.ctrlKey ? 0.0045 : 0.0012;
      const factor = Math.exp(-clampedDy * sensitivity);

      setView((prev) => {
        const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev.zoom * factor));
        const ratio = nextZoom / prev.zoom;
        const rawPanX = sx - (sx - prev.panX) * ratio;
        const rawPanY = sy - (sy - prev.panY) * ratio;
        const clamped = clampPanToViewport(
          rawPanX,
          rawPanY,
          nextZoom,
          rect.width,
          rect.height
        );
        return { zoom: nextZoom, ...clamped };
      });
    };

    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [clampPanToViewport, interactionMode, metaPressed, spacePressed]);

  const commitZoomInput = () => {
    const parsed = parseFloat(zoomInputVal.replace(',', '.'));
    if (!Number.isNaN(parsed) && parsed > 0) {
      applyZoomFactor(parsed / 100);
    }
    setZoomEditing(false);
  };

  const openZoomEditor = () => {
    setZoomInputVal(String(Math.round(zoom * 100)));
    setZoomEditing(true);
    setTimeout(() => {
      zoomInputRef.current?.focus();
      zoomInputRef.current?.select();
    }, 0);
  };

  const loupeLeft = loupePos.screenX - 56;
  const loupeTop = Math.max(12, loupePos.screenY - 138);

  return (
    <div
      ref={containerRef}
      className="relative flex-1 h-full w-full overflow-hidden bg-[#111318] select-none"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onPointerLeave={() => {
          setHoverMm(null);
          cursorMmRef.current = null;
          hoveredCurvePointRef.current = null;
          if (isHoveringDraftControlRef.current) {
            isHoveringDraftControlRef.current = false;
            setIsHoveringDraftControl(false);
          }
          requestAnimationFrame(drawFrame);
        }}
        className={`block w-full h-full touch-none ${
          isDraggingMove
            ? 'cursor-grabbing'
            : spacePressed || metaPressed || interactionMode === 'pan-canvas' || interactionMode === 'move-image'
            ? 'cursor-grab'
            : interactionMode === 'calibrate-photo'
            ? 'cursor-crosshair'
            : altPressed || brush.tool === 'select-move' || isHoveringDraftControl
            ? 'cursor-pointer'
            : brush.tool === 'eyedropper' || isEraserActive || isPlacementPreviewActive
            ? 'cursor-crosshair'
            : 'cursor-cell'
        }`}
      />

      {/* Top compact HUD: mode switch (Draw / Eraser / Pan Canvas / Move Image) + zoom controls */}
      <div className="pointer-events-none absolute top-3 left-10 right-3 flex flex-wrap items-center justify-between gap-2">
        <div
          className={`pointer-events-auto flex items-center gap-2 rounded-lg backdrop-blur-md border px-2.5 py-1 text-xs transition-colors ${
            isEraserActive
              ? 'bg-rose-950/90 border-rose-400/60 text-rose-100'
              : 'bg-[#181B22]/90 border-white/10 text-[#CBD2DE]'
          }`}
        >
          {isEraserActive ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-rose-300 px-1">
              <Eraser className="w-3.5 h-3.5" />
              <span>Ластик</span>
            </span>
          ) : (
            <span className="font-mono tabular-nums text-[#F4F5F7] px-1">
              {Math.round(config.physicalWidthMm)} × {Math.round(config.physicalHeightMm)} мм
            </span>
          )}
          <button
            type="button"
            onClick={() => setPreviewEnabled((v) => !v)}
            title="Пунктирный предпросмотр места пайетки (клавиша A)"
            aria-pressed={previewEnabled}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              previewEnabled
                ? 'bg-[#E2B86B]/20 text-[#E2B86B] border border-[#E2B86B]/55'
                : 'bg-white/5 text-[#9AA3B2] hover:text-white hover:bg-white/10 border border-transparent'
            }`}
          >
            <CircleDashed className="w-3 h-3" />
            <span>Прицел (A)</span>
          </button>
          <button
            type="button"
            disabled={!refImage}
            onClick={() => setOriginalPinned((v) => !v)}
            title="Показать оригинал без пайеток (клик — переключить, удержание клавиши O — быстрый просмотр)"
            aria-pressed={isShowingOriginal}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
              isShowingOriginal
                ? 'bg-[#E2B86B]/20 text-[#E2B86B] border border-[#E2B86B]/55'
                : 'bg-white/5 text-[#9AA3B2] hover:text-white hover:bg-white/10 border border-transparent'
            }`}
          >
            <Eye className="w-3 h-3" />
            <span>Оригинал (O)</span>
          </button>
        </div>

        {/* Quick interaction mode switcher: Edit vs Eraser vs Pan vs Move Photo */}
        <div className="pointer-events-auto flex items-center gap-1 rounded-lg bg-[#181B22]/95 backdrop-blur-md border border-white/15 p-1 shadow-lg">
          <button
            type="button"
            onClick={onActivateDrawMode}
            title="Режим редактирования и выкладки пайеток (клавиша S)"
            className={`min-h-[34px] px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              interactionMode === 'draw' && brush.tool !== 'eraser'
                ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                : 'text-[#CBD2DE] hover:text-white hover:bg-white/10'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Выкладка (S)</span>
          </button>
          <button
            type="button"
            onClick={onToggleEraser}
            title="Ластик (клавиша D): быстрое удаление наложенных пайеток"
            aria-pressed={interactionMode === 'draw' && brush.tool === 'eraser'}
            className={`min-h-[34px] px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              interactionMode === 'draw' && brush.tool === 'eraser'
                ? 'bg-rose-500 text-white font-semibold'
                : 'text-[#CBD2DE] hover:text-white hover:bg-white/10'
            }`}
          >
            <Eraser className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Ластик (D)</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeInteractionMode(
                interactionMode === 'pan-canvas' ? 'draw' : 'pan-canvas'
              )
            }
            title="Рука (клавиша H, либо удерживайте ⌘ Command / Пробел): двигайте экран трекпадом или перетаскиванием"
            className={`min-h-[34px] px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              interactionMode === 'pan-canvas' || metaPressed || spacePressed
                ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                : 'text-[#CBD2DE] hover:text-white hover:bg-white/10'
            }`}
          >
            <Hand className="w-3.5 h-3.5" />
            <span>Двигать экран (H)</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeInteractionMode(
                interactionMode === 'move-image' ? 'draw' : 'move-image'
              )
            }
            title="Перемещать и масштабировать загруженное фото внутри макета (клавиша F)"
            className={`min-h-[34px] px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              interactionMode === 'move-image'
                ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                : 'text-[#CBD2DE] hover:text-white hover:bg-white/10'
            }`}
          >
            <Move className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Двигать фото (F)</span>
          </button>
        </div>

        <div
          title="Масштаб (удерживайте ⌥ Option и нажимайте ↑ / ↓)"
          className={`pointer-events-auto flex items-center gap-1 rounded-lg backdrop-blur-md border p-1 transition-colors ${
            altPressed
              ? 'bg-[#181B22]/95 border-[#E2B86B] ring-1 ring-[#E2B86B]/40'
              : 'bg-[#181B22]/90 border-white/10'
          }`}
        >
          <button
            type="button"
            onClick={() => stepZoomByPercent(-5)}
            aria-label="Уменьшить масштаб на 5%"
            title="Уменьшить на 5% (⌥ Option + ↓)"
            className="min-h-[34px] min-w-[34px] rounded-md flex items-center justify-center text-[#CBD2DE] hover:bg-white/10 transition-colors"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <div className="relative">
            {zoomEditing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitZoomInput();
                }}
                className="flex items-center bg-[#222630] border border-[#E2B86B]/70 rounded-md px-1.5 h-[34px]"
              >
                <input
                  ref={zoomInputRef}
                  type="number"
                  inputMode="numeric"
                  min={25}
                  max={1200}
                  step={1}
                  value={zoomInputVal}
                  onChange={(e) => setZoomInputVal(e.target.value)}
                  onBlur={commitZoomInput}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      setZoomEditing(false);
                    }
                  }}
                  aria-label="Точный масштаб в процентах"
                  className="w-12 bg-transparent font-mono tabular-nums text-xs text-white text-center focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <span className="text-[11px] font-mono text-[#9AA3B2]">%</span>
              </form>
            ) : (
              <button
                type="button"
                onClick={openZoomEditor}
                title="Нажмите, чтобы ввести точный зум с шагом 1% (или ⌥ Option + ↑ / ↓)"
                className={`min-h-[34px] px-2 rounded-md font-mono tabular-nums text-xs hover:bg-white/10 hover:text-[#E2B86B] transition-colors min-w-[54px] text-center ${
                  altPressed ? 'text-[#E2B86B] font-semibold' : 'text-[#E6E9EF]'
                }`}
              >
                {Math.round(zoom * 100)}%
              </button>
            )}

            {zoomEditing && (
              <div className="absolute right-0 top-full mt-1.5 z-40 rounded-lg bg-[#181B22] border border-white/15 shadow-xl p-1.5 grid grid-cols-3 gap-1 w-44">
                {[50, 100, 150, 200, 300, 500].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyZoomFactor(pct / 100);
                      setZoomEditing(false);
                    }}
                    className={`min-h-[30px] rounded text-[11px] font-mono tabular-nums transition-colors ${
                      Math.round(zoom * 100) === pct
                        ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                        : 'bg-[#222630] text-[#CBD2DE] hover:bg-[#2C3240] hover:text-white'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => stepZoomByPercent(5)}
            aria-label="Увеличить масштаб на 5%"
            title="Увеличить на 5% (⌥ Option + ↑)"
            className="min-h-[34px] min-w-[34px] rounded-md flex items-center justify-center text-[#CBD2DE] hover:bg-white/10 transition-colors"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={resetToRealScale}
            title={`Реальный размер 1:1 (сейчас ${calibratedPxPerMm.toFixed(2)} px/мм)`}
            aria-label="Реальный размер 1:1"
            className={`min-h-[34px] px-2 rounded-md font-mono text-[11px] font-semibold transition-colors whitespace-nowrap ${
              Math.round(zoom * 100) === 100
                ? 'bg-[#E2B86B]/20 text-[#E2B86B] border border-[#E2B86B]/50'
                : 'text-[#CBD2DE] hover:bg-white/10 hover:text-white'
            }`}
          >
            1:1
          </button>
          <button
            type="button"
            onClick={() => setCalibrationOpen(true)}
            title={`Калибровка масштаба экрана (${calibratedPxPerMm.toFixed(2)} px/мм)`}
            aria-label="Калибровка масштаба экрана 1:1"
            className={`min-h-[34px] px-2 rounded-md flex items-center gap-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              Math.abs(calibratedPxPerMm - CSS_PX_PER_MM) > 0.02
                ? 'bg-[#E2B86B]/15 text-[#E2B86B] border border-[#E2B86B]/35 hover:bg-[#E2B86B]/25'
                : 'text-[#CBD2DE] hover:bg-white/10 hover:text-white'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Калибровка</span>
          </button>
          <button
            type="button"
            onClick={fitToViewport}
            title="Вписать макет в экран"
            aria-label="Вписать макет в экран"
            className="min-h-[34px] min-w-[34px] rounded-md flex items-center justify-center text-[#CBD2DE] hover:bg-white/10 transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Inline notice banner (Shift lock, calibration guide, or lasso hint) */}
      {(canvasNotice ||
        interactionMode === 'calibrate-photo' ||
        (shiftPressed && brush.tool === 'line' && interactionMode === 'draw')) && (
        <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-20 rounded-lg bg-[#181B22]/95 border border-[#E2B86B]/50 px-3 py-1.5 text-xs text-[#E2B86B] shadow-lg backdrop-blur-md whitespace-nowrap">
          {canvasNotice ??
            (interactionMode === 'calibrate-photo'
              ? 'Протяните диаметр по краям одной пайетки на фото — подгоним масштаб до 4 мм'
              : 'Shift: ровная линия (0° / 45° / 90°)')}
        </div>
      )}

      {/* Bottom floating inspector for the selected sequin */}
      {(() => {
        if (activeShapeDraft || activeAlignDraft || activeDuplicateDraft) return null;
        const activeSequin =
          selectedSequinId && interactionMode === 'draw'
            ? sequins.find((s) => s.id === selectedSequinId)
            : null;
        if (!activeSequin) return null;
        const isColorPickerOpen = sequinColorPicker?.sequinId === activeSequin.id;
        const activePickerSeries: Exclude<SequinSeries, 'custom'> =
          sequinColorPicker?.sequinId === activeSequin.id
            ? sequinColorPicker.series
            : activeSequin.series !== 'custom'
              ? activeSequin.series
              : 'metallizzati';
        const activeColorCode = resolveSequinColorCode(activeSequin);
        const activeColorLabel = formatSequinColorLabel(
          activeSequin.colorName,
          activeColorCode
        );
        const availableSeriesColors = SEQUIN_PALETTES[activePickerSeries];
        return (
          <div className="pointer-events-auto absolute bottom-8 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2 rounded-xl bg-[#181B22]/95 backdrop-blur-md border border-[#E2B86B]/45 px-3 py-2 shadow-2xl max-w-[94%]">
            <div className="relative flex items-center pr-1">
              <button
                type="button"
                onClick={() => {
                  setHoveredReplaceColorName(null);
                  setSequinColorPicker((prev) =>
                    prev?.sequinId === activeSequin.id
                      ? null
                      : {
                          sequinId: activeSequin.id,
                          series:
                            activeSequin.series !== 'custom'
                              ? activeSequin.series
                              : 'metallizzati',
                        }
                  );
                }}
                aria-expanded={isColorPickerOpen}
                title={`Заменить цвет: ${activeColorLabel}`}
                className={`min-h-[30px] px-2 py-1 rounded-lg flex items-center gap-2 text-xs transition-colors border ${
                  isColorPickerOpen
                    ? 'bg-[#222630] border-[#E2B86B]/60 text-white'
                    : 'bg-white/5 hover:bg-white/10 border-transparent text-[#F4F5F7]'
                }`}
              >
                <span
                  className="w-4 h-4 rounded-full border border-white/30 shrink-0"
                  style={{
                    background: getSwatchBackground(
                      activeSequin.colorHex,
                      activeSequin.series
                    ),
                  }}
                />
                <span className="font-medium truncate max-w-[165px]">
                  {activeColorLabel}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#E2B86B] shrink-0 transition-transform ${
                    isColorPickerOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isColorPickerOpen && (
                <div className="absolute bottom-full left-0 mb-2 z-30 w-[296px] max-w-[92vw] rounded-xl bg-[#181B22]/98 backdrop-blur-md border border-[#E2B86B]/45 p-2.5 shadow-2xl space-y-2">
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="grid grid-cols-3 gap-1 flex-1 bg-[#12151B] p-0.5 rounded-lg">
                      {(['opaline', 'satinati', 'metallizzati'] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => {
                            setHoveredReplaceColorName(null);
                            setSequinColorPicker({
                              sequinId: activeSequin.id,
                              series: s,
                            });
                          }}
                          className={`py-1 px-1.5 rounded-md text-[10px] font-medium transition-colors truncate ${
                            activePickerSeries === s
                              ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                              : 'text-[#9AA3B2] hover:text-white'
                          }`}
                        >
                          {SERIES_INFO[s].label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      aria-label="Закрыть палитру"
                      onClick={() => setSequinColorPicker(null)}
                      className="w-6 h-6 rounded-md flex items-center justify-center text-[#9AA3B2] hover:text-white hover:bg-white/10 shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-5 gap-1.5 max-h-[240px] overflow-y-auto pr-0.5">
                    {availableSeriesColors.map((col) => {
                      const isCurrent =
                        activeSequin.series === col.series &&
                        (activeColorCode
                          ? activeColorCode === col.code
                          : activeSequin.colorHex.toUpperCase() === col.hex.toUpperCase());
                      const fullLabel = `${col.code} ${col.name}`;
                      return (
                        <button
                          key={col.id}
                          type="button"
                          title={fullLabel}
                          aria-label={`Выбрать цвет ${fullLabel}`}
                          onMouseEnter={() => setHoveredReplaceColorName(fullLabel)}
                          onMouseLeave={() => setHoveredReplaceColorName(null)}
                          onClick={() => {
                            onUpdateSelectedSequin(activeSequin.id, {
                              series: activePickerSeries,
                              colorCode: col.code,
                              colorHex: col.hex,
                              colorName: col.name,
                              opacity: SERIES_INFO[activePickerSeries].defaultOpacity,
                            });
                            setSequinColorPicker(null);
                          }}
                          className={`group flex flex-col items-center gap-0.5 rounded-lg py-1 px-0.5 transition-colors ${
                            isCurrent
                              ? 'bg-[#E2B86B]/20 ring-1 ring-[#E2B86B]'
                              : 'hover:bg-white/5'
                          }`}
                        >
                          <span
                            className={`w-6 h-6 rounded-full border transition-transform group-hover:scale-105 ${
                              isCurrent
                                ? 'ring-2 ring-[#E2B86B] ring-offset-1 ring-offset-[#181B22] border-white'
                                : 'border-white/25 group-hover:border-white/70'
                            }`}
                            style={{ background: getSwatchBackground(col.hex, col.series) }}
                          />
                          <span
                            className={`text-[9px] font-mono tabular-nums leading-none ${
                              isCurrent ? 'text-[#E2B86B] font-semibold' : 'text-[#9AA3B2]'
                            }`}
                          >
                            {col.code}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="text-[11px] text-[#9AA3B2] truncate pt-0.5 border-t border-white/10">
                    {hoveredReplaceColorName
                      ? `${SERIES_INFO[activePickerSeries].label} · ${hoveredReplaceColorName}`
                      : `Серия ${SERIES_INFO[activePickerSeries].label} — нажмите на цвет`}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1 bg-[#222630] p-0.5 rounded-lg">
              {([2, 3, 4] as SequinDiameter[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() =>
                    onUpdateSelectedSequin(activeSequin.id, { diameterMm: d })
                  }
                  className={`px-2 py-1 rounded text-[11px] font-mono tabular-nums transition-colors ${
                    activeSequin.diameterMm === d
                      ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                      : 'text-[#CBD2DE] hover:text-white'
                  }`}
                >
                  {d} мм
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Переместить пайетку поверх других"
                onClick={() => onReorderSelectedSequin(activeSequin.id, 'front')}
                className="min-h-[32px] px-2 rounded-lg bg-[#222630] hover:bg-[#2C3240] text-xs text-[#CBD2DE] flex items-center gap-1 transition-colors"
              >
                <ArrowUp className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Наверх</span>
              </button>
              <button
                type="button"
                title="Переместить пайетку под другие"
                onClick={() => onReorderSelectedSequin(activeSequin.id, 'back')}
                className="min-h-[32px] px-2 rounded-lg bg-[#222630] hover:bg-[#2C3240] text-xs text-[#CBD2DE] flex items-center gap-1 transition-colors"
              >
                <ArrowDown className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Вниз</span>
              </button>
              <button
                type="button"
                title="Удалить выбранную пайетку"
                onClick={() => onDeleteSelectedSequin(activeSequin.id)}
                className="min-h-[32px] px-2 rounded-lg bg-[#222630] hover:bg-rose-500/20 text-rose-400 flex items-center justify-center transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Снять выделение"
                onClick={() => onSelectSequin(null)}
                className="min-h-[32px] px-2 rounded-lg bg-[#222630] hover:bg-[#2C3240] text-[#9AA3B2] hover:text-white flex items-center justify-center transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })()}

      {/* Bottom floating control bar when repositioning reference photo */}
      {interactionMode === 'move-image' && (
        <div className="pointer-events-auto absolute bottom-8 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-3 rounded-xl bg-[#181B22]/95 backdrop-blur-md border border-[#E2B86B]/40 px-4 py-2 shadow-2xl max-w-[94%]">
          <div className="flex items-center gap-2.5 text-xs">
            <span className="text-[#CBD2DE] whitespace-nowrap">Размер фото</span>
            <input
              type="range"
              min={25}
              max={250}
              step={5}
              value={Math.round((config.imageScale ?? 1) * 100)}
              onChange={(e) => {
                didScaleImageRef.current = true;
                onChangeConfig({ imageScale: Number(e.target.value) / 100 });
              }}
              onPointerUp={() => {
                if (didScaleImageRef.current) {
                  didScaleImageRef.current = false;
                  onEndStroke();
                }
              }}
              onTouchEnd={() => {
                if (didScaleImageRef.current) {
                  didScaleImageRef.current = false;
                  onEndStroke();
                }
              }}
              onKeyUp={() => {
                if (didScaleImageRef.current) {
                  didScaleImageRef.current = false;
                  onEndStroke();
                }
              }}
              onBlur={() => {
                if (didScaleImageRef.current) {
                  didScaleImageRef.current = false;
                  onEndStroke();
                }
              }}
              className="w-28 sm:w-36 studio-slider"
            />
            <span className="font-mono tabular-nums text-[#E2B86B] min-w-[40px]">
              {Math.round((config.imageScale ?? 1) * 100)}%
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {refImage && (
              <button
                type="button"
                onClick={() => {
                  setPhotoSamplePts(null);
                  onChangeInteractionMode('calibrate-photo');
                }}
                title="Выделить одну пайетку на фото, чтобы макет увеличился под 4 мм"
                className="min-h-[34px] px-2.5 rounded-lg bg-[#222630] hover:bg-[#2B303D] border border-[#E2B86B]/40 text-xs text-[#E2B86B] flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Ruler className="w-3.5 h-3.5" />
                <span>Под 4 мм</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                didScaleImageRef.current = false;
                onChangeConfig({
                  imageOffsetXMm: 0,
                  imageOffsetYMm: 0,
                  imageScale: 1,
                });
                onEndStroke();
              }}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#222630] hover:bg-[#2B303D] text-xs text-[#CBD2DE] flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Сбросить</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeInteractionMode('draw')}
              className="min-h-[34px] px-3 rounded-lg bg-[#E2B86B] hover:bg-[#EBCA88] text-xs font-semibold text-[#111318] whitespace-nowrap transition-colors"
            >
              Готово
            </button>
          </div>
        </div>
      )}

      {/* Floating control bar for Visual Photo Calibration to 2/3/4 mm */}
      {interactionMode === 'calibrate-photo' && (
        <div className="pointer-events-auto absolute bottom-8 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2.5 rounded-xl bg-[#181B22]/95 backdrop-blur-md border border-[#E2B86B]/45 px-3.5 py-2 shadow-2xl max-w-[95%]">
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-[#9AA3B2] whitespace-nowrap">Цель:</span>
            <div className="flex items-center gap-1 bg-[#222630] p-0.5 rounded-lg">
              {([2, 3, 4] as SequinDiameter[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setPhotoTargetDiameterMm(d)}
                  className={`px-2 py-1 rounded-md text-xs font-mono tabular-nums transition-colors whitespace-nowrap ${
                    photoTargetDiameterMm === d
                      ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                      : 'text-[#CBD2DE] hover:text-white'
                  }`}
                >
                  {d} мм
                </button>
              ))}
            </div>
          </div>

          {hasSequins && onChangeScaleIncludeSequins && (
            <div className="flex items-center gap-1 bg-[#222630] p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => onChangeScaleIncludeSequins(false)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                  !scaleIncludeSequins
                    ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                    : 'text-[#CBD2DE] hover:text-white'
                }`}
              >
                Только фото
              </button>
              <button
                type="button"
                onClick={() => onChangeScaleIncludeSequins(true)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                  scaleIncludeSequins
                    ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                    : 'text-[#CBD2DE] hover:text-white'
                }`}
              >
                Вся схема
              </button>
            </div>
          )}

          <span className="font-mono tabular-nums text-xs text-[#CBD2DE] whitespace-nowrap px-1">
            {photoCalibrationPreview
              ? `Замер ${photoCalibrationPreview.measuredMm.toFixed(1)} мм · ×${photoCalibrationPreview.safeFactor.toFixed(
                  2
                )} · ${Math.round(photoCalibrationPreview.nextW)} × ${Math.round(
                  photoCalibrationPreview.nextH
                )} мм${photoCalibrationPreview.clamped ? ' (лимит)' : ''}`
              : 'Выделите кружок на фото'}
          </span>

          <div className="flex items-center gap-1.5">
            {photoSamplePts && (
              <button
                type="button"
                onClick={() => setPhotoSamplePts(null)}
                className="min-h-[34px] px-2.5 rounded-lg bg-[#222630] hover:bg-[#2B303D] text-xs text-[#CBD2DE] transition-colors whitespace-nowrap"
              >
                Сброс
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setPhotoSamplePts(null);
                onChangeInteractionMode('draw');
              }}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#222630] hover:bg-[#2B303D] text-xs text-[#CBD2DE] transition-colors whitespace-nowrap"
            >
              Отмена (Esc)
            </button>
            <button
              type="button"
              disabled={!photoCalibrationPreview}
              onClick={commitPhotoCalibration}
              className="min-h-[34px] px-3 rounded-lg bg-[#E2B86B] hover:bg-[#EBCA88] text-xs font-semibold text-[#111318] flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40 transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Применить (Enter)</span>
            </button>
          </div>
        </div>
      )}

      {/* Floating control bar for Local AI Region Recalculation */}
      {brush.tool === 'ai-region' && pendingAiRegion && pendingAiRegion.length >= 3 && (
        <div className="pointer-events-auto absolute bottom-8 left-1/2 -translate-x-1/2 z-20 flex flex-col gap-2 rounded-xl bg-[#181B22]/95 backdrop-blur-md border border-[#E2B86B]/45 px-4 py-2.5 shadow-2xl max-w-[95%]">
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <div className="flex items-center gap-1 bg-[#222630] p-0.5 rounded-lg">
              {(
                [
                  { id: 'auto', label: 'Авто' },
                  { id: 2, label: '2 мм' },
                  { id: 3, label: '3 мм' },
                  { id: 4, label: '4 мм' },
                  { id: '3-4', label: '3+4 мм' },
                ] as Array<{ id: 'auto' | SequinDiameter | '3-4'; label: string }>
              ).map((opt) => (
                <button
                  key={String(opt.id)}
                  type="button"
                  onClick={() => setRegionSizePref(opt.id)}
                  className={`px-2 py-1 rounded text-[11px] font-mono transition-colors whitespace-nowrap ${
                    regionSizePref === opt.id
                      ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                      : 'text-[#CBD2DE] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-[#9AA3B2] whitespace-nowrap">Нахлёст</span>
              <input
                type="range"
                min={0}
                max={55}
                step={1}
                value={regionOverlap}
                title="Нахлёст: стрелки ←/→ шаг 1%, ↑/↓ шаг 5%"
                aria-label="Нахлёст для области"
                onPointerDown={(e) => e.currentTarget.focus()}
                onKeyDown={(e) => {
                  const delta = getOverlapArrowDelta(e);
                  if (delta === null) return;
                  e.preventDefault();
                  e.nativeEvent.stopPropagation();
                  setRegionOverlap((prev) => Math.max(0, Math.min(55, prev + delta)));
                }}
                onChange={(e) => setRegionOverlap(Number(e.target.value))}
                className="w-20 studio-slider"
              />
              <span className="font-mono tabular-nums text-[#E2B86B] w-8">
                {regionOverlap}%
              </span>
            </div>

            <select
              value={regionFlow}
              onChange={(e) => setRegionFlow(e.target.value as AiFlowMode)}
              aria-label="Направление укладки области"
              className="min-h-[32px] rounded-lg bg-[#222630] border border-white/10 px-2 text-[11px] text-[#CBD2DE] focus:outline-none focus:border-[#E2B86B]"
            >
              <option value="contour-flow">Рядами по форме</option>
              <option value="contour-rings">Кольцами</option>
              <option value="top-to-bottom">Чешуя ↓</option>
              <option value="center-out">От центра</option>
              <option value="hex-scale">Сетка</option>
            </select>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPendingAiRegion(null)}
                className="min-h-[34px] px-2.5 rounded-lg bg-[#222630] hover:bg-[#2B303D] text-xs text-[#CBD2DE] transition-colors"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={isRecalculatingRegion || !onRecalculateAiRegion}
                onClick={async () => {
                  if (!onRecalculateAiRegion || !pendingAiRegion) return;
                  const ok = await onRecalculateAiRegion(pendingAiRegion, {
                    overlapPercent: regionOverlap,
                    preferredSize: regionSizePref,
                    flowMode: regionFlow,
                  });
                  if (ok) {
                    setPendingAiRegion(null);
                  }
                }}
                className="min-h-[34px] px-3 rounded-lg bg-[#E2B86B] hover:bg-[#EBCA88] text-xs font-semibold text-[#111318] flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 transition-colors"
              >
                {isRecalculatingRegion ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Пересчёт...</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>Пересчитать зону</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {regionError && (
            <div className="text-[11px] text-rose-300 text-center">{regionError}</div>
          )}
        </div>
      )}

      {/* Floating control bar for Precision Row / Arc / Circle Draft */}
      {activeShapeDraft && shapeDraftPreview && (
        <div className="pointer-events-auto absolute bottom-8 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2.5 rounded-xl bg-[#181B22]/95 backdrop-blur-md border border-[#E2B86B]/45 px-3.5 py-2 shadow-2xl max-w-[95%]">
          <div className="flex items-center gap-1 bg-[#222630] p-0.5 rounded-lg">
            {(
              [
                { id: 'line', label: 'Линия' },
                { id: 'arc', label: 'Дуга' },
                { id: 'curve', label: 'Кривая' },
                { id: 'circle', label: 'Круг' },
              ] as Array<{ id: ShapeKind; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => switchShapeDraftKind(opt.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  activeShapeDraft.kind === opt.id
                    ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                    : 'text-[#CBD2DE] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#9AA3B2] whitespace-nowrap">Нахлёст</span>
            <input
              type="range"
              min={0}
              max={60}
              step={1}
              value={activeShapeDraft.overlapPercent}
              title="Нахлёст: стрелки ←/→ шаг 1%, ↑/↓ шаг 5%"
              aria-label="Нахлёст в ряду и дуге"
              onPointerDown={(e) => e.currentTarget.focus()}
              onKeyDown={(e) => {
                const delta = getOverlapArrowDelta(e);
                if (delta === null) return;
                e.preventDefault();
                e.nativeEvent.stopPropagation();
                setPendingShapeDraft((prev) =>
                  prev
                    ? {
                        ...prev,
                        overlapPercent: Math.max(0, Math.min(60, prev.overlapPercent + delta)),
                      }
                    : prev
                );
              }}
              onChange={(e) => {
                const val = Number(e.target.value);
                setPendingShapeDraft((prev) =>
                  prev ? { ...prev, overlapPercent: val } : prev
                );
              }}
              className="w-20 studio-slider"
            />
            <span className="font-mono tabular-nums text-[#E2B86B] w-8">
              {activeShapeDraft.overlapPercent}%
            </span>
          </div>

          {activeShapeDraft.kind !== 'circle' && activeShapeDraft.overlapPercent > 0 && (
            <button
              type="button"
              onClick={() =>
                setPendingShapeDraft((prev) =>
                  prev ? { ...prev, reverseOrder: !prev.reverseOrder } : prev
                )
              }
              title="Развернуть направление чешуи (какая пайетка сверху)"
              className={`min-h-[32px] px-2 rounded-lg text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                activeShapeDraft.reverseOrder
                  ? 'bg-[#E2B86B]/20 text-[#E2B86B] border border-[#E2B86B]/50'
                  : 'bg-[#222630] text-[#CBD2DE] hover:text-white'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Чешуя</span>
            </button>
          )}

          {(activeShapeDraft.kind === 'arc' || activeShapeDraft.kind === 'curve') && (() => {
            const bends = getCurveBends(activeShapeDraft);
            const idx = Math.max(0, Math.min(bends.length - 1, selectedBendIndex));
            const isLocked = Boolean(activeShapeDraft.kind === 'curve' && bends[idx]?.locked);
            return (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => toggleActiveBendLock()}
                  title="Зафиксировать выбранную точку изгиба и её радиус (клавиша L или двойной клик по точке)"
                  className={`min-h-[32px] px-2 rounded-lg text-xs flex items-center gap-1 transition-colors whitespace-nowrap ${
                    isLocked
                      ? 'bg-[#E2B86B]/20 text-[#E2B86B] border border-[#E2B86B]/55 font-medium'
                      : 'bg-[#222630] text-[#CBD2DE] hover:text-white'
                  }`}
                >
                  {isLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  <span>{bends.length > 1 ? `Фикс ${idx + 1}/${bends.length}` : 'Фикс'}</span>
                </button>
                {activeShapeDraft.kind === 'curve' && bends.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeActiveBendPoint()}
                    title="Удалить выбранную точку изгиба (Del)"
                    className="min-h-[32px] px-1.5 rounded-lg bg-[#222630] hover:bg-rose-500/20 text-[#CBD2DE] hover:text-rose-200 flex items-center transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })()}

          <span className="font-mono tabular-nums text-xs text-[#CBD2DE] whitespace-nowrap px-1">
            {shapeDraftPreview.points.length} шт. · шаг {shapeDraftPreview.stepMm.toFixed(1)} мм
            {shapeDraftPreview.radiusMm !== undefined && Number.isFinite(shapeDraftPreview.radiusMm)
              ? ` · R ${shapeDraftPreview.radiusMm.toFixed(1)} мм`
              : ''}
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setPendingShapeDraft((prev) =>
                  prev
                    ? { ...prev, offsetSide: prev.offsetSide === -1 ? 1 : -1 }
                    : prev
                )
              }
              title="Сменить сторону для следующего параллельного ряда"
              className="min-h-[34px] px-2 rounded-lg bg-[#222630] hover:bg-[#2B303D] text-xs text-[#CBD2DE] flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-[#E2B86B]" />
              <span className="hidden md:inline">Сторона</span>
            </button>
            <button
              type="button"
              onClick={stepShapeDraftParallel}
              title="Закрепить этот ряд и сразу сместиться на следующий параллельный (Ctrl+D или Shift+Enter)"
              className="min-h-[34px] px-2.5 rounded-lg bg-[#222630] hover:bg-[#2B303D] border border-[#E2B86B]/50 text-xs font-medium text-[#E2B86B] flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Ряд</span>
            </button>
            <button
              type="button"
              onClick={() => setPendingShapeDraft(null)}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#222630] hover:bg-[#2B303D] text-xs text-[#CBD2DE] transition-colors whitespace-nowrap"
            >
              Отмена (Esc)
            </button>
            <button
              type="button"
              onClick={commitShapeDraft}
              className="min-h-[34px] px-3 rounded-lg bg-[#E2B86B] hover:bg-[#EBCA88] text-xs font-semibold text-[#111318] flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Применить (Enter)</span>
            </button>
          </div>
        </div>
      )}

      {/* Floating control bar for Existing Sequins Auto-Alignment */}
      {activeAlignDraft && alignDraftPreview && (
        <div className="pointer-events-auto absolute bottom-8 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2.5 rounded-xl bg-[#181B22]/95 backdrop-blur-md border border-[#E2B86B]/45 px-3.5 py-2 shadow-2xl max-w-[95%]">
          <div className="flex items-center gap-1 bg-[#222630] p-0.5 rounded-lg">
            {(
              [
                { id: 'line', label: 'Линия', minCount: 2 },
                { id: 'arc', label: 'Дуга', minCount: 3 },
                { id: 'curve', label: 'Кривая', minCount: 3 },
                { id: 'circle', label: 'Круг', minCount: 3 },
              ] as Array<{ id: ShapeKind; label: string; minCount: number }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={activeAlignDraft.sequinIds.length < opt.minCount}
                onClick={() => switchAlignDraftKind(opt.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-35 ${
                  activeAlignDraft.kind === opt.id
                    ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                    : 'text-[#CBD2DE] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#9AA3B2] whitespace-nowrap">Нахлёст</span>
            <input
              type="range"
              min={0}
              max={60}
              step={1}
              value={activeAlignDraft.overlapPercent}
              title="Нахлёст: стрелки ←/→ шаг 1%, ↑/↓ шаг 5%"
              aria-label="Нахлёст при выравнивании"
              onPointerDown={(e) => e.currentTarget.focus()}
              onKeyDown={(e) => {
                const delta = getOverlapArrowDelta(e);
                if (delta === null) return;
                e.preventDefault();
                e.nativeEvent.stopPropagation();
                setPendingAlignDraft((prev) =>
                  prev
                    ? {
                        ...rescaleAlignDraftOverlap(
                          prev,
                          sequinsById,
                          prev.overlapPercent + delta
                        ),
                        hasManualEdit: true,
                      }
                    : prev
                );
              }}
              onChange={(e) => {
                const val = Number(e.target.value);
                setPendingAlignDraft((prev) =>
                  prev
                    ? {
                        ...rescaleAlignDraftOverlap(prev, sequinsById, val),
                        hasManualEdit: true,
                      }
                    : prev
                );
              }}
              className="w-20 studio-slider"
            />
            <span className="font-mono tabular-nums text-[#E2B86B] w-8">
              {activeAlignDraft.overlapPercent}%
            </span>
          </div>

          {activeAlignDraft.sequinIds.length >= 3 &&
            (activeAlignDraft.kind === 'arc' || activeAlignDraft.kind === 'curve') &&
            (() => {
              const bends = getCurveBends(activeAlignDraft);
              const idx = Math.max(0, Math.min(bends.length - 1, selectedBendIndex));
              const isLocked = Boolean(
                activeAlignDraft.kind === 'curve' && bends[idx]?.locked
              );
              return (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => toggleActiveBendLock()}
                    title="Зафиксировать выбранную точку изгиба и её радиус (клавиша L или двойной клик по точке)"
                    className={`min-h-[32px] px-2 rounded-lg text-xs flex items-center gap-1 transition-colors whitespace-nowrap ${
                      isLocked
                        ? 'bg-[#E2B86B]/20 text-[#E2B86B] border border-[#E2B86B]/55 font-medium'
                        : 'bg-[#222630] text-[#CBD2DE] hover:text-white'
                    }`}
                  >
                    {isLocked ? (
                      <Lock className="w-3.5 h-3.5" />
                    ) : (
                      <Unlock className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {bends.length > 1 ? `Фикс ${idx + 1}/${bends.length}` : 'Фикс'}
                    </span>
                  </button>
                  {activeAlignDraft.kind === 'curve' && bends.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeActiveBendPoint()}
                      title="Удалить выбранную точку изгиба (Del)"
                      className="min-h-[32px] px-1.5 rounded-lg bg-[#222630] hover:bg-rose-500/20 text-[#CBD2DE] hover:text-rose-200 flex items-center transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })()}

          <span className="font-mono tabular-nums text-xs text-[#CBD2DE] whitespace-nowrap px-1">
            Выбрано {activeAlignDraft.sequinIds.length} шт. · шаг{' '}
            {alignDraftPreview.stepMm.toFixed(1)} мм
            {alignDraftPreview.radiusMm !== undefined && Number.isFinite(alignDraftPreview.radiusMm)
              ? ` · R ${alignDraftPreview.radiusMm.toFixed(1)} мм`
              : ''}
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={openDuplicateFromAlignDraft}
              title="Захватить эту группу и создать переносимую копию (Ctrl+D)"
              className="min-h-[34px] px-2.5 rounded-lg bg-[#222630] hover:bg-[#2B303D] border border-[#E2B86B]/50 text-xs font-medium text-[#E2B86B] flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Дубль</span>
            </button>
            <button
              type="button"
              onClick={() => setPendingAlignDraft(null)}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#222630] hover:bg-[#2B303D] text-xs text-[#CBD2DE] transition-colors whitespace-nowrap"
            >
              Отмена (Esc)
            </button>
            <button
              type="button"
              onClick={commitAlignDraft}
              className="min-h-[34px] px-3 rounded-lg bg-[#E2B86B] hover:bg-[#EBCA88] text-xs font-semibold text-[#111318] flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Выровнять (Enter)</span>
            </button>
          </div>
        </div>
      )}

      {/* Floating control bar for Duplicate Captured Group */}
      {activeDuplicateDraft && duplicateDraftPreview && (
        <div className="pointer-events-auto absolute bottom-8 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2 rounded-xl bg-[#181B22]/95 backdrop-blur-md border border-[#E2B86B]/45 px-3.5 py-2 shadow-2xl max-w-[95%]">
          <span className="font-mono tabular-nums text-xs text-[#CBD2DE] whitespace-nowrap px-1">
            Копия · {activeDuplicateDraft.items.length} шт.
            {Math.abs(activeDuplicateDraft.rotationRad) > 0.01
              ? ` · ${Math.round((activeDuplicateDraft.rotationRad * 180) / Math.PI)}°`
              : ''}
          </span>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={(e) => {
                const deg = e.shiftKey ? 5 : 15;
                const rad = (-deg * Math.PI) / 180;
                setPendingDuplicateDraft((prev) =>
                  prev ? { ...prev, rotationRad: prev.rotationRad + rad } : prev
                );
              }}
              title="Повернуть копию на -15° (с Shift: -5°)"
              className="min-h-[32px] px-2 rounded-lg bg-[#222630] hover:bg-[#2B303D] text-xs text-[#CBD2DE] flex items-center gap-1 transition-colors whitespace-nowrap font-mono tabular-nums"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>-15°</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                const deg = e.shiftKey ? 5 : 15;
                const rad = (deg * Math.PI) / 180;
                setPendingDuplicateDraft((prev) =>
                  prev ? { ...prev, rotationRad: prev.rotationRad + rad } : prev
                );
              }}
              title="Повернуть копию на +15° (с Shift: +5°)"
              className="min-h-[32px] px-2 rounded-lg bg-[#222630] hover:bg-[#2B303D] text-xs text-[#CBD2DE] flex items-center gap-1 transition-colors whitespace-nowrap font-mono tabular-nums"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>+15°</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setPendingDuplicateDraft((prev) =>
                  prev ? { ...prev, flipX: !prev.flipX } : prev
                )
              }
              title="Отразить по горизонтали"
              aria-pressed={activeDuplicateDraft.flipX}
              className={`min-h-[32px] min-w-[32px] px-2 rounded-lg flex items-center justify-center transition-colors ${
                activeDuplicateDraft.flipX
                  ? 'bg-[#E2B86B]/20 text-[#E2B86B] border border-[#E2B86B]/50'
                  : 'bg-[#222630] text-[#CBD2DE] hover:text-white'
              }`}
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                setPendingDuplicateDraft((prev) =>
                  prev ? { ...prev, flipY: !prev.flipY } : prev
                )
              }
              title="Отразить по вертикали"
              aria-pressed={activeDuplicateDraft.flipY}
              className={`min-h-[32px] min-w-[32px] px-2 rounded-lg flex items-center justify-center transition-colors ${
                activeDuplicateDraft.flipY
                  ? 'bg-[#E2B86B]/20 text-[#E2B86B] border border-[#E2B86B]/50'
                  : 'bg-[#222630] text-[#CBD2DE] hover:text-white'
              }`}
            >
              <FlipVertical2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {refImage && (
            <button
              type="button"
              onClick={() =>
                setPendingDuplicateDraft((prev) =>
                  prev
                    ? { ...prev, resamplePhotoColors: !prev.resamplePhotoColors }
                    : prev
                )
              }
              title="Автоматически подбирать цвет пайеток под фоновое фото на новом месте"
              aria-pressed={activeDuplicateDraft.resamplePhotoColors}
              className={`min-h-[32px] px-2.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                activeDuplicateDraft.resamplePhotoColors
                  ? 'bg-[#E2B86B]/20 text-[#E2B86B] border border-[#E2B86B]/50'
                  : 'bg-[#222630] text-[#CBD2DE] hover:text-white'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Цвет с фото</span>
            </button>
          )}

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => commitDuplicateDraft(true)}
              title="Вставить копию и повторить шаг смещения дальше (Ctrl+D)"
              className="min-h-[34px] px-2.5 rounded-lg bg-[#222630] hover:bg-[#2B303D] border border-[#E2B86B]/50 text-xs font-medium text-[#E2B86B] flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Копия</span>
            </button>
            <button
              type="button"
              onClick={() => setPendingDuplicateDraft(null)}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#222630] hover:bg-[#2B303D] text-xs text-[#CBD2DE] transition-colors whitespace-nowrap"
            >
              Отмена (Esc)
            </button>
            <button
              type="button"
              onClick={() => commitDuplicateDraft(false)}
              className="min-h-[34px] px-3 rounded-lg bg-[#E2B86B] hover:bg-[#EBCA88] text-xs font-semibold text-[#111318] flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Применить (Enter)</span>
            </button>
          </div>
        </div>
      )}

      {/* Mobile Touch Floating Magnifier Loupe */}
      {loupePos.visible && (
        <div
          className="pointer-events-none absolute z-30 rounded-full overflow-hidden border-2 border-[#E2B86B] shadow-2xl"
          style={{
            width: 112,
            height: 112,
            left: Math.max(8, loupeLeft),
            top: loupeTop,
          }}
        >
          <canvas ref={loupeCanvasRef} className="w-full h-full block" />
        </div>
      )}

      <CalibrationModal
        open={calibrationOpen}
        currentPxPerMm={calibratedPxPerMm}
        defaultPxPerMm={CSS_PX_PER_MM}
        onClose={() => setCalibrationOpen(false)}
        onApply={handleApplyCalibration}
      />
    </div>
  );
}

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
} from 'lucide-react';
import {
  packMixBrushCluster,
  packMixPolygon,
  PointMm,
  resolveSequinColor,
} from '@/lib/mix-packer';
import { renderComposition, sampleImageRgb } from '@/lib/sequin-renderer';
import { rgbToHex } from '@/lib/sequin-palettes';
import {
  BrushConfig,
  CanvasConfig,
  CanvasInteractionMode,
  SequinDiameter,
  SequinItem,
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
  onChangeConfig: (patch: Partial<CanvasConfig>) => void;
  onSelectSequin: (id: string | null) => void;
  onMoveSequin: (id: string, xMm: number, yMm: number) => void;
  onUpdateSelectedSequin: (id: string, patch: Partial<SequinItem>) => void;
  onDeleteSelectedSequin: (id: string) => void;
  onReorderSelectedSequin: (id: string, to: 'front' | 'back') => void;
  onAddSequins: (items: SequinItem[], zOrder: 'top' | 'bottom', commitLabel?: string) => void;
  onEraseAt: (xMm: number, yMm: number, radiusMm: number, commitOnEnd?: boolean) => void;
  onEndStroke: () => void;
  onPickEyedropper: (picked: {
    colorHex: string;
    colorName: string;
    series?: BrushConfig['series'];
  }) => void;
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
  onChangeConfig,
  onSelectSequin,
  onMoveSequin,
  onUpdateSelectedSequin,
  onDeleteSelectedSequin,
  onReorderSelectedSequin,
  onAddSequins,
  onEraseAt,
  onEndStroke,
  onPickEyedropper,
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
  const moveImageStartRef = useRef({
    clientX: 0,
    clientY: 0,
    offsetXMm: 0,
    offsetYMm: 0,
  });

  const isDrawingRef = useRef(false);
  const lastPlacedMmRef = useRef<{ xMm: number; yMm: number } | null>(null);
  const strokeTempSequinsRef = useRef<SequinItem[]>([]);
  const lassoPointsRef = useRef<PointMm[]>([]);
  const didEraseRef = useRef(false);

  // Loupe overlay UI state
  const [loupePos, setLoupePos] = useState<{
    visible: boolean;
    screenX: number;
    screenY: number;
    xMm: number;
    yMm: number;
  }>({ visible: false, screenX: 0, screenY: 0, xMm: 0, yMm: 0 });

  // Base pixels-per-mm at zoom = 1
  const getBasePxPerMm = useCallback(() => {
    const el = containerRef.current;
    if (!el) return 4;
    const rect = el.getBoundingClientRect();
    const pad = 48;
    const availW = Math.max(200, rect.width - pad);
    const availH = Math.max(200, rect.height - pad);
    return Math.min(availW / config.physicalWidthMm, availH / config.physicalHeightMm);
  }, [config.physicalWidthMm, config.physicalHeightMm]);

  const clampPanToViewport = useCallback(
    (nextPanX: number, nextPanY: number, targetZoom: number, vw: number, vh: number) => {
      const pxPerMm = getBasePxPerMm() * targetZoom;
      const sheetW = config.physicalWidthMm * pxPerMm;
      const sheetH = config.physicalHeightMm * pxPerMm;
      const minVisX = Math.min(80, sheetW * 0.5);
      const minVisY = Math.min(80, sheetH * 0.5);
      return {
        panX: Math.max(minVisX - sheetW, Math.min(vw - minVisX, nextPanX)),
        panY: Math.max(minVisY - sheetH, Math.min(vh - minVisY, nextPanY)),
      };
    },
    [config.physicalHeightMm, config.physicalWidthMm, getBasePxPerMm]
  );

  const fitToViewport = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const basePxPerMm = getBasePxPerMm();
    const sheetW = config.physicalWidthMm * basePxPerMm;
    const sheetH = config.physicalHeightMm * basePxPerMm;
    setView({
      zoom: 1,
      panX: (rect.width - sheetW) / 2,
      panY: (rect.height - sheetH) / 2,
    });
  }, [config.physicalWidthMm, config.physicalHeightMm, getBasePxPerMm]);

  // Fit on initial mount and when physical dimensions change
  useEffect(() => {
    fitToViewport();
  }, [fitToViewport]);

  // Re-fit on window resize
  useEffect(() => {
    const onResize = () => fitToViewport();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [fitToViewport]);

  const applyZoomFactor = useCallback(
    (nextZoomRaw: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      const clampedZoom = Math.max(0.35, Math.min(12, nextZoomRaw));
      const basePxPerMm = getBasePxPerMm();

      setView((prev) => {
        const ratio = clampedZoom / prev.zoom;
        const prevSheetW = config.physicalWidthMm * basePxPerMm * prev.zoom;
        const prevSheetH = config.physicalHeightMm * basePxPerMm * prev.zoom;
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
    [
      clampPanToViewport,
      config.physicalHeightMm,
      config.physicalWidthMm,
      getBasePxPerMm,
    ]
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
          0.35,
          Math.min(12, (currentPct + deltaPercent) / 100)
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

  // Spacebar/Command pan, Option (Alt) zoom mode + sequin pick, and selected sequin nudge/delete
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;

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

      if (selectedSequinId) {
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
    };
    const onWindowBlur = () => {
      setSpacePressed(false);
      setMetaPressed(false);
      setAltPressed(false);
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
    config.physicalHeightMm,
    config.physicalWidthMm,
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

    renderComposition(ctx, sheetW, sheetH, config, sequins, refImage);

    // Draw active lasso preview polygon
    if (lassoPointsRef.current.length > 1) {
      const pts = lassoPointsRef.current;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pts[0].xMm * pxPerMm, pts[0].yMm * pxPerMm);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].xMm * pxPerMm, pts[i].yMm * pxPerMm);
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

    // Highlight active/selected sequin with a crisp halo ring
    if (selectedSequinId) {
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

    ctx.restore();
  }, [config, getBasePxPerMm, interactionMode, panX, panY, refImage, selectedSequinId, sequins, zoom]);

  useEffect(() => {
    const id = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(id);
  }, [drawFrame]);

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
    renderComposition(lCtx, sheetW, sheetH, config, sequins, refImage, { showGrid: false });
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
  }, [brush.diameterMm, config, getBasePxPerMm, loupePos, refImage, sequins, zoom]);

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
        activeColorHex: brush.colorHex,
        activeColorName: brush.colorName,
      });

      return {
        id: `seq-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        xMm,
        yMm,
        diameterMm: brush.diameterMm,
        series: resolved.series,
        colorHex: resolved.colorHex,
        colorName: resolved.colorName,
        opacity: brush.colorOpacity,
        rotation,
      };
    },
    [
      brush.autoColorMode,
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

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // 2 fingers -> switch immediately to pinch-zoom & pan
    if (activePointersRef.current.size === 2) {
      isDrawingRef.current = false;
      lassoPointsRef.current = [];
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
            colorHex: hex,
            colorName: `С фото ${hex}`,
          });
        }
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

    if (brush.tool === 'mix-lasso') {
      lassoPointsRef.current = [{ xMm, yMm }];
      requestAnimationFrame(drawFrame);
      return;
    }

    if (brush.tool === 'eraser') {
      onEraseAt(xMm, yMm, Math.max(2.5, brush.diameterMm * 0.9), false);
      didEraseRef.current = true;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (metaPressed && !e.metaKey) setMetaPressed(false);
    if (altPressed && !e.altKey) setAltPressed(false);
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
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
          const nextZoom = Math.max(0.35, Math.min(12, prev.zoom * scaleFactor));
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
      onChangeConfig({
        imageOffsetXMm: Math.round((moveImageStartRef.current.offsetXMm + dxMm) * 10) / 10,
        imageOffsetYMm: Math.round((moveImageStartRef.current.offsetYMm + dyMm) * 10) / 10,
      });
      return;
    }

    if (draggingSequinRef.current) {
      const { xMm, yMm } = screenToMm(e.clientX, e.clientY);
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

    if (!isDrawingRef.current) return;

    const { xMm, yMm } = screenToMm(e.clientX, e.clientY);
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
      if (!lastPlacedMmRef.current) {
        if (isInsideSheet(xMm, yMm)) {
          const seq = makeSequinAt(xMm, yMm, 0);
          strokeTempSequinsRef.current.push(seq);
          lastPlacedMmRef.current = { xMm, yMm };
          onAddSequins([seq], brush.zOrder);
        }
        return;
      }

      let curX = lastPlacedMmRef.current.xMm;
      let curY = lastPlacedMmRef.current.yMm;
      const dx = xMm - curX;
      const dy = yMm - curY;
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

    if (brush.tool === 'mix-lasso') {
      const pts = lassoPointsRef.current;
      const prev = pts[pts.length - 1];
      if (!prev || Math.hypot(xMm - prev.xMm, yMm - prev.yMm) >= 1.5) {
        pts.push({ xMm, yMm });
        requestAnimationFrame(drawFrame);
      }
      return;
    }

    if (brush.tool === 'eraser') {
      onEraseAt(xMm, yMm, Math.max(2.5, brush.diameterMm * 0.9), false);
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

    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;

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
        const nextZoom = Math.max(0.35, Math.min(12, prev.zoom * factor));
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
        className={`block w-full h-full touch-none ${
          isDraggingMove
            ? 'cursor-grabbing'
            : spacePressed || metaPressed || interactionMode === 'pan-canvas' || interactionMode === 'move-image'
            ? 'cursor-grab'
            : altPressed || brush.tool === 'select-move'
            ? 'cursor-pointer'
            : brush.tool === 'eyedropper'
            ? 'cursor-crosshair'
            : 'cursor-cell'
        }`}
      />

      {/* Top compact HUD: mode switch (Draw / Pan Canvas / Move Image) + zoom controls */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-2 rounded-lg bg-[#181B22]/90 backdrop-blur-md border border-white/10 px-2.5 py-1 text-xs text-[#CBD2DE]">
          <span className="font-mono tabular-nums text-[#F4F5F7] px-1">
            {Math.round(config.physicalWidthMm)} × {Math.round(config.physicalHeightMm)} мм
          </span>
          <span className="hidden xl:inline text-white/25" aria-hidden="true">·</span>
          <span className="hidden xl:inline text-[#9AA3B2] pr-1">
            {interactionMode === 'pan-canvas' || metaPressed || spacePressed
              ? 'Двигайте экран трекпадом или перетаскиванием'
              : interactionMode === 'move-image'
              ? 'Зажмите и двигайте подложку-фото'
              : altPressed
              ? '⌥ Option + ↑ / ↓ — масштаб (±5%) · клик — сдвиг пайетки'
              : brush.tool === 'select-move'
              ? 'Кликните или перетащите нужную пайетку'
              : brush.tool === 'mix-lasso'
              ? 'Обведите область замкнутым контуром'
              : brush.tool === 'line'
              ? 'Ведите для выкладки внахлёст'
              : brush.tool === 'stamp'
              ? 'Коснитесь для постановки 1 пайетки'
              : brush.tool === 'mix-brush'
              ? 'Закрашивайте область миксом 2/3/4 мм'
              : brush.tool === 'eraser'
              ? 'Коснитесь пайетки для удаления'
              : 'Коснитесь цвета на холсте'}
          </span>
        </div>

        {/* Shopify-style quick interaction mode switcher: Edit vs Pan vs Move Photo */}
        <div className="pointer-events-auto flex items-center gap-1 rounded-lg bg-[#181B22]/95 backdrop-blur-md border border-white/15 p-1 shadow-lg">
          <button
            type="button"
            onClick={() => onChangeInteractionMode('draw')}
            title="Режим редактирования и выкладки пайеток"
            className={`min-h-[34px] px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              interactionMode === 'draw'
                ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                : 'text-[#CBD2DE] hover:text-white hover:bg-white/10'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Выкладка</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeInteractionMode(
                interactionMode === 'pan-canvas' ? 'draw' : 'pan-canvas'
              )
            }
            title="Рука (или удерживайте ⌘ Command / Пробел): двигайте экран трекпадом или перетаскиванием"
            className={`min-h-[34px] px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              interactionMode === 'pan-canvas' || metaPressed || spacePressed
                ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                : 'text-[#CBD2DE] hover:text-white hover:bg-white/10'
            }`}
          >
            <Hand className="w-3.5 h-3.5" />
            <span>Двигать экран</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeInteractionMode(
                interactionMode === 'move-image' ? 'draw' : 'move-image'
              )
            }
            title="Перемещать и масштабировать загруженное фото внутри макета"
            className={`min-h-[34px] px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              interactionMode === 'move-image'
                ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                : 'text-[#CBD2DE] hover:text-white hover:bg-white/10'
            }`}
          >
            <Move className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Двигать фото</span>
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
                  min={35}
                  max={1200}
                  step={5}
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
                title="Нажмите, чтобы ввести точный зум в % (или ⌥ Option + ↑ / ↓)"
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
            onClick={fitToViewport}
            title="Вписать в экран"
            aria-label="Вписать в экран"
            className="min-h-[34px] min-w-[34px] rounded-md flex items-center justify-center text-[#CBD2DE] hover:bg-white/10 transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Bottom floating inspector for the selected sequin */}
      {(() => {
        const activeSequin =
          selectedSequinId && interactionMode === 'draw'
            ? sequins.find((s) => s.id === selectedSequinId)
            : null;
        if (!activeSequin) return null;
        return (
          <div className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2 rounded-xl bg-[#181B22]/95 backdrop-blur-md border border-[#E2B86B]/45 px-3 py-2 shadow-2xl max-w-[94%]">
            <div className="flex items-center gap-2 text-xs pr-1">
              <span
                className="w-4 h-4 rounded-full border border-white/30 shrink-0"
                style={{ backgroundColor: activeSequin.colorHex }}
              />
              <span className="text-[#F4F5F7] font-medium truncate max-w-[130px]">
                {activeSequin.colorName}
              </span>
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
        <div className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-3 rounded-xl bg-[#181B22]/95 backdrop-blur-md border border-[#E2B86B]/40 px-4 py-2 shadow-2xl max-w-[94%]">
          <div className="flex items-center gap-2.5 text-xs">
            <span className="text-[#CBD2DE] whitespace-nowrap">Размер фото</span>
            <input
              type="range"
              min={25}
              max={250}
              step={5}
              value={Math.round((config.imageScale ?? 1) * 100)}
              onChange={(e) =>
                onChangeConfig({ imageScale: Number(e.target.value) / 100 })
              }
              className="w-28 sm:w-36 studio-slider"
            />
            <span className="font-mono tabular-nums text-[#E2B86B] min-w-[40px]">
              {Math.round((config.imageScale ?? 1) * 100)}%
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onChangeConfig({
                  imageOffsetXMm: 0,
                  imageOffsetYMm: 0,
                  imageScale: 1,
                })
              }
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
    </div>
  );
}

'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Undo2,
  Redo2,
  Download,
  SlidersHorizontal,
  ClipboardList,
  Image as ImageIcon,
  X,
  Search,
  Wand2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';
import {
  createDefaultInventoryProfile,
  loadInventoryProfile,
  saveInventoryProfile,
  prepareCanvasAlignedImageDataUrl,
  pointInPolygon,
  solveAiAutoFillVariant,
  PointMm,
} from '@/lib/ai-autofill-solver';
import { calculateBom } from '@/lib/bom-calculator';
import { SEQUIN_PALETTES, SERIES_INFO } from '@/lib/sequin-palettes';
import { STARTER_TEMPLATES } from '@/lib/starter-templates';
import {
  AiAnalysisResult,
  AiFillScope,
  AiFlowMode,
  BrushConfig,
  CanvasConfig,
  CanvasInteractionMode,
  CostSettings,
  InventoryProfile,
  SequinDiameter,
  SequinItem,
  SerializedProject,
  ToolMode,
} from '@/lib/sequin-types';
import AiAutoFillModal from './AiAutoFillModal';
import ExportModal from './ExportModal';
import SequinCanvas from './SequinCanvas';
import SpecSidebar from './SpecSidebar';
import StockPhotoModal from './StockPhotoModal';
import ToolSidebar from './ToolSidebar';

const STORAGE_KEY = 'paillette_atelier_autosave_v1';

const DEFAULT_BRUSH: BrushConfig = {
  tool: 'line',
  diameterMm: 3,
  mixSizes: [2, 3, 4],
  overlapPercent: 35,
  zOrder: 'top',
  series: 'metallizzati',
  colorCode: SEQUIN_PALETTES.metallizzati[3].code, // 2011 oro
  colorHex: SEQUIN_PALETTES.metallizzati[3].hex,
  colorName: SEQUIN_PALETTES.metallizzati[3].name,
  colorOpacity: SERIES_INFO.metallizzati.defaultOpacity,
  autoColorMode: 'off',
  mixBrushRadiusMm: 10,
  lineSmoothing: 45,
  alignSubMode: 'align',
};

const DEFAULT_CANVAS: CanvasConfig = {
  physicalWidthMm: 90,
  physicalHeightMm: 76.5,
  clothColor: '#F7F6F2',
  imageOpacity: 65,
  imageOffsetXMm: 0,
  imageOffsetYMm: 0,
  imageScale: 1,
  lightAngleDeg: 135,
  showGrid: false,
  viewMode: 'realistic',
};

const DEFAULT_COST: CostSettings = {
  reservePercent: 10,
  pricingMode: 'per-gram',
  pricePerUnit: 0,
  laborCost: 0,
  currency: '₽',
};

type MobileSheet = 'none' | 'tools' | 'spec';

export default function StudioApp() {
  const [brush, setBrush] = useState<BrushConfig>(DEFAULT_BRUSH);
  const [canvasConfig, setCanvasConfig] = useState<CanvasConfig>(DEFAULT_CANVAS);
  const [costSettings, setCostSettings] = useState<CostSettings>(DEFAULT_COST);
  const [sequins, setSequins] = useState<SequinItem[]>([]);
  const [selectedSequinId, setSelectedSequinId] = useState<string | null>(null);
  const [interactionMode, setInteractionMode] = useState<CanvasInteractionMode>('draw');

  // Undo / Redo snapshots (sequins + photo position/scale + canvas mm dimensions)
  type ImageTransform = {
    imageOffsetXMm: number;
    imageOffsetYMm: number;
    imageScale: number;
  };
  type CanvasDimensions = {
    physicalWidthMm: number;
    physicalHeightMm: number;
  };
  type HistoryEntry = {
    sequins: SequinItem[];
    placedIds: string[];
    imageTransform: ImageTransform;
    canvasDimensions: CanvasDimensions;
  };
  const DEFAULT_IMAGE_TRANSFORM: ImageTransform = {
    imageOffsetXMm: 0,
    imageOffsetYMm: 0,
    imageScale: 1,
  };
  const DEFAULT_CANVAS_DIMENSIONS: CanvasDimensions = {
    physicalWidthMm: DEFAULT_CANVAS.physicalWidthMm,
    physicalHeightMm: DEFAULT_CANVAS.physicalHeightMm,
  };
  const historyRef = useRef<HistoryEntry[]>([
    {
      sequins: [],
      placedIds: [],
      imageTransform: DEFAULT_IMAGE_TRANSFORM,
      canvasDimensions: DEFAULT_CANVAS_DIMENSIONS,
    },
  ]);
  const historyIdxRef = useRef<number>(0);
  const [historyMeta, setHistoryMeta] = useState({ canUndo: false, canRedo: false });
  const latestSequinsRef = useRef<SequinItem[]>(sequins);
  const latestPlacedIdsRef = useRef<string[]>([]);
  const latestImageTransformRef = useRef<ImageTransform>(DEFAULT_IMAGE_TRANSFORM);
  const latestCanvasDimensionsRef = useRef<CanvasDimensions>(DEFAULT_CANVAS_DIMENSIONS);

  // Reference image state
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [refImage, setRefImage] = useState<HTMLImageElement | null>(null);
  const [imageData, setImageData] = useState<ImageData | null>(null);
  const [imageNaturalSize, setImageNaturalSize] = useState({ width: 800, height: 680 });

  const [exportOpen, setExportOpen] = useState(false);
  const [stockOpen, setStockOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [showLeftPanel, setShowLeftPanel] = useState(true);
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [mobileSheet, setMobileSheet] = useState<MobileSheet>('none');
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [scaleIncludeSequins, setScaleIncludeSequins] = useState(false);

  // Business Inventory & AI Auto-Fill settings
  const [inventory, setInventory] = useState<InventoryProfile>(() =>
    createDefaultInventoryProfile()
  );
  const [aiScope, setAiScope] = useState<AiFillScope>('full-canvas');
  const [aiOverlapPercent, setAiOverlapPercent] = useState<number>(35);
  const [aiFlowMode, setAiFlowMode] = useState<AiFlowMode>('contour-flow');
  const [aiColorSmoothness, setAiColorSmoothness] = useState<number>(75);
  const [analysisCache, setAnalysisCache] = useState<Record<string, AiAnalysisResult>>({});
  const [isRecalculatingRegion, setIsRecalculatingRegion] = useState(false);
  const [regionError, setRegionError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastDrawToolRef = useRef<ToolMode>('line');

  const syncHistoryMeta = useCallback(() => {
    setHistoryMeta({
      canUndo: historyIdxRef.current > 0,
      canRedo: historyIdxRef.current < historyRef.current.length - 1,
    });
  }, []);

  const handleChangeCanvasConfig = useCallback((patch: Partial<CanvasConfig>) => {
    if (
      patch.imageOffsetXMm !== undefined ||
      patch.imageOffsetYMm !== undefined ||
      patch.imageScale !== undefined
    ) {
      latestImageTransformRef.current = {
        imageOffsetXMm:
          patch.imageOffsetXMm ?? latestImageTransformRef.current.imageOffsetXMm,
        imageOffsetYMm:
          patch.imageOffsetYMm ?? latestImageTransformRef.current.imageOffsetYMm,
        imageScale: patch.imageScale ?? latestImageTransformRef.current.imageScale,
      };
    }
    if (
      patch.physicalWidthMm !== undefined ||
      patch.physicalHeightMm !== undefined
    ) {
      latestCanvasDimensionsRef.current = {
        physicalWidthMm:
          patch.physicalWidthMm ?? latestCanvasDimensionsRef.current.physicalWidthMm,
        physicalHeightMm:
          patch.physicalHeightMm ?? latestCanvasDimensionsRef.current.physicalHeightMm,
      };
    }
    setCanvasConfig((c) => ({ ...c, ...patch }));
  }, []);

  const commitHistorySnapshot = useCallback(
    (
      snapshot?: SequinItem[],
      placedIdsOverride?: string[],
      imageTransformOverride?: ImageTransform,
      canvasDimensionsOverride?: CanvasDimensions
    ) => {
      const target = snapshot ?? latestSequinsRef.current;
      const targetTransform = imageTransformOverride ?? latestImageTransformRef.current;
      const targetDimensions =
        canvasDimensionsOverride ?? latestCanvasDimensionsRef.current;
      const idSet = new Set(target.map((s) => s.id));
      const rawPlaced = placedIdsOverride ?? latestPlacedIdsRef.current;
      const cleanPlaced = rawPlaced.filter((id) => idSet.has(id));
      if (cleanPlaced.length < target.length) {
        const seen = new Set(cleanPlaced);
        for (const s of target) {
          if (!seen.has(s.id)) cleanPlaced.push(s.id);
        }
      }
      latestPlacedIdsRef.current = cleanPlaced;

      const sliced = historyRef.current.slice(0, historyIdxRef.current + 1);
      const prev = sliced[sliced.length - 1];
      const sameTransform =
        prev !== undefined &&
        prev.imageTransform.imageOffsetXMm === targetTransform.imageOffsetXMm &&
        prev.imageTransform.imageOffsetYMm === targetTransform.imageOffsetYMm &&
        prev.imageTransform.imageScale === targetTransform.imageScale;
      const sameDimensions =
        prev !== undefined &&
        prev.canvasDimensions.physicalWidthMm === targetDimensions.physicalWidthMm &&
        prev.canvasDimensions.physicalHeightMm === targetDimensions.physicalHeightMm;
      // Avoid duplicate state if nothing changed
      if (prev?.sequins === target && sameTransform && sameDimensions) return;

      const next = [
        ...sliced,
        {
          sequins: target,
          placedIds: cleanPlaced,
          imageTransform: { ...targetTransform },
          canvasDimensions: { ...targetDimensions },
        },
      ].slice(-100);
      historyRef.current = next;
      historyIdxRef.current = next.length - 1;
      syncHistoryMeta();
    },
    [syncHistoryMeta]
  );

  const handleUndo = useCallback(() => {
    if (historyIdxRef.current <= 0) return;
    historyIdxRef.current -= 1;
    const restored = historyRef.current[historyIdxRef.current];
    latestSequinsRef.current = restored.sequins;
    latestPlacedIdsRef.current = restored.placedIds;
    latestImageTransformRef.current = { ...restored.imageTransform };
    latestCanvasDimensionsRef.current = { ...restored.canvasDimensions };
    setSequins(restored.sequins);
    setCanvasConfig((c) => {
      const t = restored.imageTransform;
      const d = restored.canvasDimensions;
      if (
        (c.imageOffsetXMm ?? 0) === t.imageOffsetXMm &&
        (c.imageOffsetYMm ?? 0) === t.imageOffsetYMm &&
        (c.imageScale ?? 1) === t.imageScale &&
        c.physicalWidthMm === d.physicalWidthMm &&
        c.physicalHeightMm === d.physicalHeightMm
      ) {
        return c;
      }
      return {
        ...c,
        imageOffsetXMm: t.imageOffsetXMm,
        imageOffsetYMm: t.imageOffsetYMm,
        imageScale: t.imageScale,
        physicalWidthMm: d.physicalWidthMm,
        physicalHeightMm: d.physicalHeightMm,
      };
    });
    setSelectedSequinId((cur) =>
      cur && restored.sequins.some((s) => s.id === cur) ? cur : null
    );
    syncHistoryMeta();
  }, [syncHistoryMeta]);

  const handleRedo = useCallback(() => {
    if (historyIdxRef.current >= historyRef.current.length - 1) return;
    historyIdxRef.current += 1;
    const restored = historyRef.current[historyIdxRef.current];
    latestSequinsRef.current = restored.sequins;
    latestPlacedIdsRef.current = restored.placedIds;
    latestImageTransformRef.current = { ...restored.imageTransform };
    latestCanvasDimensionsRef.current = { ...restored.canvasDimensions };
    setSequins(restored.sequins);
    setCanvasConfig((c) => {
      const t = restored.imageTransform;
      const d = restored.canvasDimensions;
      if (
        (c.imageOffsetXMm ?? 0) === t.imageOffsetXMm &&
        (c.imageOffsetYMm ?? 0) === t.imageOffsetYMm &&
        (c.imageScale ?? 1) === t.imageScale &&
        c.physicalWidthMm === d.physicalWidthMm &&
        c.physicalHeightMm === d.physicalHeightMm
      ) {
        return c;
      }
      return {
        ...c,
        imageOffsetXMm: t.imageOffsetXMm,
        imageOffsetYMm: t.imageOffsetYMm,
        imageScale: t.imageScale,
        physicalWidthMm: d.physicalWidthMm,
        physicalHeightMm: d.physicalHeightMm,
      };
    });
    setSelectedSequinId((cur) =>
      cur && restored.sequins.some((s) => s.id === cur) ? cur : null
    );
    syncHistoryMeta();
  }, [syncHistoryMeta]);

  const handleRemoveLastSequin = useCallback(() => {
    const currentSequins = latestSequinsRef.current;
    if (currentSequins.length === 0) return;

    const existingIds = new Set(currentSequins.map((s) => s.id));
    const trimmedIds = latestPlacedIdsRef.current.filter((id) => existingIds.has(id));
    const targetId =
      trimmedIds.length > 0
        ? trimmedIds[trimmedIds.length - 1]
        : currentSequins[currentSequins.length - 1].id;

    const nextSequins = currentSequins.filter((s) => s.id !== targetId);
    const nextPlacedIds = trimmedIds.filter((id) => id !== targetId);

    latestSequinsRef.current = nextSequins;
    latestPlacedIdsRef.current = nextPlacedIds;
    setSequins(nextSequins);
    setSelectedSequinId((cur) => (cur === targetId ? null : cur));
    commitHistorySnapshot(nextSequins, nextPlacedIds);
  }, [commitHistorySnapshot]);

  const handleToggleEraser = useCallback(() => {
    if (interactionMode === 'draw' && brush.tool === 'eraser') {
      setBrush((b) => ({ ...b, tool: lastDrawToolRef.current }));
    } else {
      if (brush.tool !== 'eraser') {
        lastDrawToolRef.current = brush.tool;
      }
      setBrush((b) => ({ ...b, tool: 'eraser' }));
      setInteractionMode('draw');
    }
  }, [brush.tool, interactionMode]);

  const handleActivateDrawMode = useCallback(() => {
    setInteractionMode('draw');
    setBrush((b) =>
      b.tool === 'eraser' ? { ...b, tool: lastDrawToolRef.current } : b
    );
  }, []);

  // Keyboard shortcuts: Esc -> step back 1 sequin in line mode (or Undo), Ctrl+Z / Ctrl+Shift+Z -> Undo/Redo, D / L -> Toggle Eraser
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const isTextEntry =
        activeEl instanceof HTMLTextAreaElement ||
        activeEl instanceof HTMLSelectElement ||
        (activeEl instanceof HTMLInputElement &&
          activeEl.type !== 'range' &&
          activeEl.type !== 'checkbox');
      if (isTextEntry) return;

      if (e.defaultPrevented) return;

      if (e.key === 'Escape') {
        if (aiOpen) {
          setAiOpen(false);
          return;
        }
        if (stockOpen) {
          setStockOpen(false);
          return;
        }
        if (exportOpen) {
          setExportOpen(false);
          return;
        }
        if (mobileSheet !== 'none') {
          setMobileSheet('none');
          return;
        }
        e.preventDefault();
        if (interactionMode === 'draw' && brush.tool === 'line') {
          handleRemoveLastSequin();
        } else {
          handleUndo();
        }
        return;
      }

      if (
        !aiOpen &&
        !stockOpen &&
        !exportOpen &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.repeat &&
        (e.code === 'KeyD' ||
          e.code === 'KeyL' ||
          e.key.toLowerCase() === 'd' ||
          e.key.toLowerCase() === 'l')
      ) {
        e.preventDefault();
        handleToggleEraser();
        return;
      }

      const isZ = e.code === 'KeyZ' || e.key.toLowerCase() === 'z';
      const isY = e.code === 'KeyY' || e.key.toLowerCase() === 'y';

      if ((e.metaKey || e.ctrlKey) && isZ) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && isY) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    aiOpen,
    brush.tool,
    exportOpen,
    handleRedo,
    handleRemoveLastSequin,
    handleToggleEraser,
    handleUndo,
    interactionMode,
    mobileSheet,
    stockOpen,
  ]);

  const loadDataUrlIntoCanvas = useCallback(
    (dataUrl: string, overrideWidthMm?: number) => {
      const img = new window.Image();
      img.onload = () => {
        const w = img.naturalWidth || 800;
        const h = img.naturalHeight || 680;
        setImageNaturalSize({ width: w, height: h });
        setRefImage(img);
        setImageDataUrl(dataUrl);

        // Build offscreen ImageData buffer for fast pixel auto-color sampling
        const maxSampleDim = 600;
        const scale = Math.min(1, maxSampleDim / Math.max(w, h));
        const sw = Math.max(1, Math.round(w * scale));
        const sh = Math.max(1, Math.round(h * scale));
        const off = document.createElement('canvas');
        off.width = sw;
        off.height = sh;
        const ctx = off.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, sw, sh);
          setImageData(ctx.getImageData(0, 0, sw, sh));
        }

        const aspect = w / h;
        setCanvasConfig((prev) => {
          const targetW = overrideWidthMm ?? prev.physicalWidthMm;
          const targetH = Math.round((targetW / aspect) * 10) / 10;
          latestCanvasDimensionsRef.current = {
            physicalWidthMm: targetW,
            physicalHeightMm: targetH,
          };
          return {
            ...prev,
            physicalWidthMm: targetW,
            physicalHeightMm: targetH,
          };
        });
      };
      img.src = dataUrl;
    },
    []
  );

  // Restore inventory profile + autosave or load starter template
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setInventory(loadInventoryProfile());
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as SerializedProject;
          if (parsed && Array.isArray(parsed.sequins) && parsed.canvasConfig) {
            const restoredTransform: ImageTransform = {
              imageOffsetXMm: parsed.canvasConfig.imageOffsetXMm ?? 0,
              imageOffsetYMm: parsed.canvasConfig.imageOffsetYMm ?? 0,
              imageScale: parsed.canvasConfig.imageScale ?? 1,
            };
            const restoredDimensions: CanvasDimensions = {
              physicalWidthMm:
                parsed.canvasConfig.physicalWidthMm ?? DEFAULT_CANVAS.physicalWidthMm,
              physicalHeightMm:
                parsed.canvasConfig.physicalHeightMm ?? DEFAULT_CANVAS.physicalHeightMm,
            };
            latestImageTransformRef.current = restoredTransform;
            latestCanvasDimensionsRef.current = restoredDimensions;
            setCanvasConfig({
              ...DEFAULT_CANVAS,
              ...parsed.canvasConfig,
            });
            if (parsed.costSettings) setCostSettings(parsed.costSettings);
            const restoredIds = parsed.sequins.map((s) => s.id);
            latestSequinsRef.current = parsed.sequins;
            latestPlacedIdsRef.current = restoredIds;
            setSequins(parsed.sequins);
            historyRef.current = [
              {
                sequins: parsed.sequins,
                placedIds: restoredIds,
                imageTransform: restoredTransform,
                canvasDimensions: restoredDimensions,
              },
            ];
            historyIdxRef.current = 0;
            syncHistoryMeta();
            if (parsed.imageDataUrl) {
              loadDataUrlIntoCanvas(
                parsed.imageDataUrl,
                parsed.canvasConfig.physicalWidthMm
              );
              return;
            }
          }
        }
      } catch {
        // ignore storage errors
      }

      // Default starter template
      const first = STARTER_TEMPLATES[0];
      loadDataUrlIntoCanvas(first.generateDataUrl(), first.defaultWidthMm);
    });
    return () => {
      cancelled = true;
    };
  }, [loadDataUrlIntoCanvas, syncHistoryMeta]);

  // Debounced autosave
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const payload: SerializedProject = {
          version: 1,
          savedAt: new Date().toISOString(),
          imageDataUrl:
            imageDataUrl && imageDataUrl.length < 2_200_000 ? imageDataUrl : null,
          imageNaturalWidth: imageNaturalSize.width,
          imageNaturalHeight: imageNaturalSize.height,
          canvasConfig,
          costSettings,
          sequins,
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // ignore quota exceeded
      }
    }, 650);
    return () => clearTimeout(timer);
  }, [canvasConfig, costSettings, imageDataUrl, imageNaturalSize, sequins]);

  const handleUploadImage = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          const resetTransform: ImageTransform = {
            imageOffsetXMm: 0,
            imageOffsetYMm: 0,
            imageScale: 1,
          };
          handleChangeCanvasConfig(resetTransform);
          commitHistorySnapshot(undefined, undefined, resetTransform);
          loadDataUrlIntoCanvas(reader.result);
        }
      };
      reader.readAsDataURL(file);
    },
    [commitHistorySnapshot, handleChangeCanvasConfig, loadDataUrlIntoCanvas]
  );

  const handleSelectStockPhoto = useCallback(
    (dataUrl: string) => {
      const resetTransform: ImageTransform = {
        imageOffsetXMm: 0,
        imageOffsetYMm: 0,
        imageScale: 1,
      };
      handleChangeCanvasConfig(resetTransform);
      commitHistorySnapshot(undefined, undefined, resetTransform);
      loadDataUrlIntoCanvas(dataUrl);
    },
    [commitHistorySnapshot, handleChangeCanvasConfig, loadDataUrlIntoCanvas]
  );

  const handleSelectTemplate = useCallback(
    (templateId: string) => {
      const tpl = STARTER_TEMPLATES.find((t) => t.id === templateId);
      if (tpl) {
        const resetTransform: ImageTransform = {
          imageOffsetXMm: 0,
          imageOffsetYMm: 0,
          imageScale: 1,
        };
        handleChangeCanvasConfig(resetTransform);
        commitHistorySnapshot(undefined, undefined, resetTransform);
        loadDataUrlIntoCanvas(tpl.generateDataUrl(), tpl.defaultWidthMm);
      }
    },
    [commitHistorySnapshot, handleChangeCanvasConfig, loadDataUrlIntoCanvas]
  );

  const handleAddSequins = useCallback(
    (items: SequinItem[], zOrder: 'top' | 'bottom') => {
      if (items.length === 0) return;
      const next =
        zOrder === 'top'
          ? [...latestSequinsRef.current, ...items]
          : [...items, ...latestSequinsRef.current];
      latestSequinsRef.current = next;
      latestPlacedIdsRef.current = [
        ...latestPlacedIdsRef.current,
        ...items.map((s) => s.id),
      ];
      setSequins(next);
    },
    []
  );

  const handleEraseAt = useCallback((xMm: number, yMm: number, radiusMm: number) => {
    const next = latestSequinsRef.current.filter((s) => {
      const hitDist = radiusMm + s.diameterMm / 2;
      return Math.hypot(s.xMm - xMm, s.yMm - yMm) > hitDist;
    });
    latestSequinsRef.current = next;
    setSequins(next);
  }, []);

  const handleMoveSequin = useCallback((id: string, xMm: number, yMm: number) => {
    const next = latestSequinsRef.current.map((s) =>
      s.id === id ? { ...s, xMm, yMm } : s
    );
    latestSequinsRef.current = next;
    setSequins(next);
  }, []);

  const handleUpdateSelectedSequin = useCallback(
    (id: string, patch: Partial<SequinItem>) => {
      const next = latestSequinsRef.current.map((s) =>
        s.id === id ? { ...s, ...patch } : s
      );
      latestSequinsRef.current = next;
      setSequins(next);
      commitHistorySnapshot(next);
    },
    [commitHistorySnapshot]
  );

  const handleDeleteSelectedSequin = useCallback(
    (id: string) => {
      const next = latestSequinsRef.current.filter((s) => s.id !== id);
      const nextIds = latestPlacedIdsRef.current.filter((pid) => pid !== id);
      latestSequinsRef.current = next;
      latestPlacedIdsRef.current = nextIds;
      setSequins(next);
      setSelectedSequinId((cur) => (cur === id ? null : cur));
      commitHistorySnapshot(next, nextIds);
    },
    [commitHistorySnapshot]
  );

  const handleReorderSelectedSequin = useCallback(
    (id: string, to: 'front' | 'back') => {
      const current = latestSequinsRef.current;
      const target = current.find((s) => s.id === id);
      if (!target) return;
      const rest = current.filter((s) => s.id !== id);
      const next = to === 'front' ? [...rest, target] : [target, ...rest];
      latestSequinsRef.current = next;
      setSequins(next);
      commitHistorySnapshot(next);
    },
    [commitHistorySnapshot]
  );

  const handleUpdateSequinsBatch = useCallback(
    (updates: Array<{ id: string; xMm: number; yMm: number; rotation?: number }>) => {
      if (updates.length === 0) return;
      const updateMap = new Map(updates.map((u) => [u.id, u]));
      const next = latestSequinsRef.current.map((s) => {
        const patch = updateMap.get(s.id);
        if (!patch) return s;
        return {
          ...s,
          xMm: patch.xMm,
          yMm: patch.yMm,
          rotation: patch.rotation ?? s.rotation,
        };
      });
      latestSequinsRef.current = next;
      setSequins(next);
      commitHistorySnapshot(next);
    },
    [commitHistorySnapshot]
  );

  const handleClearSequins = useCallback(() => {
    latestSequinsRef.current = [];
    latestPlacedIdsRef.current = [];
    setSequins([]);
    setSelectedSequinId(null);
    commitHistorySnapshot([], []);
  }, [commitHistorySnapshot]);

  const handleScaleProject = useCallback(
    (factor: number, includeSequins: boolean) => {
      if (!Number.isFinite(factor) || factor <= 0) return;
      const curDims = latestCanvasDimensionsRef.current;
      const curW = Math.max(1, curDims.physicalWidthMm);
      const curH = Math.max(1, curDims.physicalHeightMm);
      const minFactor = Math.max(20 / curW, 20 / curH);
      const maxFactor = Math.min(800 / curW, 800 / curH);
      const safeFactor = Math.max(minFactor, Math.min(maxFactor, factor));
      if (Math.abs(safeFactor - 1) < 1e-4) return;

      const nextW = Math.round(curW * safeFactor * 10) / 10;
      const nextH = Math.round(curH * safeFactor * 10) / 10;
      const curTransform = latestImageTransformRef.current;
      const nextTransform: ImageTransform = {
        imageOffsetXMm: Math.round(curTransform.imageOffsetXMm * safeFactor * 10) / 10,
        imageOffsetYMm: Math.round(curTransform.imageOffsetYMm * safeFactor * 10) / 10,
        imageScale: curTransform.imageScale,
      };
      const nextDimensions: CanvasDimensions = {
        physicalWidthMm: nextW,
        physicalHeightMm: nextH,
      };

      let nextSequins = latestSequinsRef.current;
      if (includeSequins && nextSequins.length > 0) {
        nextSequins = nextSequins.map((s) => ({
          ...s,
          xMm: Math.round(Math.max(0, Math.min(nextW, s.xMm * safeFactor)) * 100) / 100,
          yMm: Math.round(Math.max(0, Math.min(nextH, s.yMm * safeFactor)) * 100) / 100,
        }));
        latestSequinsRef.current = nextSequins;
        setSequins(nextSequins);
      }

      latestImageTransformRef.current = nextTransform;
      latestCanvasDimensionsRef.current = nextDimensions;
      setCanvasConfig((c) => ({
        ...c,
        ...nextDimensions,
        ...nextTransform,
      }));
      commitHistorySnapshot(nextSequins, undefined, nextTransform, nextDimensions);
    },
    [commitHistorySnapshot]
  );

  const handleImportProject = useCallback(
    (project: SerializedProject) => {
      const importedTransform: ImageTransform = {
        imageOffsetXMm: project.canvasConfig.imageOffsetXMm ?? 0,
        imageOffsetYMm: project.canvasConfig.imageOffsetYMm ?? 0,
        imageScale: project.canvasConfig.imageScale ?? 1,
      };
      const importedDimensions: CanvasDimensions = {
        physicalWidthMm:
          project.canvasConfig.physicalWidthMm ?? DEFAULT_CANVAS.physicalWidthMm,
        physicalHeightMm:
          project.canvasConfig.physicalHeightMm ?? DEFAULT_CANVAS.physicalHeightMm,
      };
      latestImageTransformRef.current = importedTransform;
      latestCanvasDimensionsRef.current = importedDimensions;
      setCanvasConfig({ ...DEFAULT_CANVAS, ...project.canvasConfig });
      if (project.costSettings) setCostSettings(project.costSettings);
      const importedIds = project.sequins.map((s) => s.id);
      latestSequinsRef.current = project.sequins;
      latestPlacedIdsRef.current = importedIds;
      setSequins(project.sequins);
      setSelectedSequinId(null);
      historyRef.current = [
        {
          sequins: project.sequins,
          placedIds: importedIds,
          imageTransform: importedTransform,
          canvasDimensions: importedDimensions,
        },
      ];
      historyIdxRef.current = 0;
      syncHistoryMeta();
      if (project.imageDataUrl) {
        loadDataUrlIntoCanvas(
          project.imageDataUrl,
          project.canvasConfig.physicalWidthMm
        );
      }
    },
    [loadDataUrlIntoCanvas, syncHistoryMeta]
  );

  const analysisCacheKey = useMemo(() => {
    const imgSig = imageDataUrl
      ? `${imageDataUrl.length}:${imageDataUrl.slice(0, 64)}:${imageDataUrl.slice(-32)}`
      : 'none';
    return `${imgSig}|${canvasConfig.physicalWidthMm}|${canvasConfig.physicalHeightMm}|${canvasConfig.imageOffsetXMm ?? 0}|${canvasConfig.imageOffsetYMm ?? 0}|${canvasConfig.imageScale ?? 1}`;
  }, [
    canvasConfig.imageOffsetXMm,
    canvasConfig.imageOffsetYMm,
    canvasConfig.imageScale,
    canvasConfig.physicalHeightMm,
    canvasConfig.physicalWidthMm,
    imageDataUrl,
  ]);

  const cachedAnalysis = analysisCache[analysisCacheKey] ?? null;

  const handleSaveAnalysis = useCallback(
    (analysis: AiAnalysisResult) => {
      setAnalysisCache((prev) => ({
        ...prev,
        [analysisCacheKey]: analysis,
      }));
    },
    [analysisCacheKey]
  );

  const handleChangeInventory = useCallback((next: InventoryProfile) => {
    setInventory(next);
    saveInventoryProfile(next);
  }, []);

  const handleApplyAiSequins = useCallback(
    (items: SequinItem[], replaceExisting: boolean) => {
      if (items.length === 0) return;
      const next = replaceExisting
        ? items
        : [...latestSequinsRef.current, ...items];
      const nextIds = replaceExisting
        ? items.map((s) => s.id)
        : [...latestPlacedIdsRef.current, ...items.map((s) => s.id)];
      latestSequinsRef.current = next;
      latestPlacedIdsRef.current = nextIds;
      setSequins(next);
      setSelectedSequinId(null);
      commitHistorySnapshot(next, nextIds);
    },
    [commitHistorySnapshot]
  );

  const handleRecalculateAiRegion = useCallback(
    async (
      polygonMm: PointMm[],
      options: {
        overlapPercent: number;
        preferredSize: 'auto' | SequinDiameter | '3-4';
        flowMode: AiFlowMode;
      }
    ): Promise<boolean> => {
      if (!refImage || !imageData) {
        setRegionError('Сначала загрузите фото на холст.');
        return false;
      }
      setRegionError(null);

      let analysisToUse = cachedAnalysis;
      if (!analysisToUse) {
        setIsRecalculatingRegion(true);
        try {
          const alignedDataUrl = prepareCanvasAlignedImageDataUrl(
            refImage,
            canvasConfig.physicalWidthMm,
            canvasConfig.physicalHeightMm,
            canvasConfig.imageOffsetXMm ?? 0,
            canvasConfig.imageOffsetYMm ?? 0,
            canvasConfig.imageScale ?? 1,
            768
          );
          const res = await fetch('/api/ai-autofill', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageDataUrl: alignedDataUrl,
              physicalWidthMm: canvasConfig.physicalWidthMm,
              physicalHeightMm: canvasConfig.physicalHeightMm,
              fillScope: 'full-canvas',
            }),
          });
          const data = (await res.json()) as AiAnalysisResult & { error?: string };
          if (!res.ok) {
            throw new Error(data.error || 'Ошибка ИИ-анализа.');
          }
          analysisToUse = data;
          handleSaveAnalysis(data);
        } catch (err: unknown) {
          setRegionError(
            err instanceof Error ? err.message : 'Не удалось проанализировать область.'
          );
          setIsRecalculatingRegion(false);
          return false;
        }
        setIsRecalculatingRegion(false);
      }

      const outsideSequins = latestSequinsRef.current.filter(
        (s) => !pointInPolygon(s.xMm, s.yMm, polygonMm)
      );

      const recalculated = solveAiAutoFillVariant({
        variantId: 'balanced',
        analysis: analysisToUse,
        imageData,
        physicalWidthMm: canvasConfig.physicalWidthMm,
        physicalHeightMm: canvasConfig.physicalHeightMm,
        imageOffsetXMm: canvasConfig.imageOffsetXMm ?? 0,
        imageOffsetYMm: canvasConfig.imageOffsetYMm ?? 0,
        imageScale: canvasConfig.imageScale ?? 1,
        inventory,
        scope: 'full-canvas',
        overlapPercent: options.overlapPercent,
        flowMode: options.flowMode,
        colorSmoothness: aiColorSmoothness,
        existingOutsideSequins: outsideSequins,
        regionPolygonMm: polygonMm,
        preferredRegionSize: options.preferredSize,
      });

      const nextSequins = [...outsideSequins, ...recalculated.sequins];
      const nextIds = nextSequins.map((s) => s.id);
      latestSequinsRef.current = nextSequins;
      latestPlacedIdsRef.current = nextIds;
      setSequins(nextSequins);
      setSelectedSequinId(null);
      commitHistorySnapshot(nextSequins, nextIds);
      return true;
    },
    [
      aiColorSmoothness,
      cachedAnalysis,
      canvasConfig.imageOffsetXMm,
      canvasConfig.imageOffsetYMm,
      canvasConfig.imageScale,
      canvasConfig.physicalHeightMm,
      canvasConfig.physicalWidthMm,
      commitHistorySnapshot,
      handleSaveAnalysis,
      imageData,
      inventory,
      refImage,
    ]
  );

  const bom = useMemo(
    () => calculateBom(sequins, costSettings),
    [costSettings, sequins]
  );

  const aspectRatio = useMemo(() => {
    if (imageNaturalSize.height === 0) return 1;
    return imageNaturalSize.width / imageNaturalSize.height;
  }, [imageNaturalSize]);

  return (
    <div
      className="flex flex-col h-[100dvh] w-full overflow-hidden bg-[#111318] text-[#F4F5F7]"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        const file = e.dataTransfer.files?.[0];
        if (file && file.type.startsWith('image/')) {
          handleUploadImage(file);
        }
      }}
    >
      {/* Hidden global file input for topbar quick upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleUploadImage(file);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Top Bar (3-zone contract, <= 52px height) */}
      <header className="h-12 lg:h-[52px] shrink-0 bg-[#181B22] border-b border-white/10 px-4 lg:px-5 flex items-center justify-between gap-3 xl:gap-6 z-30">
        {/* Zone 1: Brand wordmark + Left Sidebar Toggle (Desktop) */}
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-base lg:text-lg font-bold tracking-tight text-[#F4F5F7] whitespace-nowrap shrink-0">
            Alevtinelle Studio
          </span>
          <button
            type="button"
            onClick={() => setShowLeftPanel((v) => !v)}
            aria-pressed={showLeftPanel}
            title={
              showLeftPanel
                ? 'Скрыть панель «Кисть и цвета»'
                : 'Показать панель «Кисть и цвета»'
            }
            className={`hidden lg:inline-flex min-h-[32px] px-2.5 rounded-lg items-center gap-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              showLeftPanel
                ? 'bg-white/5 border-white/10 text-[#CBD2DE] hover:text-white hover:bg-white/10'
                : 'bg-[#E2B86B]/15 border-[#E2B86B]/45 text-[#E2B86B] hover:bg-[#E2B86B]/25'
            }`}
          >
            {showLeftPanel ? (
              <PanelLeftClose className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <PanelLeftOpen className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>Кисть и цвета</span>
          </button>
        </div>

        {/* Zone 2: Concise single-line actions */}
        <nav className="hidden lg:flex items-center gap-3.5 xl:gap-5 text-xs font-medium text-[#CBD2DE]">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <ImageIcon className="w-3.5 h-3.5 text-[#E2B86B]" />
            <span>Загрузить фото</span>
          </button>
          <button
            type="button"
            onClick={() => setStockOpen(true)}
            title="Найти и загрузить фото из Pexels или Unsplash"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <Search className="w-3.5 h-3.5 text-[#E2B86B]" />
            <span>Фотосток</span>
          </button>
          <button
            type="button"
            onClick={() => setAiOpen(true)}
            title="Автоматически заполнить изображение пайетками по остаткам склада"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 text-[#E2B86B]"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>ИИ-схема</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setCanvasConfig((c) => ({
                ...c,
                viewMode: c.viewMode === 'realistic' ? 'schematic' : 'realistic',
              }))
            }
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Вид: {canvasConfig.viewMode === 'realistic' ? 'Реализм' : 'Схема'}
          </button>
          <button
            type="button"
            onClick={handleUndo}
            disabled={!historyMeta.canUndo}
            title={
              brush.tool === 'line'
                ? 'Отменить последнее действие целиком (Ctrl+Z). В режиме «Дорожка» клавиша Esc удаляет последнюю пайетку по одной'
                : 'Отменить последнее нанесение (Esc или Ctrl+Z)'
            }
            className="hover:text-white disabled:opacity-35 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Отменить</span>
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!historyMeta.canRedo}
            className="hover:text-white disabled:opacity-35 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1"
          >
            <Redo2 className="w-3.5 h-3.5" />
            <span>Повторить</span>
          </button>
        </nav>

        {/* Zone 3: Right Panel Toggle (Desktop) + Mobile Undo/Redo + Primary CTA */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowRightPanel((v) => !v)}
            aria-pressed={showRightPanel}
            title={
              showRightPanel
                ? 'Скрыть панель «Смета»'
                : 'Показать панель «Смета»'
            }
            className={`hidden lg:inline-flex min-h-[32px] px-2.5 rounded-lg items-center gap-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              showRightPanel
                ? 'bg-white/5 border-white/10 text-[#CBD2DE] hover:text-white hover:bg-white/10'
                : 'bg-[#E2B86B]/15 border-[#E2B86B]/45 text-[#E2B86B] hover:bg-[#E2B86B]/25'
            }`}
          >
            <span>Смета</span>
            {showRightPanel ? (
              <PanelRightClose className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <PanelRightOpen className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>
          <button
            type="button"
            onClick={handleUndo}
            disabled={!historyMeta.canUndo}
            aria-label="Отменить"
            className="lg:hidden min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[#CBD2DE] disabled:opacity-30 hover:bg-white/10"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!historyMeta.canRedo}
            aria-label="Повторить"
            className="lg:hidden min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[#CBD2DE] disabled:opacity-30 hover:bg-white/10"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[#E2B86B] hover:bg-[#EBCA88] text-xs font-semibold text-[#111318] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Экспорт</span>
          </button>
        </div>
      </header>

      {/* Main 3-column Studio Workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Sidebar (Desktop, collapsible) */}
        {showLeftPanel && (
          <aside className="hidden lg:block w-[296px] shrink-0 bg-[#181B22] border-r border-white/10 overflow-y-auto">
            <ToolSidebar
              brush={brush}
              onChangeBrush={(patch) => {
                if (patch.tool && patch.tool !== 'eraser') {
                  lastDrawToolRef.current = patch.tool;
                }
                setBrush((b) => ({ ...b, ...patch }));
                if (patch.tool) setInteractionMode('draw');
              }}
            />
          </aside>
        )}

        {/* Center Interactive Canvas */}
        <main className="flex-1 min-w-0 flex flex-col relative">
          <SequinCanvas
            config={canvasConfig}
            brush={brush}
            sequins={sequins}
            selectedSequinId={selectedSequinId}
            refImage={refImage}
            imageData={imageData}
            interactionMode={interactionMode}
            onChangeInteractionMode={setInteractionMode}
            onActivateDrawMode={handleActivateDrawMode}
            onToggleEraser={handleToggleEraser}
            onChangeConfig={handleChangeCanvasConfig}
            onSelectSequin={setSelectedSequinId}
            onMoveSequin={handleMoveSequin}
            onUpdateSelectedSequin={handleUpdateSelectedSequin}
            onUpdateSequinsBatch={handleUpdateSequinsBatch}
            onScaleProject={handleScaleProject}
            scaleIncludeSequins={scaleIncludeSequins}
            onChangeScaleIncludeSequins={setScaleIncludeSequins}
            hasSequins={sequins.length > 0}
            onDeleteSelectedSequin={handleDeleteSelectedSequin}
            onReorderSelectedSequin={handleReorderSelectedSequin}
            onAddSequins={handleAddSequins}
            onEraseAt={handleEraseAt}
            onEndStroke={() => commitHistorySnapshot()}
            onPickEyedropper={(picked) => {
              setBrush((b) => ({
                ...b,
                series: picked.series ?? 'custom',
                colorCode: picked.colorCode,
                colorHex: picked.colorHex,
                colorName: picked.colorName,
                tool: 'line',
              }));
              setInteractionMode('draw');
            }}
            onRecalculateAiRegion={handleRecalculateAiRegion}
            isRecalculatingRegion={isRecalculatingRegion}
            regionError={regionError}
            externalModalOpen={aiOpen || stockOpen || exportOpen}
          />
        </main>

        {/* Right Sidebar (Desktop, collapsible) */}
        {showRightPanel && (
          <aside className="hidden lg:block w-[320px] shrink-0 bg-[#181B22] border-l border-white/10 overflow-y-auto">
            <SpecSidebar
              config={canvasConfig}
              onChangeConfig={handleChangeCanvasConfig}
              costSettings={costSettings}
              onChangeCostSettings={(patch) =>
                setCostSettings((cs) => ({ ...cs, ...patch }))
              }
              bom={bom}
              aspectRatio={aspectRatio}
              sequinsCount={sequins.length}
              hasImage={Boolean(refImage)}
              scaleIncludeSequins={scaleIncludeSequins}
              onChangeScaleIncludeSequins={setScaleIncludeSequins}
              onScaleProject={handleScaleProject}
              onStartPhotoCalibration={() => setInteractionMode('calibrate-photo')}
              isCalibratingPhoto={interactionMode === 'calibrate-photo'}
              onUploadImage={handleUploadImage}
              onOpenStockPhotos={() => setStockOpen(true)}
              onOpenAiAutoFill={() => setAiOpen(true)}
              onSelectTemplate={handleSelectTemplate}
              onClearSequins={handleClearSequins}
              onImportProject={handleImportProject}
            />
          </aside>
        )}
      </div>

      {/* Mobile Bottom Thumb-Zone Bar (h-14 = 56px, keeps total sticky < 15%) */}
      <nav className="lg:hidden h-14 shrink-0 bg-[#181B22]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-3 items-center px-2 z-30">
        <button
          type="button"
          onClick={() =>
            setMobileSheet((s) => (s === 'tools' ? 'none' : 'tools'))
          }
          className={`min-h-[44px] rounded-xl flex items-center justify-center gap-2 text-xs font-medium transition-colors whitespace-nowrap ${
            mobileSheet === 'tools'
              ? 'bg-[#E2B86B]/15 text-[#E2B86B]'
              : 'text-[#CBD2DE]'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4 shrink-0" />
          <span>Кисть и цвета</span>
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="min-h-[44px] rounded-xl flex items-center justify-center gap-2 text-xs font-medium text-[#CBD2DE] active:bg-white/10 whitespace-nowrap"
        >
          <ImageIcon className="w-4 h-4 shrink-0 text-[#E2B86B]" />
          <span>Фото</span>
        </button>

        <button
          type="button"
          onClick={() =>
            setMobileSheet((s) => (s === 'spec' ? 'none' : 'spec'))
          }
          className={`min-h-[44px] rounded-xl flex items-center justify-center gap-2 text-xs font-medium transition-colors whitespace-nowrap ${
            mobileSheet === 'spec'
              ? 'bg-[#E2B86B]/15 text-[#E2B86B]'
              : 'text-[#CBD2DE]'
          }`}
        >
          <ClipboardList className="w-4 h-4 shrink-0" />
          <span className="font-mono tabular-nums">Смета ({bom.totalCount})</span>
        </button>
      </nav>

      {/* Mobile Bottom Sheet Drawer */}
      {mobileSheet !== 'none' && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/55 backdrop-blur-xs flex flex-col justify-end"
          onClick={() => setMobileSheet('none')}
        >
          <div
            className="w-full max-h-[75dvh] rounded-t-3xl bg-[#181B22] border-t border-white/15 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 shrink-0">
              <span className="text-sm font-semibold text-white">
                {mobileSheet === 'tools'
                  ? 'Инструменты и серии пайеток'
                  : 'Подложка и спецификация'}
              </span>
              <button
                type="button"
                onClick={() => setMobileSheet('none')}
                aria-label="Свернуть панель"
                className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-[#9AA3B2] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto flex-1 pb-6">
              {mobileSheet === 'tools' ? (
                <ToolSidebar
                  brush={brush}
                  onChangeBrush={(patch) => {
                    if (patch.tool && patch.tool !== 'eraser') {
                      lastDrawToolRef.current = patch.tool;
                    }
                    setBrush((b) => ({ ...b, ...patch }));
                    if (patch.tool) setInteractionMode('draw');
                  }}
                />
              ) : (
                <SpecSidebar
                  config={canvasConfig}
                  onChangeConfig={handleChangeCanvasConfig}
                  costSettings={costSettings}
                  onChangeCostSettings={(patch) =>
                    setCostSettings((cs) => ({ ...cs, ...patch }))
                  }
                  bom={bom}
                  aspectRatio={aspectRatio}
                  sequinsCount={sequins.length}
                  hasImage={Boolean(refImage)}
                  scaleIncludeSequins={scaleIncludeSequins}
                  onChangeScaleIncludeSequins={setScaleIncludeSequins}
                  onScaleProject={handleScaleProject}
                  onStartPhotoCalibration={() => {
                    setMobileSheet('none');
                    setInteractionMode('calibrate-photo');
                  }}
                  isCalibratingPhoto={interactionMode === 'calibrate-photo'}
                  onUploadImage={handleUploadImage}
                  onOpenStockPhotos={() => {
                    setMobileSheet('none');
                    setStockOpen(true);
                  }}
                  onOpenAiAutoFill={() => {
                    setMobileSheet('none');
                    setAiOpen(true);
                  }}
                  onSelectTemplate={handleSelectTemplate}
                  onClearSequins={handleClearSequins}
                  onImportProject={(project) => {
                    handleImportProject(project);
                    setMobileSheet('none');
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Drag & Drop File Overlay */}
      {isDraggingFile && (
        <div className="fixed inset-0 z-50 bg-[#111318]/85 backdrop-blur-sm border-2 border-dashed border-[#E2B86B] m-4 rounded-2xl flex items-center justify-center pointer-events-none">
          <div className="text-center space-y-2">
            <ImageIcon className="w-10 h-10 text-[#E2B86B] mx-auto" />
            <p className="text-base font-semibold text-white">
              Отпустите изображение для загрузки на холст
            </p>
          </div>
        </div>
      )}

      {/* AI Auto-Fill Modal */}
      <AiAutoFillModal
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        config={canvasConfig}
        refImage={refImage}
        imageData={imageData}
        existingSequinsCount={sequins.length}
        inventory={inventory}
        onChangeInventory={handleChangeInventory}
        cachedAnalysis={cachedAnalysis}
        onSaveAnalysis={handleSaveAnalysis}
        scope={aiScope}
        onChangeScope={setAiScope}
        overlapPercent={aiOverlapPercent}
        onChangeOverlapPercent={setAiOverlapPercent}
        flowMode={aiFlowMode}
        onChangeFlowMode={setAiFlowMode}
        colorSmoothness={aiColorSmoothness}
        onChangeColorSmoothness={setAiColorSmoothness}
        onApplySequins={handleApplyAiSequins}
      />

      {/* Stock Photos Modal (Pexels & Unsplash) */}
      <StockPhotoModal
        open={stockOpen}
        onClose={() => setStockOpen(false)}
        onSelectDataUrl={handleSelectStockPhoto}
      />

      {/* Export Modal */}
      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        config={canvasConfig}
        costSettings={costSettings}
        sequins={sequins}
        bom={bom}
        refImage={refImage}
        imageDataUrl={imageDataUrl}
        imageNaturalSize={imageNaturalSize}
        onImportProject={handleImportProject}
      />
    </div>
  );
}

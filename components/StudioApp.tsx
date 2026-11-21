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
} from 'lucide-react';
import { calculateBom } from '@/lib/bom-calculator';
import { SEQUIN_PALETTES, SERIES_INFO } from '@/lib/sequin-palettes';
import { STARTER_TEMPLATES } from '@/lib/starter-templates';
import {
  BrushConfig,
  CanvasConfig,
  CanvasInteractionMode,
  CostSettings,
  SequinItem,
  SerializedProject,
} from '@/lib/sequin-types';
import ExportModal from './ExportModal';
import SequinCanvas from './SequinCanvas';
import SpecSidebar from './SpecSidebar';
import ToolSidebar from './ToolSidebar';

const STORAGE_KEY = 'paillette_atelier_autosave_v1';

const DEFAULT_BRUSH: BrushConfig = {
  tool: 'line',
  diameterMm: 3,
  mixSizes: [2, 3, 4],
  overlapPercent: 35,
  zOrder: 'top',
  series: 'metallizzati',
  colorHex: SEQUIN_PALETTES.metallizzati[2].hex, // Классическое золото
  colorName: SEQUIN_PALETTES.metallizzati[2].name,
  colorOpacity: SERIES_INFO.metallizzati.defaultOpacity,
  autoColorMode: 'off',
  mixBrushRadiusMm: 10,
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

  // Undo / Redo snapshots
  const historyRef = useRef<SequinItem[][]>([[]]);
  const historyIdxRef = useRef<number>(0);
  const [historyMeta, setHistoryMeta] = useState({ canUndo: false, canRedo: false });
  const latestSequinsRef = useRef<SequinItem[]>(sequins);

  // Reference image state
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [refImage, setRefImage] = useState<HTMLImageElement | null>(null);
  const [imageData, setImageData] = useState<ImageData | null>(null);
  const [imageNaturalSize, setImageNaturalSize] = useState({ width: 800, height: 680 });

  const [exportOpen, setExportOpen] = useState(false);
  const [mobileSheet, setMobileSheet] = useState<MobileSheet>('none');
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const syncHistoryMeta = useCallback(() => {
    setHistoryMeta({
      canUndo: historyIdxRef.current > 0,
      canRedo: historyIdxRef.current < historyRef.current.length - 1,
    });
  }, []);

  const commitHistorySnapshot = useCallback(
    (snapshot?: SequinItem[]) => {
      const target = snapshot ?? latestSequinsRef.current;
      const sliced = historyRef.current.slice(0, historyIdxRef.current + 1);
      // Avoid duplicate empty or identical length if unchanged reference
      if (sliced[sliced.length - 1] === target) return;
      const next = [...sliced, target].slice(-40);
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
    latestSequinsRef.current = restored;
    setSequins(restored);
    setSelectedSequinId((cur) =>
      cur && restored.some((s) => s.id === cur) ? cur : null
    );
    syncHistoryMeta();
  }, [syncHistoryMeta]);

  const handleRedo = useCallback(() => {
    if (historyIdxRef.current >= historyRef.current.length - 1) return;
    historyIdxRef.current += 1;
    const restored = historyRef.current[historyIdxRef.current];
    latestSequinsRef.current = restored;
    setSequins(restored);
    setSelectedSequinId((cur) =>
      cur && restored.some((s) => s.id === cur) ? cur : null
    );
    syncHistoryMeta();
  }, [syncHistoryMeta]);

  // Keyboard shortcuts: Ctrl+Z / Ctrl+Shift+Z / Esc -> Undo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Escape') {
        if (exportOpen) {
          setExportOpen(false);
          return;
        }
        if (mobileSheet !== 'none') {
          setMobileSheet('none');
          return;
        }
        e.preventDefault();
        handleUndo();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exportOpen, handleRedo, handleUndo, mobileSheet]);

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
          return {
            ...prev,
            physicalWidthMm: targetW,
            physicalHeightMm: Math.round((targetW / aspect) * 10) / 10,
          };
        });
      };
      img.src = dataUrl;
    },
    []
  );

  // Restore autosave or load starter template
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as SerializedProject;
          if (parsed && Array.isArray(parsed.sequins) && parsed.canvasConfig) {
            setCanvasConfig({
              ...DEFAULT_CANVAS,
              ...parsed.canvasConfig,
            });
            if (parsed.costSettings) setCostSettings(parsed.costSettings);
            latestSequinsRef.current = parsed.sequins;
            setSequins(parsed.sequins);
            historyRef.current = [parsed.sequins];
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
          setCanvasConfig((c) => ({
            ...c,
            imageOffsetXMm: 0,
            imageOffsetYMm: 0,
            imageScale: 1,
          }));
          loadDataUrlIntoCanvas(reader.result);
        }
      };
      reader.readAsDataURL(file);
    },
    [loadDataUrlIntoCanvas]
  );

  const handleSelectTemplate = useCallback(
    (templateId: string) => {
      const tpl = STARTER_TEMPLATES.find((t) => t.id === templateId);
      if (tpl) {
        setCanvasConfig((c) => ({
          ...c,
          imageOffsetXMm: 0,
          imageOffsetYMm: 0,
          imageScale: 1,
        }));
        loadDataUrlIntoCanvas(tpl.generateDataUrl(), tpl.defaultWidthMm);
      }
    },
    [loadDataUrlIntoCanvas]
  );

  const handleAddSequins = useCallback(
    (items: SequinItem[], zOrder: 'top' | 'bottom') => {
      if (items.length === 0) return;
      setSequins((prev) => {
        const next = zOrder === 'top' ? [...prev, ...items] : [...items, ...prev];
        latestSequinsRef.current = next;
        return next;
      });
    },
    []
  );

  const handleEraseAt = useCallback((xMm: number, yMm: number, radiusMm: number) => {
    setSequins((prev) => {
      const next = prev.filter((s) => {
        const hitDist = radiusMm + s.diameterMm / 2;
        return Math.hypot(s.xMm - xMm, s.yMm - yMm) > hitDist;
      });
      latestSequinsRef.current = next;
      return next;
    });
  }, []);

  const handleMoveSequin = useCallback((id: string, xMm: number, yMm: number) => {
    setSequins((prev) => {
      const next = prev.map((s) => (s.id === id ? { ...s, xMm, yMm } : s));
      latestSequinsRef.current = next;
      return next;
    });
  }, []);

  const handleUpdateSelectedSequin = useCallback(
    (id: string, patch: Partial<SequinItem>) => {
      setSequins((prev) => {
        const next = prev.map((s) => (s.id === id ? { ...s, ...patch } : s));
        latestSequinsRef.current = next;
        commitHistorySnapshot(next);
        return next;
      });
    },
    [commitHistorySnapshot]
  );

  const handleDeleteSelectedSequin = useCallback(
    (id: string) => {
      setSequins((prev) => {
        const next = prev.filter((s) => s.id !== id);
        latestSequinsRef.current = next;
        commitHistorySnapshot(next);
        return next;
      });
      setSelectedSequinId((cur) => (cur === id ? null : cur));
    },
    [commitHistorySnapshot]
  );

  const handleReorderSelectedSequin = useCallback(
    (id: string, to: 'front' | 'back') => {
      setSequins((prev) => {
        const target = prev.find((s) => s.id === id);
        if (!target) return prev;
        const rest = prev.filter((s) => s.id !== id);
        const next = to === 'front' ? [...rest, target] : [target, ...rest];
        latestSequinsRef.current = next;
        commitHistorySnapshot(next);
        return next;
      });
    },
    [commitHistorySnapshot]
  );

  const handleClearSequins = useCallback(() => {
    latestSequinsRef.current = [];
    setSequins([]);
    setSelectedSequinId(null);
    commitHistorySnapshot([]);
  }, [commitHistorySnapshot]);

  const handleImportProject = useCallback(
    (project: SerializedProject) => {
      setCanvasConfig({ ...DEFAULT_CANVAS, ...project.canvasConfig });
      if (project.costSettings) setCostSettings(project.costSettings);
      latestSequinsRef.current = project.sequins;
      setSequins(project.sequins);
      setSelectedSequinId(null);
      historyRef.current = [project.sequins];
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
      <header className="h-12 lg:h-[52px] shrink-0 bg-[#181B22] border-b border-white/10 px-4 lg:px-6 flex items-center justify-between gap-8 z-30">
        {/* Zone 1: Brand wordmark */}
        <span className="text-base lg:text-lg font-bold tracking-tight text-[#F4F5F7] whitespace-nowrap shrink-0">
          Пайетка Студия
        </span>

        {/* Zone 2: Concise single-line actions */}
        <nav className="hidden lg:flex items-center gap-6 text-xs font-medium text-[#CBD2DE]">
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
            title="Отменить последнее нанесение (Esc или Ctrl+Z)"
            className="hover:text-white disabled:opacity-35 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Отменить (Esc)</span>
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

        {/* Zone 3: Mobile Undo/Redo + Primary CTA */}
        <div className="flex items-center gap-1.5 shrink-0">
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
        {/* Left Sidebar (Desktop) */}
        <aside className="hidden lg:block w-[296px] shrink-0 bg-[#181B22] border-r border-white/10 overflow-y-auto">
          <ToolSidebar
            brush={brush}
            onChangeBrush={(patch) => {
              setBrush((b) => ({ ...b, ...patch }));
              if (patch.tool) setInteractionMode('draw');
            }}
          />
        </aside>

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
            onChangeConfig={(patch) => setCanvasConfig((c) => ({ ...c, ...patch }))}
            onSelectSequin={setSelectedSequinId}
            onMoveSequin={handleMoveSequin}
            onUpdateSelectedSequin={handleUpdateSelectedSequin}
            onDeleteSelectedSequin={handleDeleteSelectedSequin}
            onReorderSelectedSequin={handleReorderSelectedSequin}
            onAddSequins={handleAddSequins}
            onEraseAt={handleEraseAt}
            onEndStroke={() => commitHistorySnapshot()}
            onPickEyedropper={(picked) => {
              setBrush((b) => ({
                ...b,
                series: picked.series ?? 'custom',
                colorHex: picked.colorHex,
                colorName: picked.colorName,
                tool: 'line',
              }));
              setInteractionMode('draw');
            }}
          />
        </main>

        {/* Right Sidebar (Desktop) */}
        <aside className="hidden lg:block w-[320px] shrink-0 bg-[#181B22] border-l border-white/10 overflow-y-auto">
          <SpecSidebar
            config={canvasConfig}
            onChangeConfig={(patch) => setCanvasConfig((c) => ({ ...c, ...patch }))}
            costSettings={costSettings}
            onChangeCostSettings={(patch) =>
              setCostSettings((cs) => ({ ...cs, ...patch }))
            }
            bom={bom}
            aspectRatio={aspectRatio}
            onUploadImage={handleUploadImage}
            onSelectTemplate={handleSelectTemplate}
            onClearSequins={handleClearSequins}
          />
        </aside>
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
                    setBrush((b) => ({ ...b, ...patch }));
                    if (patch.tool) setInteractionMode('draw');
                  }}
                />
              ) : (
                <SpecSidebar
                  config={canvasConfig}
                  onChangeConfig={(patch) =>
                    setCanvasConfig((c) => ({ ...c, ...patch }))
                  }
                  costSettings={costSettings}
                  onChangeCostSettings={(patch) =>
                    setCostSettings((cs) => ({ ...cs, ...patch }))
                  }
                  bom={bom}
                  aspectRatio={aspectRatio}
                  onUploadImage={handleUploadImage}
                  onSelectTemplate={handleSelectTemplate}
                  onClearSequins={handleClearSequins}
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

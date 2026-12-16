'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Wand2,
  X,
  Check,
  RefreshCw,
  AlertCircle,
  Loader2,
  Layers,
  SlidersHorizontal,
} from 'lucide-react';
import {
  getAvailableStockEntries,
  prepareCanvasAlignedImageDataUrl,
  solveAiAutoFillVariant,
} from '@/lib/ai-autofill-solver';
import {
  getSwatchBackground,
  SEQUIN_PALETTES,
  SERIES_INFO,
} from '@/lib/sequin-palettes';
import { renderComposition } from '@/lib/sequin-renderer';
import {
  AiAnalysisResult,
  AiFillScope,
  AiFlowMode,
  AiVariantId,
  AiVariantPreview,
  CanvasConfig,
  InventoryProfile,
  SequinDiameter,
  SequinItem,
  StockSeriesKey,
} from '@/lib/sequin-types';

interface AiAutoFillModalProps {
  open: boolean;
  onClose: () => void;
  config: CanvasConfig;
  refImage: HTMLImageElement | HTMLCanvasElement | null;
  imageData: ImageData | null;
  existingSequinsCount: number;
  inventory: InventoryProfile;
  onChangeInventory: (next: InventoryProfile) => void;
  cachedAnalysis: AiAnalysisResult | null;
  onSaveAnalysis: (analysis: AiAnalysisResult) => void;
  scope: AiFillScope;
  onChangeScope: (scope: AiFillScope) => void;
  overlapPercent: number;
  onChangeOverlapPercent: (val: number) => void;
  flowMode: AiFlowMode;
  onChangeFlowMode: (mode: AiFlowMode) => void;
  colorSmoothness: number;
  onChangeColorSmoothness: (val: number) => void;
  onApplySequins: (items: SequinItem[], replaceExisting: boolean) => void;
}

const SERIES_KEYS: StockSeriesKey[] = ['opaline', 'satinati', 'metallizzati'];
const DIAMETERS: SequinDiameter[] = [2, 3, 4];

function VariantThumbnail({
  config,
  sequins,
  refImage,
}: {
  config: CanvasConfig;
  sequins: SequinItem[];
  refImage: HTMLImageElement | HTMLCanvasElement | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const wCss = 260;
    const ratio = config.physicalHeightMm / Math.max(1, config.physicalWidthMm);
    const hCss = Math.max(120, Math.min(210, Math.round(wCss * ratio)));

    canvas.width = Math.round(wCss * dpr);
    canvas.height = Math.round(hCss * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    renderComposition(ctx, canvas.width, canvas.height, config, sequins, refImage, {
      showGrid: false,
      overrideViewMode: 'realistic',
      overrideImageOpacity: Math.min(35, config.imageOpacity),
    });
  }, [config, refImage, sequins]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full aspect-[4/3] rounded-lg border border-white/10 bg-[#111318] object-contain block"
    />
  );
}

export default function AiAutoFillModal({
  open,
  onClose,
  config,
  refImage,
  imageData,
  existingSequinsCount,
  inventory,
  onChangeInventory,
  cachedAnalysis,
  onSaveAnalysis,
  scope,
  onChangeScope,
  overlapPercent,
  onChangeOverlapPercent,
  flowMode,
  onChangeFlowMode,
  colorSmoothness,
  onChangeColorSmoothness,
  onApplySequins,
}: AiAutoFillModalProps) {
  const [activeSeriesTab, setActiveSeriesTab] = useState<StockSeriesKey>('metallizzati');
  const [variantCount, setVariantCount] = useState<1 | 2 | 3>(3);
  const [selectedVariantId, setSelectedVariantId] = useState<AiVariantId>('balanced');
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hasGeneratedOnce, setHasGeneratedOnce] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose, open]);

  const availableEntries = useMemo(
    () => getAvailableStockEntries(inventory),
    [inventory]
  );

  const seriesCounts = useMemo(() => {
    const counts: Record<StockSeriesKey, number> = {
      opaline: 0,
      satinati: 0,
      metallizzati: 0,
    };
    for (const s of SERIES_KEYS) {
      if (!inventory.enabledSeries[s]) continue;
      for (const c of SEQUIN_PALETTES[s]) {
        const entry = inventory.colors[c.id];
        if (entry?.enabled && entry.sizes.length > 0) counts[s] += 1;
      }
    }
    return counts;
  }, [inventory]);

  // Recompute the chosen 1, 2, or 3 artistic variants smoothly whenever analysis or business filters change
  const variants: AiVariantPreview[] = useMemo(() => {
    if (!open || !imageData || (!hasGeneratedOnce && !cachedAnalysis)) {
      return [];
    }
    if (availableEntries.length === 0) {
      return [];
    }
    const ids: AiVariantId[] =
      variantCount === 1
        ? ['balanced']
        : variantCount === 2
        ? ['balanced', 'fast-sparkle']
        : ['detailed', 'balanced', 'fast-sparkle'];
    return ids.map((variantId) =>
      solveAiAutoFillVariant({
        variantId,
        analysis: cachedAnalysis,
        imageData,
        physicalWidthMm: config.physicalWidthMm,
        physicalHeightMm: config.physicalHeightMm,
        imageOffsetXMm: config.imageOffsetXMm ?? 0,
        imageOffsetYMm: config.imageOffsetYMm ?? 0,
        imageScale: config.imageScale ?? 1,
        inventory,
        scope,
        overlapPercent,
        flowMode,
        colorSmoothness,
      })
    );
  }, [
    availableEntries.length,
    cachedAnalysis,
    colorSmoothness,
    config.imageOffsetXMm,
    config.imageOffsetYMm,
    config.imageScale,
    config.physicalHeightMm,
    config.physicalWidthMm,
    flowMode,
    hasGeneratedOnce,
    imageData,
    inventory,
    open,
    overlapPercent,
    scope,
    variantCount,
  ]);

  if (!open) return null;

  const toggleSeriesEnabled = (series: StockSeriesKey) => {
    onChangeInventory({
      ...inventory,
      enabledSeries: {
        ...inventory.enabledSeries,
        [series]: !inventory.enabledSeries[series],
      },
    });
  };

  const toggleColorEnabled = (colorId: string) => {
    const current = inventory.colors[colorId] ?? { enabled: true, sizes: [2, 3, 4] };
    onChangeInventory({
      ...inventory,
      colors: {
        ...inventory.colors,
        [colorId]: {
          ...current,
          enabled: !current.enabled,
          sizes: current.sizes.length > 0 ? current.sizes : [3, 4],
        },
      },
    });
  };

  const toggleColorDiameter = (colorId: string, d: SequinDiameter) => {
    const current = inventory.colors[colorId] ?? { enabled: true, sizes: [2, 3, 4] };
    const exists = current.sizes.includes(d);
    const nextSizes = exists
      ? current.sizes.filter((x) => x !== d)
      : [...current.sizes, d].sort((a, b) => a - b);

    onChangeInventory({
      ...inventory,
      colors: {
        ...inventory.colors,
        [colorId]: {
          enabled: nextSizes.length > 0,
          sizes: nextSizes.length > 0 ? nextSizes : [],
        },
      },
    });
  };

  const applySeriesBatch = (
    series: StockSeriesKey,
    enabled: boolean,
    sizes?: SequinDiameter[]
  ) => {
    const nextColors = { ...inventory.colors };
    for (const c of SEQUIN_PALETTES[series]) {
      const prev = nextColors[c.id] ?? { enabled: true, sizes: [2, 3, 4] };
      nextColors[c.id] = {
        enabled,
        sizes: sizes ? [...sizes] : prev.sizes.length > 0 ? prev.sizes : [2, 3, 4],
      };
    }
    onChangeInventory({
      ...inventory,
      enabledSeries: {
        ...inventory.enabledSeries,
        [series]: enabled || inventory.enabledSeries[series],
      },
      colors: nextColors,
    });
  };

  const runAiAnalysis = async (forceRefresh = false) => {
    if (!refImage || !imageData) {
      setErrorMsg('Сначала загрузите изображение на холст.');
      return;
    }
    if (availableEntries.length === 0) {
      setErrorMsg('Выберите хотя бы 1 серию и 1 цвет пайеток в наличии на складе.');
      return;
    }

    if (cachedAnalysis && !forceRefresh) {
      setHasGeneratedOnce(true);
      setErrorMsg(null);
      return;
    }

    setIsAnalyzing(true);
    setErrorMsg(null);
    try {
      const alignedDataUrl = prepareCanvasAlignedImageDataUrl(
        refImage,
        config.physicalWidthMm,
        config.physicalHeightMm,
        config.imageOffsetXMm ?? 0,
        config.imageOffsetYMm ?? 0,
        config.imageScale ?? 1,
        768
      );
      if (!alignedDataUrl) {
        throw new Error('Не удалось подготовить изображение к анализу.');
      }

      const res = await fetch('/api/ai-autofill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: alignedDataUrl,
          physicalWidthMm: config.physicalWidthMm,
          physicalHeightMm: config.physicalHeightMm,
          fillScope: scope,
        }),
      });

      const data = (await res.json()) as AiAnalysisResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Ошибка анализа изображения.');
      }

      onSaveAnalysis(data);
      setHasGeneratedOnce(true);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Не удалось выполнить ИИ-анализ.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const selectedVariant =
    variants.find((v) => v.id === selectedVariantId) ?? variants[0] ?? null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[92dvh] rounded-2xl bg-[#181B22] border border-white/15 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <Wand2 className="w-5 h-5 text-[#E2B86B] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-white truncate">
                ИИ-автозаполнение схемы по изображению
              </h2>
              <p className="text-xs text-[#9AA3B2] truncate">
                Подбор под реальные остатки серий (Opaline, Satinati, Metallizzati), диаметров и нахлёста
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно ИИ-автозаполнения"
            className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-[#9AA3B2] hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/10">
          {/* Left column: Business inventory filter + Fill scope + Overlap */}
          <div className="lg:col-span-5 p-5 space-y-5 overflow-y-auto">
            {/* 1. Zone of fill */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#9AA3B2]">
                1. Зона заполнения перед генерацией
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'full-canvas', label: 'Всё полотно', hint: 'Полная зашивка 100%' },
                    { id: 'subject-sparse-bg', label: 'Объект + фон', hint: 'Акценты по фону' },
                    { id: 'subject-only', label: 'Только объект', hint: 'Фон остаётся тканью' },
                  ] as Array<{ id: AiFillScope; label: string; hint: string }>
                ).map((item) => {
                  const active = scope === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onChangeScope(item.id)}
                      className={`min-h-[44px] px-2.5 py-2 rounded-lg text-left border transition-colors ${
                        active
                          ? 'bg-[#E2B86B]/15 border-[#E2B86B] text-white'
                          : 'bg-[#222630] border-white/10 text-[#CBD2DE] hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-semibold leading-tight">{item.label}</div>
                      <div className="text-[11px] text-[#8E97A8] mt-0.5">{item.hint}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Business inventory filter (Series + Color + Diameter) */}
            <div className="space-y-3 pt-4 border-t border-white/10">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#9AA3B2] flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#E2B86B]" />
                  <span>2. Мой склад в наличии</span>
                </div>
                <span className="text-xs font-mono tabular-nums text-[#E2B86B]">
                  {availableEntries.length} цв. активно
                </span>
              </div>

              {/* Series selection checkboxes + tab switcher */}
              <div className="grid grid-cols-3 gap-1.5">
                {SERIES_KEYS.map((s) => {
                  const seriesChecked = inventory.enabledSeries[s];
                  const isTab = activeSeriesTab === s;
                  return (
                    <div
                      key={s}
                      className={`rounded-lg border transition-colors ${
                        isTab
                          ? 'border-[#E2B86B] bg-[#222630]'
                          : 'border-white/10 bg-[#1B1F28] hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 px-2 py-2">
                        <input
                          type="checkbox"
                          checked={seriesChecked}
                          onChange={() => toggleSeriesEnabled(s)}
                          aria-label={`Включить серию ${SERIES_INFO[s].label}`}
                          className="accent-[#E2B86B] w-3.5 h-3.5 cursor-pointer shrink-0"
                        />
                        <button
                          type="button"
                          onClick={() => setActiveSeriesTab(s)}
                          className="flex-1 text-left min-w-0"
                        >
                          <div className="text-xs font-semibold text-white truncate">
                            {SERIES_INFO[s].label}
                          </div>
                          <div className="text-[10px] font-mono tabular-nums text-[#8E97A8]">
                            {seriesCounts[s]}/{SEQUIN_PALETTES[s].length} цв.
                          </div>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Batch actions for active series tab */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => applySeriesBatch(activeSeriesTab, true, [2, 3, 4])}
                  className="px-2.5 py-1.5 rounded-md bg-[#222630] hover:bg-[#2C3240] text-[11px] text-[#CBD2DE] transition-colors"
                >
                  Все 2/3/4 мм
                </button>
                <button
                  type="button"
                  onClick={() => applySeriesBatch(activeSeriesTab, true, [3, 4])}
                  className="px-2.5 py-1.5 rounded-md bg-[#222630] hover:bg-[#2C3240] text-[11px] text-[#CBD2DE] transition-colors"
                >
                  Только 3 и 4 мм
                </button>
                <button
                  type="button"
                  onClick={() => applySeriesBatch(activeSeriesTab, false)}
                  className="px-2.5 py-1.5 rounded-md bg-[#222630] hover:bg-rose-500/15 hover:text-rose-300 text-[11px] text-[#9AA3B2] transition-colors"
                >
                  Снять серию
                </button>
              </div>

              {/* Per-color & per-diameter toggles inside selected series */}
              <div
                className={`max-h-[210px] overflow-y-auto rounded-lg border border-white/10 bg-[#12151B] divide-y divide-white/5 ${
                  !inventory.enabledSeries[activeSeriesTab] ? 'opacity-50' : ''
                }`}
              >
                {SEQUIN_PALETTES[activeSeriesTab].map((color) => {
                  const entry = inventory.colors[color.id] ?? {
                    enabled: true,
                    sizes: [2, 3, 4],
                  };
                  const active = entry.enabled && entry.sizes.length > 0;
                  return (
                    <div
                      key={color.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 hover:bg-white/[0.03]"
                    >
                      <button
                        type="button"
                        onClick={() => toggleColorEnabled(color.id)}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left"
                      >
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            active
                              ? 'border-[#E2B86B] bg-[#E2B86B] text-[#111318]'
                              : 'border-white/25 bg-transparent'
                          }`}
                        >
                          {active && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                        <span
                          className="w-4 h-4 rounded-full border border-white/25 shrink-0"
                          style={{ background: getSwatchBackground(color.hex, color.series) }}
                        />
                        <span
                          className={`text-[11px] font-mono tabular-nums shrink-0 ${
                            active ? 'text-[#E2B86B]' : 'text-[#6E7687]'
                          }`}
                        >
                          {color.code}
                        </span>
                        <span
                          className={`text-xs truncate ${
                            active ? 'text-[#E6E9EF]' : 'text-[#737B8C]'
                          }`}
                        >
                          {color.name}
                        </span>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {DIAMETERS.map((d) => {
                          const hasSize = active && entry.sizes.includes(d);
                          return (
                            <button
                              key={d}
                              type="button"
                              onClick={() => toggleColorDiameter(color.id, d)}
                              title={`${color.code} ${color.name}: ${d} мм`}
                              className={`w-7 h-6 rounded text-[11px] font-mono tabular-nums transition-colors ${
                                hasSize
                                  ? 'bg-[#E2B86B]/20 text-[#E2B86B] border border-[#E2B86B]/50 font-semibold'
                                  : 'bg-[#1D212B] text-[#6E7687] border border-white/5 hover:text-[#CBD2DE]'
                              }`}
                            >
                              {d}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Max colors limit */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#CBD2DE]">Максимум цветов в схеме</span>
                  <span className="font-mono tabular-nums text-[#E2B86B]">
                    {inventory.maxColors === 0 ? 'Без лимита' : `${inventory.maxColors} цв.`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={3}
                    max={18}
                    step={1}
                    value={inventory.maxColors === 0 ? 18 : inventory.maxColors}
                    onChange={(e) =>
                      onChangeInventory({
                        ...inventory,
                        maxColors: Number(e.target.value),
                      })
                    }
                    className="flex-1 studio-slider"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onChangeInventory({
                        ...inventory,
                        maxColors: inventory.maxColors === 0 ? 8 : 0,
                      })
                    }
                    className={`px-2.5 py-1 rounded-md text-[11px] transition-colors ${
                      inventory.maxColors === 0
                        ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                        : 'bg-[#222630] text-[#CBD2DE] hover:text-white'
                    }`}
                  >
                    Все
                  </button>
                </div>
              </div>
            </div>

            {/* 3. Overlap, Flow Direction and Row Color Smoothness */}
            <div className="space-y-3 pt-4 border-t border-white/10">
              <div className="text-xs font-semibold text-[#9AA3B2] flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#E2B86B]" />
                <span>3. Нахлёст, укладка и ровность цвета</span>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-[#CBD2DE]">Нахлёст («чешуя»)</span>
                  <span className="font-mono tabular-nums text-[#E2B86B]">
                    {overlapPercent}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={55}
                  step={5}
                  value={overlapPercent}
                  onChange={(e) => onChangeOverlapPercent(Number(e.target.value))}
                  className="w-full studio-slider"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-[#CBD2DE]">Ровность цвета в ряду</span>
                  <span className="font-mono tabular-nums text-[#E2B86B]">
                    {colorSmoothness}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={colorSmoothness}
                  onChange={(e) => onChangeColorSmoothness(Number(e.target.value))}
                  className="w-full studio-slider"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'contour-flow', label: 'Рядами по форме' },
                    { id: 'contour-rings', label: 'Кольцами' },
                    { id: 'top-to-bottom', label: 'Чешуя ↓' },
                    { id: 'center-out', label: 'От центра' },
                    { id: 'hex-scale', label: 'Сетка' },
                  ] as Array<{ id: AiFlowMode; label: string }>
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => onChangeFlowMode(mode.id)}
                    className={`min-h-[34px] px-2 rounded-md text-xs transition-colors ${
                      flowMode === mode.id
                        ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                        : 'bg-[#222630] text-[#CBD2DE] hover:text-white'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right column: Generation & 1–3 Variants comparison */}
          <div className="lg:col-span-7 p-5 flex flex-col gap-4 bg-[#14171D]">
            {/* Generate Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white">
                  Предварительные варианты от ИИ
                </div>
                {cachedAnalysis ? (
                  <div
                    title={
                      cachedAnalysis.usedFallbackModel
                        ? `Использована резервная модель: ${
                            cachedAnalysis.modelUsed ?? 'gemini-3.1-flash-lite'
                          }`
                        : `Использована основная модель: ${
                            cachedAnalysis.modelUsed ?? 'gemini-4-hydrogen'
                          }`
                    }
                    className={`text-xs truncate cursor-help ${
                      cachedAnalysis.usedFallbackModel
                        ? 'text-amber-300/90'
                        : 'text-[#9AA3B2]'
                    }`}
                  >
                    Сюжет: {cachedAnalysis.subjectSummary} ·{' '}
                    {cachedAnalysis.usedFallbackModel
                      ? 'Быстрый резервный ИИ (основной был перегружен)'
                      : 'Разметка ИИ'}
                  </div>
                ) : hasGeneratedOnce ? (
                  <div
                    title="Локальный алгоритм по контурам и цветам изображения без обращения к Gemini API"
                    className="text-xs text-amber-300/90 truncate cursor-help"
                  >
                    Собрано без ИИ (только по контурам фото) — при желании повторите ИИ-анализ
                  </div>
                ) : (
                  <div className="text-xs text-[#9AA3B2] truncate">
                    {`Gemini проанализирует фото и соберёт ${
                      variantCount === 1 ? '1 схему' : `${variantCount} схемы`
                    } под ваш склад`}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div
                  className="inline-flex items-center gap-1 rounded-lg bg-[#222630] border border-white/10 p-1"
                  role="group"
                  aria-label="Количество эскизов"
                >
                  <span className="text-[11px] text-[#9AA3B2] pl-1.5 pr-1">
                    Эскизов:
                  </span>
                  {([1, 2, 3] as const).map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setVariantCount(count)}
                      aria-pressed={variantCount === count}
                      className={`min-w-[28px] h-7 px-2 rounded-md text-xs font-mono tabular-nums transition-colors ${
                        variantCount === count
                          ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                          : 'text-[#CBD2DE] hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {count}
                    </button>
                  ))}
                </div>
                {cachedAnalysis && (
                  <button
                    type="button"
                    disabled={isAnalyzing}
                    onClick={() => runAiAnalysis(true)}
                    title="Повторить ИИ-разметку заново"
                    className="min-h-[40px] px-3 rounded-lg bg-[#222630] hover:bg-[#2C3240] text-xs text-[#CBD2DE] flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} />
                    <span>Обновить анализ</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={isAnalyzing || !imageData}
                  onClick={() => runAiAnalysis(false)}
                  className="min-h-[40px] px-4 rounded-lg bg-[#E2B86B] hover:bg-[#EBCA88] text-xs font-semibold text-[#111318] flex items-center gap-2 disabled:opacity-50 transition-colors"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Анализирую фото...</span>
                    </>
                  ) : (
                    <>
                      <Wand2 className="w-4 h-4" />
                      <span>
                        {variantCount === 1
                          ? 'Сгенерировать 1 эскиз'
                          : `Сгенерировать ${variantCount} эскиза`}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex flex-col gap-2.5">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
                {imageData && availableEntries.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pl-6">
                    <button
                      type="button"
                      disabled={isAnalyzing}
                      onClick={() => runAiAnalysis(true)}
                      className="px-3 py-1.5 rounded-md bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-medium text-white transition-colors"
                    >
                      Повторить ИИ-анализ
                    </button>
                    <button
                      type="button"
                      disabled={isAnalyzing}
                      onClick={() => {
                        setErrorMsg(null);
                        setHasGeneratedOnce(true);
                      }}
                      className="px-3 py-1.5 rounded-md bg-[#E2B86B] hover:bg-[#EBCA88] text-xs font-semibold text-[#111318] transition-colors"
                    >
                      Собрать без ИИ (по контурам фото)
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* 1–3 Variants Grid */}
            {variants.length > 0 ? (
              <div
                className={`grid gap-3 flex-1 items-start ${
                  variants.length === 1
                    ? 'grid-cols-1 max-w-sm'
                    : variants.length === 2
                    ? 'grid-cols-1 sm:grid-cols-2'
                    : 'grid-cols-1 md:grid-cols-3'
                }`}
              >
                {variants.map((variant) => {
                  const isSelected = selectedVariant?.id === variant.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => setSelectedVariantId(variant.id)}
                      className={`rounded-xl p-3 text-left border transition-colors flex flex-col gap-2.5 ${
                        isSelected
                          ? 'bg-[#1D222D] border-[#E2B86B]'
                          : 'bg-[#181B22] border-white/10 hover:border-white/25'
                      }`}
                    >
                      <VariantThumbnail
                        config={config}
                        sequins={variant.sequins}
                        refImage={refImage}
                      />

                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-white">
                            {variant.title}
                          </span>
                          {isSelected && (
                            <Check className="w-4 h-4 text-[#E2B86B] shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-[#8E97A8] leading-snug">
                          {variant.subtitle}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-white/10 space-y-1 w-full">
                        <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#E6E9EF]">
                          <span>{variant.totalCount.toLocaleString('ru-RU')} шт.</span>
                          <span>{variant.weightGrams} г</span>
                          <span>{variant.uniqueColorsCount} цв.</span>
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-[#8E97A8]">
                          2мм: {variant.byDiameter[2]} · 3мм: {variant.byDiameter[3]} · 4мм:{' '}
                          {variant.byDiameter[4]}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex-1 min-h-[260px] rounded-xl border border-dashed border-white/15 bg-[#181B22]/60 flex flex-col items-center justify-center p-6 text-center space-y-2.5">
                <Wand2 className="w-8 h-8 text-[#E2B86B]/70" />
                <div className="text-sm font-medium text-white">
                  Настройте склад слева и нажмите «
                  {variantCount === 1
                    ? 'Сгенерировать 1 эскиз'
                    : `Сгенерировать ${variantCount} эскиза`}
                  »
                </div>
                <p className="text-xs text-[#8E97A8] max-w-md leading-relaxed">
                  ИИ выделит главный объект и контуры (2 мм), заполнит ровные площадки
                  крупными пайетками 3–4 мм для блеска и подберёт цвета строго из ваших остатков.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-[#15181F] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 text-xs text-[#CBD2DE]">
            {existingSequinsCount > 0 && (
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#222630]">
                <button
                  type="button"
                  onClick={() => setReplaceExisting(true)}
                  className={`px-2.5 py-1 rounded-md text-xs transition-colors ${
                    replaceExisting
                      ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                      : 'text-[#CBD2DE] hover:text-white'
                  }`}
                >
                  Заменить схему
                </button>
                <button
                  type="button"
                  onClick={() => setReplaceExisting(false)}
                  className={`px-2.5 py-1 rounded-md text-xs transition-colors ${
                    !replaceExisting
                      ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                      : 'text-[#CBD2DE] hover:text-white'
                  }`}
                >
                  Добавить поверх
                </button>
              </div>
            )}
            <span className="text-[11px] text-[#8E97A8]">
              После переноса доступны Ластик (D/L), Дорожка (Esc) и Зона ИИ-пересчёта
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 rounded-lg bg-[#222630] hover:bg-[#2C3240] text-xs text-[#CBD2DE] transition-colors"
            >
              Закрыть
            </button>
            <button
              type="button"
              disabled={!selectedVariant || selectedVariant.sequins.length === 0}
              onClick={() => {
                if (!selectedVariant) return;
                onApplySequins(selectedVariant.sequins, replaceExisting);
                onClose();
              }}
              className="min-h-[40px] px-4 rounded-lg bg-[#E2B86B] hover:bg-[#EBCA88] text-xs font-semibold text-[#111318] flex items-center gap-2 disabled:opacity-40 transition-colors"
            >
              <Check className="w-4 h-4" />
              <span>Применить выбранный вариант</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

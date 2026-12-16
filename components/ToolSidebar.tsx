'use client';

import React from 'react';
import {
  CircleDot,
  Spline,
  Sparkles,
  Lasso,
  Eraser,
  Pipette,
  Layers,
  MousePointer,
  Wand2,
  Waypoints,
  Orbit,
} from 'lucide-react';
import {
  formatSequinColorLabel,
  getSwatchBackground,
  SEQUIN_PALETTES,
  SERIES_INFO,
  getSeriesDisplayName,
} from '@/lib/sequin-palettes';
import {
  AutoColorMode,
  BrushConfig,
  SequinDiameter,
  SequinSeries,
  ToolMode,
} from '@/lib/sequin-types';

interface ToolSidebarProps {
  brush: BrushConfig;
  onChangeBrush: (patch: Partial<BrushConfig>) => void;
}

const TOOLS: { id: ToolMode; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'line', label: 'Дорожка', icon: Spline },
  { id: 'shape-arc', label: 'Ряд / Дуга', icon: Waypoints },
  { id: 'stamp', label: 'Штамп', icon: CircleDot },
  { id: 'mix-brush', label: 'Кисть-Микс', icon: Sparkles },
  { id: 'mix-lasso', label: 'Лассо-Микс', icon: Lasso },
  { id: 'align-lasso', label: 'Выровнять', icon: Orbit },
  { id: 'ai-region', label: 'Зона ИИ', icon: Wand2 },
  { id: 'select-move', label: 'Сдвиг пайетки', icon: MousePointer },
  { id: 'eraser', label: 'Ластик (D)', icon: Eraser },
  { id: 'eyedropper', label: 'Пипетка', icon: Pipette },
];

const DIAMETERS: SequinDiameter[] = [2, 3, 4];

const SERIES_KEYS: Exclude<SequinSeries, 'custom'>[] = [
  'opaline',
  'satinati',
  'metallizzati',
];

export default function ToolSidebar({ brush, onChangeBrush }: ToolSidebarProps) {
  const isMixTool = brush.tool === 'mix-brush' || brush.tool === 'mix-lasso';

  const toggleMixSize = (d: SequinDiameter) => {
    const exists = brush.mixSizes.includes(d);
    if (exists && brush.mixSizes.length === 1) return; // keep at least 1 size
    const next = exists
      ? brush.mixSizes.filter((x) => x !== d)
      : [...brush.mixSizes, d].sort((a, b) => a - b);
    onChangeBrush({ mixSizes: next });
  };

  const activePaletteSeries: Exclude<SequinSeries, 'custom'> =
    brush.series === 'custom' ? 'metallizzati' : brush.series;
  const activeColors = SEQUIN_PALETTES[activePaletteSeries];

  return (
    <div className="flex flex-col divide-y divide-white/10 text-sm">
      {/* Tools */}
      <section className="p-4">
        <h2 className="text-xs font-semibold text-[#9AA3B2] mb-2.5">Инструмент выкладки</h2>
        <div className="grid grid-cols-2 gap-1.5">
          {TOOLS.map((t) => {
            const Icon = t.icon;
            const active = brush.tool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeBrush({ tool: t.id })}
                className={`min-h-[42px] px-3 py-2 rounded-lg flex items-center gap-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#E2B86B] text-[#111318]'
                    : 'bg-[#222630] text-[#CBD2DE] hover:bg-[#2A2F3C] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
        </div>
        {brush.tool === 'align-lasso' && (
          <div className="mt-2.5 grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#222630]">
            <button
              type="button"
              onClick={() => onChangeBrush({ alignSubMode: 'align' })}
              className={`min-h-[34px] px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                (brush.alignSubMode ?? 'align') === 'align'
                  ? 'bg-[#313746] text-white'
                  : 'text-[#9AA3B2] hover:text-white'
              }`}
            >
              Выровнять
            </button>
            <button
              type="button"
              onClick={() => onChangeBrush({ alignSubMode: 'duplicate' })}
              className={`min-h-[34px] px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                brush.alignSubMode === 'duplicate'
                  ? 'bg-[#313746] text-[#E2B86B]'
                  : 'text-[#9AA3B2] hover:text-white'
              }`}
            >
              Копия группы
            </button>
          </div>
        )}
        <p className="mt-2 text-[11px] text-[#7D8594]">
          {brush.tool === 'ai-region'
            ? 'Обведите крупную область на холсте — ИИ пересчитает пайетки только внутри неё.'
            : brush.tool === 'shape-arc'
              ? 'Поставьте 2 точки и потяните кривую в любом месте (1/4, 1/2, 2/3); «Фикс» (L / двойной клик) закрепляет радиус, а клик по кривой добавляет ещё точку.'
              : brush.tool === 'align-lasso'
                ? brush.alignSubMode === 'duplicate'
                  ? 'Обведите лассо готовый ряд или узор, чтобы перенести, повернуть, отзеркалить и размножить.'
                  : 'Обведите лассо пайетки для выравнивания в ряд/дугу или нажмите «Дубль» (Ctrl+D) для копии.'
                : brush.tool === 'line'
                  ? 'Удерживайте Shift для ровной линии (0°/45°/90°). ПК: Alt + клик выбирает пайетку.'
                  : 'На ПК: Alt + клик по любой пайетке для быстрого выбора и сдвига.'}
        </p>
      </section>

      {/* Diameter & Mix sizes */}
      <section className="p-4 space-y-3.5">
        <div>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-xs font-semibold text-[#9AA3B2]">
              {isMixTool ? 'Размеры для Микса' : 'Диаметр пайетки'}
            </h2>
            <span className="font-mono tabular-nums text-xs text-[#E2B86B]">
              {isMixTool ? `${brush.mixSizes.join(' / ')} мм` : `${brush.diameterMm} мм`}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {DIAMETERS.map((d) => {
              const selected = isMixTool
                ? brush.mixSizes.includes(d)
                : brush.diameterMm === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() =>
                    isMixTool
                      ? toggleMixSize(d)
                      : onChangeBrush({ diameterMm: d })
                  }
                  className={`min-h-[42px] rounded-lg flex items-center justify-center gap-2 text-xs font-mono tabular-nums font-semibold transition-colors ${
                    selected
                      ? 'bg-[#E2B86B]/20 text-[#E2B86B] border border-[#E2B86B]/60'
                      : 'bg-[#222630] text-[#CBD2DE] border border-transparent hover:bg-[#2A2F3C]'
                  }`}
                >
                  <span
                    className="rounded-full border border-current inline-block shrink-0"
                    style={{ width: d * 3 + 2, height: d * 3 + 2 }}
                  />
                  {d} мм
                </button>
              );
            })}
          </div>
        </div>

        {brush.tool === 'mix-brush' && (
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-[#9AA3B2]">Радиус кисти-микса</span>
              <span className="font-mono tabular-nums text-[#F4F5F7]">
                {brush.mixBrushRadiusMm} мм
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={24}
              step={1}
              value={brush.mixBrushRadiusMm}
              onChange={(e) => onChangeBrush({ mixBrushRadiusMm: Number(e.target.value) })}
              className="w-full studio-slider"
            />
          </div>
        )}

        {/* Overlap ("чешуя") */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-[#9AA3B2]">Нахлёст («чешуя»)</span>
            <span className="font-mono tabular-nums text-[#F4F5F7]">
              {brush.overlapPercent}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={60}
            step={1}
            value={brush.overlapPercent}
            onChange={(e) => onChangeBrush({ overlapPercent: Number(e.target.value) })}
            className="w-full studio-slider"
          />
          <div className="flex justify-between text-[11px] text-[#7D8594] mt-1 font-mono tabular-nums">
            <span>0% стык</span>
            <span>30%</span>
            <span>60% плотно</span>
          </div>
        </div>

        {/* Color opacity / translucency */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-[#9AA3B2]">Прозрачность цвета пайетки</span>
            <span className="font-mono tabular-nums text-[#F4F5F7]">
              {Math.round(brush.colorOpacity * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={100}
            step={1}
            value={Math.max(1, Math.round(brush.colorOpacity * 100))}
            onChange={(e) =>
              onChangeBrush({
                colorOpacity: Math.max(0.01, Number(e.target.value) / 100),
              })
            }
            className="w-full studio-slider"
          />
        </div>

        {brush.tool === 'line' && (
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-[#9AA3B2]">Сглаживание дрожания</span>
              <span className="font-mono tabular-nums text-[#F4F5F7]">
                {brush.lineSmoothing ?? 45}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={brush.lineSmoothing ?? 45}
              onChange={(e) => onChangeBrush({ lineSmoothing: Number(e.target.value) })}
              className="w-full studio-slider"
            />
            <div className="flex justify-between text-[11px] text-[#7D8594] mt-1 font-mono tabular-nums">
              <span>0% точно</span>
              <span>45%</span>
              <span>100% плавно</span>
            </div>
          </div>
        )}

        {/* Z-Order */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-[#9AA3B2] flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" />
              Порядок наложения
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#222630]">
            <button
              type="button"
              onClick={() => onChangeBrush({ zOrder: 'top' })}
              className={`min-h-[36px] px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                brush.zOrder === 'top'
                  ? 'bg-[#313746] text-white'
                  : 'text-[#9AA3B2] hover:text-white'
              }`}
            >
              Новая сверху
            </button>
            <button
              type="button"
              onClick={() => onChangeBrush({ zOrder: 'bottom' })}
              className={`min-h-[36px] px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                brush.zOrder === 'bottom'
                  ? 'bg-[#313746] text-white'
                  : 'text-[#9AA3B2] hover:text-white'
              }`}
            >
              Новая снизу
            </button>
          </div>
        </div>
      </section>

      {/* Series & Color Palette */}
      <section className="p-4 space-y-3.5">
        <div>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-xs font-semibold text-[#9AA3B2]">Серия пайеток</h2>
            <span className="text-[11px] text-[#9AA3B2]">
              {brush.series === 'custom'
                ? 'Свой оттенок'
                : SERIES_INFO[brush.series].subtitle}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#222630]">
            {SERIES_KEYS.map((s) => {
              const active = brush.series === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    const first = SEQUIN_PALETTES[s][0];
                    onChangeBrush({
                      series: s,
                      colorCode: first.code,
                      colorHex: first.hex,
                      colorName: first.name,
                      colorOpacity: SERIES_INFO[s].defaultOpacity,
                    });
                  }}
                  className={`min-h-[38px] px-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                      : 'text-[#CBD2DE] hover:text-white'
                  }`}
                >
                  {SERIES_INFO[s].label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active color readout + custom picker */}
        <div className="flex items-center justify-between gap-2 rounded-lg bg-[#222630] px-3 py-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-6 h-6 rounded-full border border-white/25 shrink-0"
              style={{
                background: getSwatchBackground(brush.colorHex, brush.series),
                opacity: brush.colorOpacity,
              }}
            />
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#F4F5F7] truncate">
                {formatSequinColorLabel(brush.colorName, brush.colorCode)}
              </p>
              <p className="text-[11px] text-[#8E97A8] font-mono tabular-nums truncate">
                {getSeriesDisplayName(brush.series)} · {brush.colorHex}
              </p>
            </div>
          </div>

          <label
            title="Выбрать свой цвет"
            className="shrink-0 cursor-pointer text-[11px] font-medium text-[#E2B86B] hover:underline flex items-center gap-1.5"
          >
            <span>Свой</span>
            <input
              type="color"
              value={brush.colorHex}
              onChange={(e) =>
                onChangeBrush({
                  series: 'custom',
                  colorCode: undefined,
                  colorHex: e.target.value.toUpperCase(),
                  colorName: `Свой ${e.target.value.toUpperCase()}`,
                })
              }
              className="w-6 h-6 rounded cursor-pointer bg-transparent border-0 p-0"
            />
          </label>
        </div>

        {/* Swatch Grid with official code labels */}
        <div className="grid grid-cols-5 gap-1.5 max-h-[260px] overflow-y-auto pr-0.5">
          {activeColors.map((c) => {
            const selected =
              brush.series === c.series &&
              (brush.colorCode
                ? brush.colorCode === c.code
                : brush.colorHex.toUpperCase() === c.hex.toUpperCase());
            return (
              <button
                key={c.id}
                type="button"
                title={`${c.code} ${c.name} (${SERIES_INFO[c.series as Exclude<SequinSeries, 'custom'>].label})`}
                onClick={() =>
                  onChangeBrush({
                    series: c.series,
                    colorCode: c.code,
                    colorHex: c.hex,
                    colorName: c.name,
                  })
                }
                className={`group flex flex-col items-center gap-1 rounded-lg py-1.5 px-1 transition-colors ${
                  selected
                    ? 'bg-[#E2B86B]/18 ring-1 ring-[#E2B86B]'
                    : 'hover:bg-white/5'
                }`}
              >
                <span
                  className={`relative w-7 h-7 rounded-full transition-transform group-hover:scale-105 shrink-0 ${
                    selected
                      ? 'ring-2 ring-[#E2B86B] ring-offset-1 ring-offset-[#181B22]'
                      : 'ring-1 ring-white/20'
                  }`}
                  style={{ background: getSwatchBackground(c.hex, c.series) }}
                >
                  <span
                    className={`absolute inset-0 m-auto w-1.5 h-1.5 rounded-full ${
                      c.series === 'metallizzati'
                        ? 'bg-black/45 ring-1 ring-white/40'
                        : 'bg-black/40'
                    }`}
                  />
                </span>
                <span
                  className={`text-[10px] font-mono tabular-nums leading-none tracking-tight ${
                    selected ? 'text-[#E2B86B] font-semibold' : 'text-[#9AA3B2]'
                  }`}
                >
                  {c.code}
                </span>
              </button>
            );
          })}
        </div>

        {/* Auto-color from image */}
        <div>
          <label className="block text-xs font-semibold text-[#9AA3B2] mb-1.5">
            Автоцвет с изображения
          </label>
          <select
            value={brush.autoColorMode}
            onChange={(e) =>
              onChangeBrush({ autoColorMode: e.target.value as AutoColorMode })
            }
            className="w-full min-h-[40px] rounded-lg bg-[#222630] border border-white/10 px-3 text-xs text-[#F4F5F7] focus:outline-none focus:border-[#E2B86B]"
          >
            <option value="off">Выкл (выбранный вручную цвет)</option>
            <option value="nearest-series">Ближайший оттенок из текущей серии</option>
            <option value="nearest-all">Ближайший из всех 3 серий</option>
            <option value="exact-pixel">Точный цвет пикселя с фото</option>
          </select>
        </div>
      </section>
    </div>
  );
}

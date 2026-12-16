'use client';

import React, { useState } from 'react';
import {
  Upload,
  Sun,
  Eye,
  Grid,
  Trash2,
  Search,
  Wand2,
  FolderOpen,
  Ruler,
  Scaling,
} from 'lucide-react';
import { getSeriesDisplayName, getSwatchBackground } from '@/lib/sequin-palettes';
import { STARTER_TEMPLATES } from '@/lib/starter-templates';
import {
  BomSummary,
  CanvasConfig,
  CostSettings,
  SequinDiameter,
  SerializedProject,
} from '@/lib/sequin-types';

interface SpecSidebarProps {
  config: CanvasConfig;
  onChangeConfig: (patch: Partial<CanvasConfig>) => void;
  costSettings: CostSettings;
  onChangeCostSettings: (patch: Partial<CostSettings>) => void;
  bom: BomSummary;
  aspectRatio: number;
  sequinsCount: number;
  hasImage: boolean;
  scaleIncludeSequins: boolean;
  onChangeScaleIncludeSequins: (include: boolean) => void;
  onScaleProject: (factor: number, includeSequins: boolean) => void;
  onStartPhotoCalibration: () => void;
  isCalibratingPhoto: boolean;
  onUploadImage: (file: File) => void;
  onOpenStockPhotos: () => void;
  onOpenAiAutoFill: () => void;
  onSelectTemplate: (templateId: string) => void;
  onClearSequins: () => void;
  onImportProject: (project: SerializedProject) => void;
}

const CLOTH_PRESETS = [
  { name: 'Белый фетр', hex: '#F7F6F2' },
  { name: 'Кремовый шёлк', hex: '#EAE3D5' },
  { name: 'Тёмный графит', hex: '#1B1F27' },
  { name: 'Чёрный бархат', hex: '#0E1014' },
  { name: 'Ночной синий', hex: '#162038' },
];

export default function SpecSidebar({
  config,
  onChangeConfig,
  costSettings,
  onChangeCostSettings,
  bom,
  aspectRatio,
  sequinsCount,
  hasImage,
  scaleIncludeSequins,
  onChangeScaleIncludeSequins,
  onScaleProject,
  onStartPhotoCalibration,
  isCalibratingPhoto,
  onUploadImage,
  onOpenStockPhotos,
  onOpenAiAutoFill,
  onSelectTemplate,
  onClearSequins,
  onImportProject,
}: SpecSidebarProps) {
  const [jsonImportError, setJsonImportError] = useState<string | null>(null);
  const [widthEditingVal, setWidthEditingVal] = useState<string | null>(null);
  const [scalePercentVal, setScalePercentVal] = useState<string>('150');

  const handleJsonFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setJsonImportError(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as SerializedProject;
        if (parsed && Array.isArray(parsed.sequins) && parsed.canvasConfig) {
          onImportProject(parsed);
        } else {
          setJsonImportError('Некорректный формат файла проекта.');
        }
      } catch {
        setJsonImportError('Не удалось прочитать JSON-файл.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const commitWidthMm = (rawStr: string) => {
    const parsed = parseFloat(rawStr.replace(',', '.'));
    setWidthEditingVal(null);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const minW = Math.max(20, Math.ceil(20 * aspectRatio));
    const maxW = Math.min(800, Math.floor(800 * aspectRatio * 10) / 10);
    const clampedW = Math.max(minW, Math.min(maxW, parsed));
    const factor = clampedW / Math.max(1, config.physicalWidthMm);
    if (Math.abs(factor - 1) >= 1e-4) {
      onScaleProject(factor, scaleIncludeSequins);
    }
  };

  const parsedScalePct = parseFloat(scalePercentVal.replace(',', '.'));
  const rawScaleFactor =
    Number.isFinite(parsedScalePct) && parsedScalePct > 0 ? parsedScalePct / 100 : 1;
  const minScaleFactor = Math.max(
    20 / Math.max(1, config.physicalWidthMm),
    20 / Math.max(1, config.physicalHeightMm)
  );
  const maxScaleFactor = Math.min(
    800 / Math.max(1, config.physicalWidthMm),
    800 / Math.max(1, config.physicalHeightMm)
  );
  const effectiveScaleFactor = Math.max(
    minScaleFactor,
    Math.min(maxScaleFactor, rawScaleFactor)
  );
  const previewScaledW = Math.round(config.physicalWidthMm * effectiveScaleFactor * 10) / 10;
  const previewScaledH = Math.round(config.physicalHeightMm * effectiveScaleFactor * 10) / 10;
  const isScaleClamped =
    Math.abs(effectiveScaleFactor - rawScaleFactor) > 0.01 &&
    Number.isFinite(parsedScalePct) &&
    parsedScalePct > 0;

  return (
    <div className="flex flex-col divide-y divide-white/10 text-sm">
      {/* Photo Underlay & Physical Scale */}
      <section className="p-4 space-y-3.5">
        <div className="space-y-2">
          <h2 className="text-xs font-semibold text-[#9AA3B2]">Подложка и масштаб</h2>
          <div className="grid grid-cols-2 gap-1.5">
            <label className="cursor-pointer min-h-[36px] px-2.5 rounded-lg bg-[#222630] hover:bg-[#2A2F3C] border border-white/10 flex items-center justify-center gap-1.5 text-xs font-medium text-[#E2B86B] transition-colors">
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">С устройства</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onUploadImage(file);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={onOpenStockPhotos}
              className="min-h-[36px] px-2.5 rounded-lg bg-[#222630] hover:bg-[#2A2F3C] border border-white/10 flex items-center justify-center gap-1.5 text-xs font-medium text-[#CBD2DE] hover:text-white transition-colors"
            >
              <Search className="w-3.5 h-3.5 text-[#E2B86B] shrink-0" />
              <span className="truncate">Фотосток</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onOpenAiAutoFill}
            className="w-full min-h-[38px] px-3 rounded-lg bg-[#E2B86B]/15 hover:bg-[#E2B86B]/25 border border-[#E2B86B]/45 flex items-center justify-center gap-2 text-xs font-semibold text-[#E2B86B] transition-colors"
          >
            <Wand2 className="w-3.5 h-3.5 shrink-0" />
            <span>ИИ-автозаполнение схемы</span>
          </button>
          <label className="cursor-pointer w-full min-h-[36px] px-3 rounded-lg bg-[#222630] hover:bg-[#2A2F3C] border border-white/10 flex items-center justify-center gap-2 text-xs font-medium text-[#CBD2DE] hover:text-white transition-colors">
            <FolderOpen className="w-3.5 h-3.5 text-[#E2B86B] shrink-0" />
            <span>Загрузить проект (.json)</span>
            <input
              type="file"
              accept="application/json,.json"
              onChange={handleJsonFileChange}
              className="hidden"
            />
          </label>
          {jsonImportError && (
            <p className="text-[11px] text-rose-400">{jsonImportError}</p>
          )}
        </div>

        {/* Starter templates quick switch */}
        <div className="grid grid-cols-3 gap-1">
          {STARTER_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => onSelectTemplate(tpl.id)}
              className="min-h-[34px] px-2 rounded-md bg-[#222630] hover:bg-[#2A2F3C] text-[11px] text-[#CBD2DE] truncate transition-colors"
            >
              {tpl.name.split(' ')[0]}
            </button>
          ))}
        </div>

        {/* Physical width in mm */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-[#8E97A8] mb-1">
              Ширина макета (мм)
            </label>
            <input
              type="number"
              min={20}
              max={800}
              value={widthEditingVal ?? Math.round(config.physicalWidthMm)}
              onFocus={(e) => {
                setWidthEditingVal(String(Math.round(config.physicalWidthMm)));
                e.currentTarget.select();
              }}
              onChange={(e) => setWidthEditingVal(e.target.value)}
              onBlur={(e) => commitWidthMm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitWidthMm(e.currentTarget.value);
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  e.stopPropagation();
                  setWidthEditingVal(null);
                  e.currentTarget.blur();
                }
              }}
              className="w-full min-h-[38px] rounded-lg bg-[#222630] border border-white/10 px-2.5 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-[#E2B86B]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#8E97A8] mb-1">
              Высота (авто, мм)
            </label>
            <div className="min-h-[38px] rounded-lg bg-[#1C2029] border border-white/5 px-2.5 flex items-center font-mono tabular-nums text-xs text-[#9AA3B2]">
              {Math.round(config.physicalHeightMm)} мм
            </div>
          </div>
        </div>

        {/* Scale & 4 mm Photo Calibration */}
        <div className="space-y-2.5 pt-2 border-t border-white/10">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#9AA3B2] flex items-center gap-1.5">
              <Scaling className="w-3.5 h-3.5 text-[#E2B86B]" />
              <span>Масштаб подложки и схемы</span>
            </span>
          </div>

          {/* Scope selector: underlay only vs entire scheme */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#222630]">
            <button
              type="button"
              onClick={() => onChangeScaleIncludeSequins(false)}
              title="Масштабировать только фото-подложку и границы макета в мм"
              className={`min-h-[34px] px-2 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap truncate ${
                !scaleIncludeSequins
                  ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                  : 'text-[#CBD2DE] hover:text-white'
              }`}
            >
              Фото и макет
            </button>
            <button
              type="button"
              onClick={() => onChangeScaleIncludeSequins(true)}
              title={
                sequinsCount > 0
                  ? `Пропорционально сместить все ${sequinsCount} пайеток вместе с фото и листом`
                  : 'Масштабировать фото, лист и будущие/существующие пайетки'
              }
              className={`min-h-[34px] px-2 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap truncate ${
                scaleIncludeSequins
                  ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                  : 'text-[#CBD2DE] hover:text-white'
              }`}
            >
              Вся схема{sequinsCount > 0 ? ` (${sequinsCount})` : ''}
            </button>
          </div>

          {/* 4 mm Photo Sample Calibration trigger */}
          <button
            type="button"
            disabled={!hasImage}
            onClick={onStartPhotoCalibration}
            title="Отметьте одну пайетку на фото, чтобы макет автоматически увеличился до 4 мм"
            className={`w-full min-h-[38px] px-3 rounded-lg border flex items-center justify-center gap-2 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-40 ${
              isCalibratingPhoto
                ? 'bg-[#E2B86B] border-[#E2B86B] text-[#111318]'
                : 'bg-[#222630] hover:bg-[#2A2F3C] border-[#E2B86B]/40 text-[#E2B86B]'
            }`}
          >
            <Ruler className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isCalibratingPhoto
                ? 'Идёт мерка на холсте...'
                : 'Подогнать элемент под 4 мм'}
            </span>
          </button>

          {/* Proportional scale presets + custom % */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-4 gap-1">
              {[0.75, 1.25, 1.5, 2].map((mult) => {
                const clampedMult = Math.max(
                  minScaleFactor,
                  Math.min(maxScaleFactor, mult)
                );
                const disabled = Math.abs(clampedMult - 1) < 1e-3;
                return (
                  <button
                    key={mult}
                    type="button"
                    disabled={disabled}
                    onClick={() => onScaleProject(mult, scaleIncludeSequins)}
                    title={`Масштабировать на ×${mult}`}
                    className="min-h-[32px] rounded-md bg-[#222630] hover:bg-[#2C3240] text-[11px] font-mono tabular-nums text-[#CBD2DE] hover:text-white disabled:opacity-35 transition-colors"
                  >
                    ×{mult}
                  </button>
                );
              })}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (Number.isFinite(parsedScalePct) && parsedScalePct > 0) {
                  onScaleProject(parsedScalePct / 100, scaleIncludeSequins);
                }
              }}
              className="flex items-center gap-1.5"
            >
              <div className="flex items-center flex-1 min-w-0 rounded-lg bg-[#222630] border border-white/10 px-2.5 min-h-[36px] focus-within:border-[#E2B86B]">
                <input
                  type="number"
                  min={15}
                  max={1000}
                  step={5}
                  value={scalePercentVal}
                  onChange={(e) => setScalePercentVal(e.target.value)}
                  aria-label="Коэффициент масштаба в процентах"
                  className="w-full bg-transparent font-mono tabular-nums text-xs text-white focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <span className="text-[11px] font-mono text-[#8E97A8] ml-1">%</span>
              </div>
              <button
                type="submit"
                disabled={
                  !Number.isFinite(parsedScalePct) ||
                  parsedScalePct <= 0 ||
                  Math.abs(effectiveScaleFactor - 1) < 1e-3
                }
                className="min-h-[36px] px-3 rounded-lg bg-[#2A303D] hover:bg-[#343B4B] border border-white/10 text-xs font-medium text-[#F4F5F7] whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors"
              >
                Применить
              </button>
            </form>

            {Number.isFinite(parsedScalePct) &&
              parsedScalePct > 0 &&
              Math.abs(effectiveScaleFactor - 1) >= 1e-3 && (
                <p className="text-[11px] font-mono tabular-nums text-[#8E97A8]">
                  Будет: {Math.round(previewScaledW)} × {Math.round(previewScaledH)} мм
                  {isScaleClamped ? ' · лимит 800 мм' : ''}
                </p>
              )}
          </div>
        </div>

        {/* Photo opacity */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-[#9AA3B2]">Прозрачность фото-подложки</span>
            <span className="font-mono tabular-nums text-[#F4F5F7]">
              {config.imageOpacity}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={config.imageOpacity}
            onChange={(e) => onChangeConfig({ imageOpacity: Number(e.target.value) })}
            className="w-full studio-slider"
          />
        </div>

        {/* Cloth color */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-[#9AA3B2]">Цвет ткани / фона</span>
            <input
              type="color"
              value={config.clothColor}
              onChange={(e) => onChangeConfig({ clothColor: e.target.value })}
              className="w-5 h-5 rounded bg-transparent border-0 cursor-pointer"
            />
          </div>
          <div className="flex items-center gap-2">
            {CLOTH_PRESETS.map((c) => (
              <button
                key={c.hex}
                type="button"
                title={c.name}
                onClick={() => onChangeConfig({ clothColor: c.hex })}
                className={`w-7 h-7 rounded-full border transition-transform hover:scale-110 ${
                  config.clothColor.toUpperCase() === c.hex
                    ? 'border-[#E2B86B] ring-2 ring-[#E2B86B]/50'
                    : 'border-white/25'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </div>
        </div>

        {/* Light angle & View mode toggles */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-[#9AA3B2] flex items-center gap-1.5">
              <Sun className="w-3.5 h-3.5" />
              Угол света (блик)
            </span>
            <span className="font-mono tabular-nums text-[#F4F5F7]">
              {config.lightAngleDeg}°
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={360}
            step={5}
            value={config.lightAngleDeg}
            onChange={(e) => onChangeConfig({ lightAngleDeg: Number(e.target.value) })}
            className="w-full studio-slider"
          />
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() =>
              onChangeConfig({
                viewMode: config.viewMode === 'realistic' ? 'schematic' : 'realistic',
              })
            }
            className={`min-h-[38px] px-2.5 rounded-lg flex items-center justify-center gap-1.5 text-xs font-medium transition-colors ${
              config.viewMode === 'schematic'
                ? 'bg-[#E2B86B]/20 text-[#E2B86B] border border-[#E2B86B]/50'
                : 'bg-[#222630] text-[#CBD2DE] hover:bg-[#2A2F3C]'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{config.viewMode === 'schematic' ? 'Схема' : 'Реализм'}</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeConfig({ showGrid: !config.showGrid })}
            className={`min-h-[38px] px-2.5 rounded-lg flex items-center justify-center gap-1.5 text-xs font-medium transition-colors ${
              config.showGrid
                ? 'bg-[#E2B86B]/20 text-[#E2B86B] border border-[#E2B86B]/50'
                : 'bg-[#222630] text-[#CBD2DE] hover:bg-[#2A2F3C]'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            <span>Сетка 1 см</span>
          </button>
        </div>
      </section>

      {/* BOM Specification */}
      <section className="p-4 space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-[#9AA3B2]">Спецификация материалов</h2>
          {bom.totalCount > 0 && (
            <button
              type="button"
              onClick={onClearSequins}
              className="text-[11px] text-rose-400 hover:text-rose-300 inline-flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" />
              Очистить
            </button>
          )}
        </div>

        {/* Totals summary */}
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg bg-[#222630] p-2.5">
            <div className="text-[11px] text-[#8E97A8]">Всего наложено</div>
            <div className="font-mono tabular-nums text-lg font-bold text-[#F4F5F7]">
              {bom.totalCount} <span className="text-xs font-normal text-[#9AA3B2]">шт.</span>
            </div>
          </div>
          <div className="rounded-lg bg-[#222630] p-2.5">
            <div className="text-[11px] text-[#8E97A8]">
              С запасом +{costSettings.reservePercent}%
            </div>
            <div className="font-mono tabular-nums text-lg font-bold text-[#E2B86B]">
              {bom.totalWithReserve}{' '}
              <span className="text-xs font-normal text-[#CBD2DE]">
                ({bom.totalWeightWithReserveGrams.toFixed(1)} г)
              </span>
            </div>
          </div>
        </div>

        {/* Diameter breakdown */}
        <div className="grid grid-cols-3 gap-1.5 text-center">
          {([2, 3, 4] as SequinDiameter[]).map((d) => (
            <div key={d} className="rounded-lg bg-[#1E222B] border border-white/5 py-2 px-1">
              <div className="text-[11px] text-[#8E97A8] font-mono">{d} мм</div>
              <div className="font-mono tabular-nums text-sm font-semibold text-[#F4F5F7]">
                {bom.byDiameter[d].count}
              </div>
              <div className="font-mono tabular-nums text-[10px] text-[#7D8594]">
                {bom.byDiameter[d].grams.toFixed(1)} г
              </div>
            </div>
          ))}
        </div>

        {/* Reserve selector */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-[#9AA3B2]">Запас материала</span>
          <div className="flex items-center gap-1 bg-[#222630] p-0.5 rounded-lg">
            {([0, 5, 10, 15] as const).map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => onChangeCostSettings({ reservePercent: pct })}
                className={`px-2 py-1 rounded text-[11px] font-mono tabular-nums transition-colors ${
                  costSettings.reservePercent === pct
                    ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                    : 'text-[#9AA3B2] hover:text-white'
                }`}
              >
                +{pct}%
              </button>
            ))}
          </div>
        </div>

        {/* Detailed BOM list: Series · Color · Diameter */}
        <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
          {bom.items.length === 0 ? (
            <p className="text-xs text-[#7D8594] py-4 text-center">
              Коснитесь холста, чтобы выложить первые пайетки и увидеть смету.
            </p>
          ) : (
            bom.items.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-2 py-1.5 border-b border-white/5 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-white/30 shrink-0"
                    style={{ background: getSwatchBackground(item.colorHex, item.series) }}
                  />
                  <div className="min-w-0">
                    <div className="text-[#E6E9EF] truncate flex items-center gap-1.5">
                      {item.colorCode && (
                        <span className="font-mono text-[11px] font-semibold text-[#E2B86B] shrink-0">
                          {item.colorCode}
                        </span>
                      )}
                      <span className="truncate">{item.colorName}</span>
                    </div>
                    <div className="text-[11px] text-[#8E97A8] truncate">
                      {getSeriesDisplayName(item.series)} · {item.diameterMm} мм
                    </div>
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="text-[#F4F5F7] font-semibold">
                    {item.countWithReserve} шт.
                  </div>
                  <div className="text-[10px] text-[#8E97A8]">
                    ({item.count} · {item.weightWithReserveGrams.toFixed(1)} г)
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Optional Cost Calculator */}
        <div className="pt-2 space-y-2">
          <h3 className="text-xs font-semibold text-[#9AA3B2]">Оценка стоимости</h3>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-[#8E97A8] mb-1">
                Цена за 1 г ({costSettings.currency})
              </label>
              <input
                type="number"
                min={0}
                step={5}
                value={costSettings.pricePerUnit || ''}
                placeholder="0"
                onChange={(e) =>
                  onChangeCostSettings({
                    pricingMode: 'per-gram',
                    pricePerUnit: Number(e.target.value) || 0,
                  })
                }
                className="w-full min-h-[36px] rounded-lg bg-[#222630] border border-white/10 px-2.5 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-[#E2B86B]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#8E97A8] mb-1">
                Работа ({costSettings.currency})
              </label>
              <input
                type="number"
                min={0}
                step={100}
                value={costSettings.laborCost || ''}
                placeholder="0"
                onChange={(e) =>
                  onChangeCostSettings({ laborCost: Number(e.target.value) || 0 })
                }
                className="w-full min-h-[36px] rounded-lg bg-[#222630] border border-white/10 px-2.5 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-[#E2B86B]"
              />
            </div>
          </div>

          {bom.totalEstimatedCost > 0 && (
            <div className="flex items-center justify-between rounded-lg bg-[#222630] px-3 py-2 text-xs">
              <span className="text-[#9AA3B2]">Итоговая оценка:</span>
              <span className="font-mono tabular-nums text-sm font-bold text-[#E2B86B]">
                {Math.round(bom.totalEstimatedCost)} {costSettings.currency}
              </span>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

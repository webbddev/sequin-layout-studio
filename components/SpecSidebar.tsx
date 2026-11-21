'use client';

import React from 'react';
import { Upload, Sun, Eye, Grid, Trash2 } from 'lucide-react';
import { getSeriesDisplayName } from '@/lib/sequin-palettes';
import { STARTER_TEMPLATES } from '@/lib/starter-templates';
import {
  BomSummary,
  CanvasConfig,
  CostSettings,
  SequinDiameter,
} from '@/lib/sequin-types';

interface SpecSidebarProps {
  config: CanvasConfig;
  onChangeConfig: (patch: Partial<CanvasConfig>) => void;
  costSettings: CostSettings;
  onChangeCostSettings: (patch: Partial<CostSettings>) => void;
  bom: BomSummary;
  aspectRatio: number;
  onUploadImage: (file: File) => void;
  onSelectTemplate: (templateId: string) => void;
  onClearSequins: () => void;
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
  onUploadImage,
  onSelectTemplate,
  onClearSequins,
}: SpecSidebarProps) {
  const handleWidthMmChange = (val: number) => {
    const w = Math.max(20, Math.min(800, val || 20));
    onChangeConfig({
      physicalWidthMm: w,
      physicalHeightMm: Math.round((w / aspectRatio) * 10) / 10,
    });
  };

  return (
    <div className="flex flex-col divide-y divide-white/10 text-sm">
      {/* Photo Underlay & Physical Scale */}
      <section className="p-4 space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-[#9AA3B2]">Подложка и масштаб</h2>
          <label className="cursor-pointer inline-flex items-center gap-1.5 text-xs font-medium text-[#E2B86B] hover:underline">
            <Upload className="w-3.5 h-3.5" />
            <span>Загрузить фото</span>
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
              value={Math.round(config.physicalWidthMm)}
              onChange={(e) => handleWidthMmChange(Number(e.target.value))}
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
                    style={{ backgroundColor: item.colorHex }}
                  />
                  <div className="min-w-0">
                    <div className="text-[#E6E9EF] truncate">{item.colorName}</div>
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

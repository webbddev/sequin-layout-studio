'use client';

import React, { useState } from 'react';
import { X, FileImage, FileText, Download, Upload, Printer, ListChecks } from 'lucide-react';
import {
  exportClientLegendCard,
  exportCompositionImage,
  exportPdf1To1,
  exportPresentationCard,
  exportProjectJson,
} from '@/lib/exporters';
import {
  BomSummary,
  CanvasConfig,
  CostSettings,
  SequinItem,
  SerializedProject,
} from '@/lib/sequin-types';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  config: CanvasConfig;
  costSettings: CostSettings;
  sequins: SequinItem[];
  bom: BomSummary;
  refImage: HTMLImageElement | HTMLCanvasElement | null;
  imageDataUrl: string | null;
  imageNaturalSize: { width: number; height: number };
  onImportProject: (project: SerializedProject) => void;
}

export default function ExportModal({
  open,
  onClose,
  config,
  costSettings,
  sequins,
  bom,
  refImage,
  imageDataUrl,
  imageNaturalSize,
  onImportProject,
}: ExportModalProps) {
  const [includeUnderlay, setIncludeUnderlay] = useState(true);
  const [fullPhotoForPrint, setFullPhotoForPrint] = useState(true);

  if (!open) return null;

  const handleJsonImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as SerializedProject;
        if (parsed && Array.isArray(parsed.sequins) && parsed.canvasConfig) {
          onImportProject(parsed);
          onClose();
        }
      } catch {
        // ignore invalid json silently
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#181B22] border border-white/15 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div>
            <h2 className="text-base font-semibold text-[#F4F5F7]">
              Экспорт макета и набора для печати
            </h2>
            <p className="text-xs text-[#8E97A8] font-mono tabular-nums mt-0.5">
              {Math.round(config.physicalWidthMm)} × {Math.round(config.physicalHeightMm)} мм ·{' '}
              {bom.totalCount} пайеток · {bom.items.length} поз.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно экспорта"
            className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-[#9AA3B2] hover:bg-white/10 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* 1. Fabric Print Kit (Photo + Needle Points + Bag Codes) */}
          <div className="space-y-2.5 rounded-xl bg-[#14171D] border border-[#E2B86B]/30 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#E2B86B] flex items-center gap-2">
                <Printer className="w-4 h-4 shrink-0" />
                <span>Для печати на ткань (схема пришива клиенту)</span>
              </h3>
              <label className="flex items-center gap-1.5 text-[11px] text-[#CBD2DE] cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={fullPhotoForPrint}
                  onChange={(e) => setFullPhotoForPrint(e.target.checked)}
                  className="accent-[#E2B86B]"
                />
                <span>Фото 100%</span>
              </label>
            </div>
            <p className="text-[11px] text-[#8E97A8] leading-snug">
              Выгружает полотно с контурами пайеток, диаметрами (2, 3, 4 мм) и точками прокола иглой поверх фото.
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  exportCompositionImage({
                    format: 'png',
                    config,
                    sequins,
                    refImage,
                    includeUnderlay: true,
                    mode: 'print-guide',
                    underlayOpacity: fullPhotoForPrint ? 100 : config.imageOpacity,
                  })
                }
                className="min-h-[42px] px-3 py-2 rounded-xl bg-[#E2B86B] hover:bg-[#EBCA88] text-xs font-semibold text-[#111318] flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>На ткань PNG</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportCompositionImage({
                    format: 'jpeg',
                    config,
                    sequins,
                    refImage,
                    includeUnderlay: true,
                    mode: 'print-guide',
                    underlayOpacity: fullPhotoForPrint ? 100 : config.imageOpacity,
                  })
                }
                className="min-h-[42px] px-3 py-2 rounded-xl bg-[#222630] hover:bg-[#2B303D] border border-[#E2B86B]/40 text-xs font-medium text-white flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4 text-[#E2B86B]" />
                <span>На ткань JPEG</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  exportClientLegendCard({
                    format: 'png',
                    config,
                    bom,
                    costSettings,
                  })
                }
                className="min-h-[40px] px-3 py-2 rounded-xl bg-[#222630] hover:bg-[#2B303D] text-xs font-medium text-[#CBD2DE] flex items-center justify-center gap-1.5 transition-colors"
              >
                <ListChecks className="w-3.5 h-3.5 text-[#E2B86B]" />
                <span>Ключ-вкладыш PNG</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportClientLegendCard({
                    format: 'jpeg',
                    config,
                    bom,
                    costSettings,
                  })
                }
                className="min-h-[40px] px-3 py-2 rounded-xl bg-[#222630] hover:bg-[#2B303D] text-xs font-medium text-[#CBD2DE] flex items-center justify-center gap-1.5 transition-colors"
              >
                <ListChecks className="w-3.5 h-3.5 text-[#E2B86B]" />
                <span>Ключ-вкладыш JPEG</span>
              </button>
            </div>
          </div>

          {/* 2. Realistic Showcase PNG & JPEG */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#CBD2DE] flex items-center gap-2">
                <FileImage className="w-4 h-4 text-[#E2B86B]" />
                <span>Превью готовой вышивки (витрина 3D)</span>
              </h3>
              <label className="flex items-center gap-2 text-xs text-[#9AA3B2] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeUnderlay}
                  onChange={(e) => setIncludeUnderlay(e.target.checked)}
                  className="accent-[#E2B86B]"
                />
                <span>С фото-подложкой</span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  exportCompositionImage({
                    format: 'png',
                    config,
                    sequins,
                    refImage,
                    includeUnderlay,
                    mode: 'realistic',
                  })
                }
                className="min-h-[42px] px-3 py-2 rounded-xl bg-[#222630] hover:bg-[#2B303D] text-xs font-medium text-white flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4 text-[#E2B86B]" />
                <span>Витрина 3D PNG</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportCompositionImage({
                    format: 'jpeg',
                    config,
                    sequins,
                    refImage,
                    includeUnderlay,
                    mode: 'realistic',
                  })
                }
                className="min-h-[42px] px-3 py-2 rounded-xl bg-[#222630] hover:bg-[#2B303D] text-xs font-medium text-white flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4 text-[#E2B86B]" />
                <span>Витрина 3D JPEG</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  exportPresentationCard({
                    format: 'png',
                    config,
                    sequins,
                    bom,
                    costSettings,
                    refImage,
                  })
                }
                className="min-h-[40px] px-3 py-2 rounded-xl bg-[#222630] hover:bg-[#2B303D] text-xs font-medium text-[#CBD2DE] flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Карточка со сметой PNG</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportPresentationCard({
                    format: 'jpeg',
                    config,
                    sequins,
                    bom,
                    costSettings,
                    refImage,
                  })
                }
                className="min-h-[40px] px-3 py-2 rounded-xl bg-[#222630] hover:bg-[#2B303D] text-xs font-medium text-[#CBD2DE] flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Карточка со сметой JPEG</span>
              </button>
            </div>
          </div>

          {/* 3. PDF 1:1 */}
          <div className="pt-4 border-t border-white/10 space-y-2.5">
            <h3 className="text-xs font-semibold text-[#CBD2DE] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#E2B86B]" />
              Печатный PDF в масштабе 1:1 (А4 + лист-ключ)
            </h3>
            <p className="text-[11px] text-[#8E97A8]">
              Точная миллиметровая сетка на 1 или нескольких листах А4, линейка 50 мм, коды цветов и таблица комплектации.
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  exportPdf1To1({
                    mode: 'fabric-print',
                    config,
                    sequins,
                    bom,
                    costSettings,
                    refImage,
                  })
                }
                className="min-h-[42px] px-2.5 py-2 rounded-xl bg-[#E2B86B] hover:bg-[#EBCA88] text-xs font-semibold text-[#111318] flex items-center justify-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>На ткань 1:1</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportPdf1To1({
                    mode: 'schematic',
                    config,
                    sequins,
                    bom,
                    costSettings,
                    refImage,
                  })
                }
                className="min-h-[42px] px-2.5 py-2 rounded-xl bg-[#222630] hover:bg-[#2B303D] text-xs font-medium text-white flex items-center justify-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#E2B86B] shrink-0" />
                <span>Контуры</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportPdf1To1({
                    mode: 'color',
                    config,
                    sequins,
                    bom,
                    costSettings,
                    refImage,
                  })
                }
                className="min-h-[42px] px-2.5 py-2 rounded-xl bg-[#222630] hover:bg-[#2B303D] text-xs font-medium text-white flex items-center justify-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#E2B86B] shrink-0" />
                <span>Цветной</span>
              </button>
            </div>
          </div>

          {/* Save / Load JSON Project */}
          <div className="pt-4 border-t border-white/10 space-y-2.5">
            <h3 className="text-xs font-semibold text-[#CBD2DE]">Файл проекта (.json)</h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  exportProjectJson({
                    version: 1,
                    savedAt: new Date().toISOString(),
                    imageDataUrl,
                    imageNaturalWidth: imageNaturalSize.width,
                    imageNaturalHeight: imageNaturalSize.height,
                    canvasConfig: config,
                    costSettings,
                    sequins,
                  })
                }
                className="min-h-[42px] px-3 py-2 rounded-xl bg-[#222630] hover:bg-[#2B303D] text-xs font-medium text-[#CBD2DE] flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Сохранить проект</span>
              </button>

              <label className="min-h-[42px] px-3 py-2 rounded-xl bg-[#222630] hover:bg-[#2B303D] text-xs font-medium text-[#CBD2DE] flex items-center justify-center gap-2 cursor-pointer transition-colors">
                <Upload className="w-4 h-4 shrink-0" />
                <span>Загрузить проект (.json)</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleJsonImport}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

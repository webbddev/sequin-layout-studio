'use client';

import React, { useEffect, useState } from 'react';
import { Ruler, X, CreditCard, RotateCcw, Check, Minus, Plus } from 'lucide-react';

interface CalibrationModalProps {
  open: boolean;
  currentPxPerMm: number;
  defaultPxPerMm: number;
  onClose: () => void;
  onApply: (pxPerMm: number) => void;
}

type RefTarget = 'card' | 'ruler';

const DEVICE_PRESETS: Array<{ label: string; sub: string; pxPerMm: number }> = [
  { label: 'MacBook Pro 14"', sub: 'По умолчанию · 5.00 px/мм', pxPerMm: 5.0 },
  {
    label: 'MacBook Pro 13" (Late 2013)',
    sub: 'Retina 1280×800 · 4.47 px/мм',
    pxPerMm: 4.47,
  },
  { label: 'MacBook Pro 16"', sub: 'По умолчанию · 5.01 px/мм', pxPerMm: 5.01 },
  { label: 'MacBook Air 13"', sub: 'По умолчанию · 5.10 px/мм', pxPerMm: 5.1 },
  { label: 'Монитор 27" QHD', sub: '2560×1440 · 4.29 px/мм', pxPerMm: 4.29 },
  { label: 'Монитор 27" FullHD', sub: '1920×1080 · 3.22 px/мм', pxPerMm: 3.22 },
  { label: 'Стандарт CSS (96 DPI)', sub: 'Базовый · 3.78 px/мм', pxPerMm: 96 / 25.4 },
];

export default function CalibrationModal({
  open,
  currentPxPerMm,
  defaultPxPerMm,
  onClose,
  onApply,
}: CalibrationModalProps) {
  const [draftPxPerMm, setDraftPxPerMm] = useState(currentPxPerMm);
  const [refTarget, setRefTarget] = useState<RefTarget>('ruler');

  useEffect(() => {
    if (!open) return;
    const id = queueMicrotask
      ? (() => {
          let cancelled = false;
          queueMicrotask(() => {
            if (!cancelled) setDraftPxPerMm(currentPxPerMm);
          });
          return () => {
            cancelled = true;
          };
        })()
      : undefined;
    return id;
  }, [currentPxPerMm, open]);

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

  if (!open) return null;

  const clampRate = (val: number) =>
    Math.round(Math.max(2.5, Math.min(8.5, val)) * 100) / 100;

  const rulerWidthPx = 50 * draftPxPerMm;
  const cardWidthPx = 85.6 * draftPxPerMm;
  const cardHeightPx = 53.98 * draftPxPerMm;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90dvh] rounded-2xl bg-[#181B22] border border-white/15 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Ruler className="w-5 h-5 text-[#E2B86B] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-white truncate">
                Калибровка реального масштаба 1:1
              </h2>
              <p className="text-xs text-[#9AA3B2] truncate">
                Настройте точное соответствие миллиметров вашему экрану
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть калибровку"
            className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[#9AA3B2] hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Quick device presets */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#9AA3B2]">
              Быстрый выбор устройства
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {DEVICE_PRESETS.map((preset) => {
                const isSelected = Math.abs(draftPxPerMm - preset.pxPerMm) < 0.025;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setDraftPxPerMm(clampRate(preset.pxPerMm))}
                    className={`rounded-lg px-3 py-2 text-left border transition-colors ${
                      isSelected
                        ? 'bg-[#E2B86B]/15 border-[#E2B86B] text-white'
                        : 'bg-[#222630] border-white/10 text-[#CBD2DE] hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <div className="text-xs font-semibold leading-snug">{preset.label}</div>
                    <div className="text-[11px] font-mono text-[#8E97A8] truncate mt-0.5">
                      {preset.sub}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive visual calibration target */}
          <div className="rounded-xl bg-[#111318] border border-white/10 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#222630]">
                <button
                  type="button"
                  onClick={() => setRefTarget('ruler')}
                  className={`min-h-[32px] px-3 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    refTarget === 'ruler'
                      ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                      : 'text-[#CBD2DE] hover:text-white'
                  }`}
                >
                  <Ruler className="w-3.5 h-3.5" />
                  <span>Линейка 50 мм</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRefTarget('card')}
                  className={`min-h-[32px] px-3 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    refTarget === 'card'
                      ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                      : 'text-[#CBD2DE] hover:text-white'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Карта 85,6 мм</span>
                </button>
              </div>
              <span className="text-[11px] text-[#9AA3B2]">
                {refTarget === 'ruler'
                  ? 'Приложите линейку и совместите деления 0–50 мм'
                  : 'Приложите банковскую карту и совместите ширину рамки'}
              </span>
            </div>

            {/* Physical ruler or bank card target */}
            <div className="min-h-[140px] flex flex-col items-center justify-center rounded-lg bg-[#181B22] border border-white/5 p-4 overflow-x-auto">
              {refTarget === 'ruler' ? (
                <div className="flex flex-col items-center">
                  <div
                    className="relative border-t-2 border-x border-[#E2B86B] bg-[#222630]/80 rounded-b"
                    style={{ width: rulerWidthPx, height: 48 }}
                  >
                    {Array.from({ length: 51 }, (_, mm) => {
                      const isMajor = mm % 10 === 0;
                      const isMed = mm % 5 === 0 && !isMajor;
                      return (
                        <div
                          key={mm}
                          className="absolute top-0 bg-[#E6E9EF]"
                          style={{
                            left: mm * draftPxPerMm,
                            width: 1,
                            height: isMajor ? 18 : isMed ? 12 : 7,
                            opacity: isMajor ? 0.95 : isMed ? 0.65 : 0.35,
                          }}
                        >
                          {isMajor && (
                            <span
                              className="absolute top-5 -translate-x-1/2 font-mono text-[10px] text-[#CBD2DE] tabular-nums"
                            >
                              {mm}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-2.5 text-[11px] text-[#8E97A8]">
                    Отрезок 0–50 мм (5 см) · сейчас {Math.round(rulerWidthPx)} CSS px
                  </p>
                </div>
              ) : (
                <div className="flex flex-col items-center">
                  <div
                    className="relative rounded-lg border-2 border-[#E2B86B] bg-gradient-to-br from-[#252A36] to-[#191D26] shadow-lg flex flex-col justify-between p-3"
                    style={{
                      width: cardWidthPx,
                      height: cardHeightPx,
                    }}
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono text-[#E2B86B]">
                      <span>85,6 × 54,0 мм</span>
                      <span>ISO ID-1</span>
                    </div>
                    <div className="w-8 h-6 rounded border border-[#E2B86B]/50 bg-[#E2B86B]/15" />
                    <div className="text-[10px] font-mono text-[#9AA3B2] tracking-wider">
                      0000 0000 0000 0000
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Live 1:1 sequin physical check strip */}
            <div className="rounded-lg bg-[#181B22] border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-4">
              <div className="text-xs text-[#CBD2DE]">
                <div className="font-medium text-white">Проверка пайетками на экране</div>
                <div className="text-[11px] text-[#8E97A8]">
                  Положите реальную пайетку прямо поверх круга
                </div>
              </div>
              <div className="flex items-center gap-6">
                {[2, 3, 4].map((d) => {
                  const sizePx = d * draftPxPerMm;
                  return (
                    <div key={d} className="flex flex-col items-center gap-1.5">
                      <div
                        className="rounded-full border border-[#E2B86B] shadow-inner flex items-center justify-center"
                        style={{
                          width: sizePx,
                          height: sizePx,
                          background:
                            'radial-gradient(circle at 35% 35%, #FFF6D6, #E2B86B 65%, #9B742B)',
                        }}
                      >
                        <span
                          className="rounded-full bg-[#111318]"
                          style={{
                            width: Math.max(1.5, sizePx * 0.22),
                            height: Math.max(1.5, sizePx * 0.22),
                          }}
                        />
                      </div>
                      <span className="font-mono text-[11px] tabular-nums text-[#E6E9EF]">
                        {d} мм
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Fine slider + numeric step controls */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#9AA3B2]">Плотность шкалы экрана</span>
                <span className="font-mono tabular-nums text-[#E2B86B] font-semibold">
                  {draftPxPerMm.toFixed(2)} px/мм ({Math.round(draftPxPerMm * 25.4)} PPI)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDraftPxPerMm((v) => clampRate(v - 0.02))}
                  aria-label="Уменьшить плотность"
                  className="min-h-[34px] min-w-[34px] rounded-lg bg-[#222630] hover:bg-[#2C3240] text-[#CBD2DE] flex items-center justify-center transition-colors"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="range"
                  min={2.5}
                  max={8.5}
                  step={0.01}
                  value={draftPxPerMm}
                  onChange={(e) => setDraftPxPerMm(clampRate(Number(e.target.value)))}
                  className="flex-1 studio-slider"
                />
                <button
                  type="button"
                  onClick={() => setDraftPxPerMm((v) => clampRate(v + 0.02))}
                  aria-label="Увеличить плотность"
                  className="min-h-[34px] min-w-[34px] rounded-lg bg-[#222630] hover:bg-[#2C3240] text-[#CBD2DE] flex items-center justify-center transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-[#15181F] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setDraftPxPerMm(clampRate(defaultPxPerMm))}
            className="min-h-[38px] px-3 rounded-lg bg-[#222630] hover:bg-[#2C3240] text-xs text-[#CBD2DE] flex items-center gap-1.5 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сбросить (3.78)</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-4 rounded-lg bg-[#222630] hover:bg-[#2C3240] text-xs text-[#CBD2DE] transition-colors"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={() => {
                onApply(draftPxPerMm);
                onClose();
              }}
              className="min-h-[38px] px-4 rounded-lg bg-[#E2B86B] hover:bg-[#EBCA88] text-xs font-semibold text-[#111318] flex items-center gap-1.5 transition-colors"
            >
              <Check className="w-4 h-4" />
              <span>Применить 1:1</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

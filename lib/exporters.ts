import { jsPDF } from 'jspdf';
import {
  formatSequinColorLabel,
  getMetallicToneStops,
  getSeriesDisplayName,
  hexToRgb,
} from './sequin-palettes';
import { renderComposition } from './sequin-renderer';
import {
  BomSummary,
  CanvasConfig,
  CostSettings,
  SequinItem,
  SequinSeries,
  SerializedProject,
} from './sequin-types';

function drawSwatchDisc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  hex: string,
  series: SequinSeries,
  strokeColor: string,
  lineWidth = 1.5
) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  if (series === 'metallizzati') {
    const stops = getMetallicToneStops(hex);
    const d = r * 0.72;
    const grad = ctx.createLinearGradient(cx - d, cy - d, cx + d, cy + d);
    grad.addColorStop(0, stops.silverPeak);
    grad.addColorStop(0.28, stops.glint);
    grad.addColorStop(0.54, stops.vivid);
    grad.addColorStop(0.78, stops.rich);
    grad.addColorStop(1, stops.deep);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = hex;
  }
  ctx.fill();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Export high-resolution PNG or JPEG (~305 DPI) either as 3D realistic showcase
 * or as a fabric-print stitch map with full photo, needle holes, direction ticks, and kit codes.
 */
export function exportCompositionImage(params: {
  format: 'png' | 'jpeg';
  config: CanvasConfig;
  sequins: SequinItem[];
  refImage: HTMLImageElement | HTMLCanvasElement | null;
  includeUnderlay: boolean;
  mode?: 'realistic' | 'print-guide';
  underlayOpacity?: number;
}) {
  const {
    format,
    config,
    sequins,
    refImage,
    includeUnderlay,
    mode = 'realistic',
    underlayOpacity,
  } = params;
  const pxPerMm = 12; // ~305 DPI crisp export
  const maxDim = 4200;
  const scale = Math.min(
    1,
    maxDim / Math.max(config.physicalWidthMm * pxPerMm, config.physicalHeightMm * pxPerMm)
  );
  const w = Math.max(400, Math.round(config.physicalWidthMm * pxPerMm * scale));
  const h = Math.max(400, Math.round(config.physicalHeightMm * pxPerMm * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const resolvedOpacity = includeUnderlay
    ? underlayOpacity ?? (mode === 'print-guide' ? 100 : config.imageOpacity)
    : 0;

  renderComposition(ctx, w, h, config, sequins, refImage, {
    showGrid: false,
    overrideViewMode: mode === 'print-guide' ? 'schematic' : 'realistic',
    overrideImageOpacity: resolvedOpacity,
  });

  const prefix = mode === 'print-guide' ? 'paillette-fabric-print' : 'paillette-maket';
  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  canvas.toBlob(
    (blob) => {
      if (blob) {
        triggerDownload(
          blob,
          `${prefix}-${Math.round(config.physicalWidthMm)}x${Math.round(config.physicalHeightMm)}mm.${format === 'png' ? 'png' : 'jpg'}`
        );
      }
    },
    mime,
    0.95
  );
}

/**
 * Export a clean light-themed printable key & sewing instruction card for the end customer.
 */
export function exportClientLegendCard(params: {
  format: 'png' | 'jpeg';
  config: CanvasConfig;
  bom: BomSummary;
  costSettings: CostSettings;
}) {
  const { format, config, bom, costSettings } = params;

  const width = 1480;
  const pad = 76;
  const rowH = 54;
  const rowsCount = Math.max(1, bom.items.length);
  const height = Math.max(1200, 480 + rowsCount * rowH + 260);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#B8892E';
  ctx.font = '700 20px sans-serif';
  ctx.fillText('ALEVTINELLE STUDIO · КЛЮЧ К НАБОРУ ВЫШИВКИ', pad, pad + 18);

  ctx.fillStyle = '#111318';
  ctx.font = '700 40px sans-serif';
  ctx.fillText('Карта цветов и инструкция по пришиванию', pad, pad + 68);

  ctx.fillStyle = '#4B5563';
  ctx.font = '500 22px sans-serif';
  ctx.fillText(
    `Полотно: ${Math.round(config.physicalWidthMm)} × ${Math.round(config.physicalHeightMm)} мм  ·  Всего пайеток: ${bom.totalCount} шт.  ·  Комплектация (+${costSettings.reservePercent}%): ${bom.totalWithReserve} шт. (${bom.totalWeightWithReserveGrams.toFixed(1)} г)`,
    pad,
    pad + 114
  );

  // Diameter pills summary
  ctx.fillStyle = '#F3F4F6';
  ctx.fillRect(pad, pad + 144, width - pad * 2, 56);
  ctx.fillStyle = '#111318';
  ctx.font = '600 22px monospace';
  ctx.fillText(
    `2 мм: ${bom.byDiameter[2].withReserve} шт. (${bom.byDiameter[2].grams.toFixed(1)} г)    |    3 мм: ${bom.byDiameter[3].withReserve} шт. (${bom.byDiameter[3].grams.toFixed(1)} г)    |    4 мм: ${bom.byDiameter[4].withReserve} шт. (${bom.byDiameter[4].grams.toFixed(1)} г)`,
    pad + 24,
    pad + 180
  );

  let y = pad + 252;
  ctx.fillStyle = '#6B7280';
  ctx.font = '700 20px sans-serif';
  ctx.fillText('Код', pad + 48, y);
  ctx.fillText('Серия и цвет', pad + 150, y);
  ctx.fillText('Калибр', pad + 750, y);
  ctx.fillText('В схеме', pad + 910, y);
  ctx.fillText(`В наборе (+${costSettings.reservePercent}%)`, pad + 1060, y);
  ctx.fillText('Вес', pad + 1260, y);

  y += 16;
  ctx.strokeStyle = '#D1D5DB';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(width - pad, y);
  ctx.stroke();
  y += 42;

  for (const item of bom.items) {
    // Swatch
    drawSwatchDisc(ctx, pad + 15, y - 8, 13, item.colorHex, item.series, '#9CA3AF', 1.5);

    // Manufacturer color code
    ctx.fillStyle = '#B8892E';
    ctx.font = '700 21px monospace';
    ctx.fillText(item.colorCode ?? '—', pad + 48, y);

    // Series + Latin color name
    ctx.fillStyle = '#111318';
    ctx.font = '600 22px sans-serif';
    ctx.fillText(`${getSeriesDisplayName(item.series)} · ${item.colorName}`, pad + 150, y);

    ctx.font = '500 22px monospace';
    ctx.fillText(`${item.diameterMm} мм`, pad + 750, y);
    ctx.fillStyle = '#4B5563';
    ctx.fillText(`${item.count}`, pad + 910, y);
    ctx.fillStyle = '#111318';
    ctx.font = '700 22px monospace';
    ctx.fillText(`${item.countWithReserve} шт.`, pad + 1060, y);
    ctx.font = '500 22px monospace';
    ctx.fillText(`${item.weightWithReserveGrams.toFixed(1)} г`, pad + 1260, y);

    y += rowH;
  }

  // Sewing instructions block
  y += 28;
  ctx.fillStyle = '#F9FAFB';
  ctx.strokeStyle = '#E5E7EB';
  ctx.lineWidth = 2;
  ctx.fillRect(pad, y, width - pad * 2, 178);
  ctx.strokeRect(pad, y, width - pad * 2, 178);

  ctx.fillStyle = '#111318';
  ctx.font = '700 22px sans-serif';
  ctx.fillText('Как пришивать по схеме на ткани:', pad + 28, y + 40);

  ctx.fillStyle = '#374151';
  ctx.font = '400 20px sans-serif';
  ctx.fillText(
    '1. Число внутри кружка на полотне (2, 3, 4) указывает диаметр пайетки в миллиметрах.',
    pad + 28,
    y + 80
  );
  ctx.fillText(
    '2. Чёрная точка с белым ореолом — центр прокола иглой; цвет кольца показывает оттенок пайетки.',
    pad + 28,
    y + 114
  );
  ctx.fillText(
    '3. Для ровных рядов двигайтесь последовательно вдоль ленты; мелкие детали 2 мм удобно шить бисерной иглой №11–12.',
    pad + 28,
    y + 148
  );

  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  canvas.toBlob(
    (blob) => {
      if (blob) {
        triggerDownload(
          blob,
          `paillette-legend-${Math.round(config.physicalWidthMm)}x${Math.round(config.physicalHeightMm)}mm.${format === 'png' ? 'png' : 'jpg'}`
        );
      }
    },
    mime,
    0.95
  );
}

/**
 * Export a client presentation card (PNG or JPEG) containing the rendered design + BOM summary table.
 */
export function exportPresentationCard(params: {
  format: 'png' | 'jpeg';
  config: CanvasConfig;
  sequins: SequinItem[];
  bom: BomSummary;
  costSettings: CostSettings;
  refImage: HTMLImageElement | HTMLCanvasElement | null;
}) {
  const { format, config, sequins, bom, costSettings, refImage } = params;

  const cardW = 1800;
  const pad = 64;
  const previewMaxW = 920;
  const previewMaxH = 980;
  const aspect = config.physicalWidthMm / config.physicalHeightMm;
  let prevW = previewMaxW;
  let prevH = prevW / aspect;
  if (prevH > previewMaxH) {
    prevH = previewMaxH;
    prevW = prevH * aspect;
  }

  const rowH = 38;
  const visibleItems = bom.items.slice(0, 22);
  const rightColHeight = 310 + visibleItems.length * rowH + 140;
  const cardH = Math.max(1080, Math.round(Math.max(prevH + 220, rightColHeight + 160)));

  const canvas = document.createElement('canvas');
  canvas.width = cardW;
  canvas.height = cardH;
  const ctx = canvas.getContext('2d')!;

  // Card dark atelier background
  ctx.fillStyle = '#13161D';
  ctx.fillRect(0, 0, cardW, cardH);

  // Header
  ctx.fillStyle = '#E2B86B';
  ctx.font = '600 18px sans-serif';
  ctx.fillText('ПАЙЕТКА СТУДИЯ · КАРТОЧКА ПРОЕКТА', pad, pad + 18);

  ctx.fillStyle = '#F4F5F7';
  ctx.font = '700 34px sans-serif';
  ctx.fillText(
    `Макет вышивки ${Math.round(config.physicalWidthMm)} × ${Math.round(config.physicalHeightMm)} мм`,
    pad,
    pad + 64
  );

  // Preview frame
  const prevX = pad;
  const prevY = pad + 104;
  ctx.fillStyle = '#1B1F29';
  ctx.fillRect(prevX - 12, prevY - 12, prevW + 24, prevH + 24);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.strokeRect(prevX - 12, prevY - 12, prevW + 24, prevH + 24);

  const offscreen = document.createElement('canvas');
  offscreen.width = Math.round(prevW);
  offscreen.height = Math.round(prevH);
  const octx = offscreen.getContext('2d')!;
  renderComposition(octx, offscreen.width, offscreen.height, config, sequins, refImage, {
    showGrid: false,
    overrideViewMode: 'realistic',
  });
  ctx.drawImage(offscreen, prevX, prevY);

  // Right column: BOM Summary
  const rx = pad + previewMaxW + 56;
  const rw = cardW - rx - pad;
  let ry = prevY + 12;

  ctx.fillStyle = '#F4F5F7';
  ctx.font = '700 26px sans-serif';
  ctx.fillText('Спецификация материалов', rx, ry);
  ry += 38;

  // Summary metrics
  ctx.fillStyle = '#1B1F29';
  ctx.fillRect(rx, ry, rw, 108);
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.strokeRect(rx, ry, rw, 108);

  ctx.fillStyle = '#9AA3B2';
  ctx.font = '500 15px sans-serif';
  ctx.fillText('Всего пайеток', rx + 20, ry + 32);
  ctx.fillText(`С запасом +${costSettings.reservePercent}%`, rx + 210, ry + 32);
  ctx.fillText('Ориентировочный вес', rx + 430, ry + 32);

  ctx.fillStyle = '#F4F5F7';
  ctx.font = '700 28px monospace';
  ctx.fillText(`${bom.totalCount} шт.`, rx + 20, ry + 74);
  ctx.fillStyle = '#E2B86B';
  ctx.fillText(`${bom.totalWithReserve} шт.`, rx + 210, ry + 74);
  ctx.fillStyle = '#F4F5F7';
  ctx.fillText(`${bom.totalWeightWithReserveGrams.toFixed(1)} г`, rx + 430, ry + 74);

  ry += 134;

  // Diameter breakdown line
  ctx.fillStyle = '#CBD2DE';
  ctx.font = '500 17px sans-serif';
  ctx.fillText(
    `2 мм: ${bom.byDiameter[2].count} шт.   ·   3 мм: ${bom.byDiameter[3].count} шт.   ·   4 мм: ${bom.byDiameter[4].count} шт.`,
    rx,
    ry
  );
  ry += 36;

  // Table header
  ctx.fillStyle = '#8E97A8';
  ctx.font = '600 14px sans-serif';
  ctx.fillText('Серия и оттенок', rx, ry);
  ctx.fillText('Размер', rx + 390, ry);
  ctx.fillText('Кол-во', rx + 500, ry);
  ctx.fillText('С запасом', rx + 610, ry);
  ry += 14;
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.moveTo(rx, ry);
  ctx.lineTo(rx + rw, ry);
  ctx.stroke();
  ry += 24;

  for (const item of visibleItems) {
    // Swatch
    drawSwatchDisc(
      ctx,
      rx + 10,
      ry - 5,
      8,
      item.colorHex,
      item.series,
      'rgba(255,255,255,0.35)',
      1
    );

    ctx.fillStyle = '#E6E9EF';
    ctx.font = '500 15px sans-serif';
    const label = `${getSeriesDisplayName(item.series)} · ${formatSequinColorLabel(item.colorName, item.colorCode)}`;
    ctx.fillText(label.slice(0, 42), rx + 26, ry);

    ctx.fillStyle = '#CBD2DE';
    ctx.font = '500 16px monospace';
    ctx.fillText(`${item.diameterMm} мм`, rx + 390, ry);
    ctx.fillText(`${item.count}`, rx + 500, ry);
    ctx.fillStyle = '#E2B86B';
    ctx.fillText(`${item.countWithReserve}`, rx + 610, ry);

    ry += rowH;
  }

  if (bom.items.length > visibleItems.length) {
    ctx.fillStyle = '#8E97A8';
    ctx.font = '400 15px sans-serif';
    ctx.fillText(`+ ещё ${bom.items.length - visibleItems.length} позиций в полной смете`, rx, ry);
    ry += 30;
  }

  if (bom.totalEstimatedCost > 0) {
    ry += 16;
    ctx.fillStyle = '#1B1F29';
    ctx.fillRect(rx, ry, rw, 64);
    ctx.fillStyle = '#9AA3B2';
    ctx.font = '500 16px sans-serif';
    ctx.fillText('Оценка стоимости композиции:', rx + 20, ry + 38);
    ctx.fillStyle = '#E2B86B';
    ctx.font = '700 24px monospace';
    ctx.fillText(`${Math.round(bom.totalEstimatedCost)} ${costSettings.currency}`, rx + 360, ry + 40);
  }

  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  canvas.toBlob(
    (blob) => {
      if (blob) {
        triggerDownload(
          blob,
          `paillette-card-${Math.round(config.physicalWidthMm)}x${Math.round(config.physicalHeightMm)}mm.${format === 'png' ? 'png' : 'jpg'}`
        );
      }
    },
    mime,
    0.94
  );
}

/**
 * Helper: render Cyrillic header/summary onto a transparent/white canvas for embedding into jsPDF
 * (avoids jsPDF standard Helvetica Cyrillic glyph encoding issues while keeping sequins 100% vector 1:1).
 */
function renderCyrillicHeaderImage(text: string, widthPx = 1200, heightPx = 56): string {
  const c = document.createElement('canvas');
  c.width = widthPx;
  c.height = heightPx;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, widthPx, heightPx);
  ctx.fillStyle = '#111318';
  ctx.font = '600 24px sans-serif';
  ctx.fillText(text, 0, 34);
  return c.toDataURL('image/png');
}

/**
 * Export true 1:1 millimeter vector PDF on A4 sheets (210 x 297 mm) with automatic tiling
 * for designs larger than a single printable A4 frame, plus a 50mm calibration ruler and BOM page.
 */
export function exportPdf1To1(params: {
  mode: 'fabric-print' | 'schematic' | 'color';
  config: CanvasConfig;
  sequins: SequinItem[];
  bom: BomSummary;
  costSettings: CostSettings;
  refImage: HTMLImageElement | HTMLCanvasElement | null;
}) {
  const { mode, config, sequins, bom, costSettings, refImage } = params;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const pageH = 297;
  const margin = 12;
  const headerH = 14;
  const printableW = pageW - margin * 2; // 186 mm
  const printableH = pageH - margin * 2 - headerH; // 259 mm

  const cols = Math.max(1, Math.ceil(config.physicalWidthMm / printableW));
  const rows = Math.max(1, Math.ceil(config.physicalHeightMm / printableH));

  // Pre-render aligned reference photo at ~6 px/mm so every A4 tile receives its exact crop
  let fullRefCanvas: HTMLCanvasElement | null = null;
  const refPxPerMm = 6;
  const targetAlpha =
    mode === 'fabric-print'
      ? 1
      : mode === 'schematic'
        ? 0.22
        : Math.max(0.05, config.imageOpacity / 100);

  if (refImage && (mode === 'fabric-print' || config.imageOpacity > 0)) {
    const c = document.createElement('canvas');
    c.width = Math.max(300, Math.round(config.physicalWidthMm * refPxPerMm));
    c.height = Math.max(300, Math.round(config.physicalHeightMm * refPxPerMm));
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = mode === 'fabric-print' ? config.clothColor : '#FFFFFF';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.globalAlpha = targetAlpha;
    const imgScale = config.imageScale ?? 1;
    const offX = (config.imageOffsetXMm ?? 0) * refPxPerMm;
    const offY = (config.imageOffsetYMm ?? 0) * refPxPerMm;
    const drawW = c.width * imgScale;
    const drawH = c.height * imgScale;
    ctx.drawImage(
      refImage,
      c.width / 2 + offX - drawW / 2,
      c.height / 2 + offY - drawH / 2,
      drawW,
      drawH
    );
    fullRefCanvas = c;
  }

  let pageIndex = 0;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      if (pageIndex > 0) doc.addPage('a4', 'portrait');
      pageIndex++;

      const tileOriginX = col * printableW;
      const tileOriginY = row * printableH;
      const tileW = Math.min(printableW, config.physicalWidthMm - tileOriginX);
      const tileH = Math.min(printableH, config.physicalHeightMm - tileOriginY);

      const offsetX = cols === 1 ? margin + (printableW - tileW) / 2 : margin;
      const offsetY = rows === 1 ? margin + headerH + (printableH - tileH) / 2 : margin + headerH;

      const modeLabel =
        mode === 'fabric-print'
          ? 'Принт на ткань 1:1'
          : mode === 'schematic'
            ? 'Контур-схема 1:1'
            : 'Цветной макет 1:1';
      const headerLabel = `Alevtinelle Studio · ${modeLabel} (${Math.round(config.physicalWidthMm)}×${Math.round(config.physicalHeightMm)} мм) · Лист ${pageIndex}/${cols * rows}`;
      const headerImg = renderCyrillicHeaderImage(headerLabel, 1400, 48);
      doc.addImage(headerImg, 'PNG', margin, 6, 132, 5.5);

      if (pageIndex === 1) {
        const rx = pageW - margin - 50;
        const ry = 10;
        doc.setDrawColor(20, 20, 20);
        doc.setLineWidth(0.35);
        doc.line(rx, ry, rx + 50, ry);
        for (let mm = 0; mm <= 50; mm += 10) {
          doc.line(rx + mm, ry - 2, rx + mm, ry + 1.2);
        }
        doc.setFontSize(7);
        doc.setTextColor(40, 40, 40);
        doc.text('50 mm (1:1)', rx + 18, ry - 2.6);
      }

      // Slice exact 1:1 tile crop from aligned reference image (works on 1 or multiple A4 sheets)
      if (fullRefCanvas) {
        const sx = Math.round(tileOriginX * refPxPerMm);
        const sy = Math.round(tileOriginY * refPxPerMm);
        const sw = Math.max(1, Math.round(tileW * refPxPerMm));
        const sh = Math.max(1, Math.round(tileH * refPxPerMm));
        const tileCanvas = document.createElement('canvas');
        tileCanvas.width = sw;
        tileCanvas.height = sh;
        const tctx = tileCanvas.getContext('2d')!;
        tctx.drawImage(fullRefCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
        doc.addImage(
          tileCanvas.toDataURL('image/jpeg', 0.9),
          'JPEG',
          offsetX,
          offsetY,
          tileW,
          tileH
        );
      }

      doc.setDrawColor(180, 180, 180);
      doc.setLineWidth(0.2);
      doc.rect(offsetX, offsetY, tileW, tileH);

      // Vector sequins in exact millimeters
      for (const seq of sequins) {
        const r = seq.diameterMm / 2;
        if (
          seq.xMm + r < tileOriginX ||
          seq.xMm - r > tileOriginX + tileW ||
          seq.yMm + r < tileOriginY ||
          seq.yMm - r > tileOriginY + tileH
        ) {
          continue;
        }

        const px = offsetX + (seq.xMm - tileOriginX);
        const py = offsetY + (seq.yMm - tileOriginY);
        const rgb = hexToRgb(seq.colorHex);

        if (mode === 'color') {
          doc.setFillColor(rgb.r, rgb.g, rgb.b);
          doc.setDrawColor(Math.max(0, rgb.r - 45), Math.max(0, rgb.g - 45), Math.max(0, rgb.b - 45));
          doc.setLineWidth(0.15);
          doc.circle(px, py, r, 'FD');
        } else {
          // High-contrast cased circle for fabric print / schematic (without stitch direction tick)
          doc.setDrawColor(25, 25, 30);
          doc.setLineWidth(0.26);
          doc.circle(px, py, r, 'S');

          doc.setDrawColor(rgb.r, rgb.g, rgb.b);
          doc.setLineWidth(0.15);
          doc.circle(px, py, Math.max(0.4, r - 0.08), 'S');
        }

        // White halo + dark needle hole dot in exact center
        doc.setFillColor(255, 255, 255);
        doc.circle(px, py, 0.28, 'F');
        doc.setFillColor(18, 20, 24);
        doc.circle(px, py, 0.19, 'F');

        // Print millimeter diameter inside circles in schematic / fabric-print modes
        if (mode !== 'color') {
          doc.setFontSize(seq.diameterMm >= 4 ? 3.2 : seq.diameterMm >= 3 ? 2.5 : 1.9);
          doc.setTextColor(18, 20, 24);
          doc.text(String(seq.diameterMm), px, py + r * 0.56, { align: 'center' });
        }
      }
    }
  }

  // Final page: BOM & Kit Bag Key rendered crisply via high-res canvas
  doc.addPage('a4', 'portrait');
  const bomCanvas = document.createElement('canvas');
  bomCanvas.width = 1480;
  bomCanvas.height = 2090;
  const bctx = bomCanvas.getContext('2d')!;
  bctx.fillStyle = '#FFFFFF';
  bctx.fillRect(0, 0, bomCanvas.width, bomCanvas.height);

  bctx.fillStyle = '#111318';
  bctx.font = '700 42px sans-serif';
  bctx.fillText('Ключ к схеме и спецификация материалов', 80, 110);

  bctx.fillStyle = '#4B5563';
  bctx.font = '500 24px sans-serif';
  bctx.fillText(
    `Размер макета: ${Math.round(config.physicalWidthMm)} × ${Math.round(config.physicalHeightMm)} мм  ·  Всего: ${bom.totalCount} шт.  ·  С запасом +${costSettings.reservePercent}%: ${bom.totalWithReserve} шт. (${bom.totalWeightWithReserveGrams.toFixed(1)} г)`,
    80,
    162
  );

  bctx.fillText(
    `По диаметрам:  2 мм — ${bom.byDiameter[2].count} шт.   |   3 мм — ${bom.byDiameter[3].count} шт.   |   4 мм — ${bom.byDiameter[4].count} шт.`,
    80,
    210
  );

  let y = 290;
  bctx.fillStyle = '#6B7280';
  bctx.font = '600 22px sans-serif';
  bctx.fillText('Цвет', 80, y);
  bctx.fillText('Серия, код и цвет', 145, y);
  bctx.fillText('Размер', 760, y);
  bctx.fillText('Кол-во', 940, y);
  bctx.fillText(`С запасом (+${costSettings.reservePercent}%)`, 1100, y);
  bctx.fillText('Вес', 1320, y);

  y += 20;
  bctx.strokeStyle = '#D1D5DB';
  bctx.lineWidth = 2;
  bctx.beginPath();
  bctx.moveTo(80, y);
  bctx.lineTo(1400, y);
  bctx.stroke();
  y += 42;

  for (const item of bom.items.slice(0, 32)) {
    drawSwatchDisc(bctx, 98, y - 7, 13, item.colorHex, item.series, '#9CA3AF', 1.5);

    bctx.fillStyle = '#111318';
    bctx.font = '500 22px sans-serif';
    bctx.fillText(
      `${getSeriesDisplayName(item.series)} · ${formatSequinColorLabel(item.colorName, item.colorCode)}`,
      145,
      y
    );

    bctx.font = '500 22px monospace';
    bctx.fillText(`${item.diameterMm} мм`, 760, y);
    bctx.fillText(`${item.count}`, 940, y);
    bctx.fillText(`${item.countWithReserve}`, 1100, y);
    bctx.fillText(`${item.weightWithReserveGrams.toFixed(1)} г`, 1320, y);

    y += 48;
  }

  const bomDataUrl = bomCanvas.toDataURL('image/jpeg', 0.92);
  doc.addImage(bomDataUrl, 'JPEG', 0, 0, pageW, pageH);

  doc.save(
    `paillette-1to1-${mode}-${Math.round(config.physicalWidthMm)}x${Math.round(config.physicalHeightMm)}mm.pdf`
  );
}

export function exportProjectJson(project: SerializedProject) {
  const blob = new Blob([JSON.stringify(project, null, 2)], {
    type: 'application/json',
  });
  triggerDownload(blob, `paillette-project-${new Date().toISOString().slice(0, 10)}.json`);
}

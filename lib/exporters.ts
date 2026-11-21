import { jsPDF } from 'jspdf';
import { getSeriesDisplayName, hexToRgb } from './sequin-palettes';
import { renderComposition } from './sequin-renderer';
import {
  BomSummary,
  CanvasConfig,
  CostSettings,
  SequinItem,
  SerializedProject,
} from './sequin-types';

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
 * Export pure high-resolution PNG or JPEG of the sequin composition.
 */
export function exportCompositionImage(params: {
  format: 'png' | 'jpeg';
  config: CanvasConfig;
  sequins: SequinItem[];
  refImage: HTMLImageElement | HTMLCanvasElement | null;
  includeUnderlay: boolean;
}) {
  const { format, config, sequins, refImage, includeUnderlay } = params;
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

  renderComposition(ctx, w, h, config, sequins, refImage, {
    showGrid: false,
    overrideViewMode: 'realistic',
    overrideImageOpacity: includeUnderlay ? config.imageOpacity : 0,
  });

  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  canvas.toBlob(
    (blob) => {
      if (blob) {
        triggerDownload(
          blob,
          `paillette-maket-${Math.round(config.physicalWidthMm)}x${Math.round(config.physicalHeightMm)}mm.${format === 'png' ? 'png' : 'jpg'}`
        );
      }
    },
    mime,
    0.94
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
    ctx.fillStyle = item.colorHex;
    ctx.beginPath();
    ctx.arc(rx + 10, ry - 5, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#E6E9EF';
    ctx.font = '500 16px sans-serif';
    const label = `${getSeriesDisplayName(item.series)} · ${item.colorName}`;
    ctx.fillText(label.slice(0, 32), rx + 28, ry);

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
  mode: 'schematic' | 'color';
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

  // Pre-render ghost reference image if schematic or color PDF wants faint guide
  let fullRefDataUrl: string | null = null;
  if (refImage && config.imageOpacity > 0) {
    const c = document.createElement('canvas');
    c.width = Math.max(300, Math.round(config.physicalWidthMm * 5));
    c.height = Math.max(300, Math.round(config.physicalHeightMm * 5));
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.globalAlpha = mode === 'schematic' ? 0.18 : config.imageOpacity / 100;
    const imgScale = config.imageScale ?? 1;
    const pxPerMmPdf = c.width / config.physicalWidthMm;
    const offX = (config.imageOffsetXMm ?? 0) * pxPerMmPdf;
    const offY = (config.imageOffsetYMm ?? 0) * pxPerMmPdf;
    const drawW = c.width * imgScale;
    const drawH = c.height * imgScale;
    ctx.drawImage(refImage, c.width / 2 + offX - drawW / 2, c.height / 2 + offY - drawH / 2, drawW, drawH);
    fullRefDataUrl = c.toDataURL('image/jpeg', 0.85);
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

      // Center on page if single tile
      const offsetX = cols === 1 ? margin + (printableW - tileW) / 2 : margin;
      const offsetY = rows === 1 ? margin + headerH + (printableH - tileH) / 2 : margin + headerH;

      // Cyrillic header via canvas PNG
      const headerLabel = `Пайетка Студия · Масштаб 1:1 (${Math.round(config.physicalWidthMm)}×${Math.round(config.physicalHeightMm)} мм) · Лист ${pageIndex}/${cols * rows}`;
      const headerImg = renderCyrillicHeaderImage(headerLabel, 1400, 48);
      doc.addImage(headerImg, 'PNG', margin, 6, 130, 5.5);

      // 50mm calibration ruler on page 1 top-right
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

      // Faint underlay cropped conceptually or full if single page
      if (fullRefDataUrl && cols === 1 && rows === 1) {
        doc.addImage(
          fullRefDataUrl,
          'JPEG',
          offsetX,
          offsetY,
          config.physicalWidthMm,
          config.physicalHeightMm
        );
      }

      // Tile border / crop marks
      doc.setDrawColor(190, 190, 190);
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
          doc.setDrawColor(rgb.r, rgb.g, rgb.b);
          doc.setLineWidth(0.25);
          doc.circle(px, py, r, 'S');
        }

        // Center needle hole dot (exact 0.2mm radius)
        doc.setFillColor(30, 30, 30);
        doc.circle(px, py, 0.22, 'F');
      }
    }
  }

  // Final page: BOM Summary rendered crisply via high-res canvas
  doc.addPage('a4', 'portrait');
  const bomCanvas = document.createElement('canvas');
  bomCanvas.width = 1480;
  bomCanvas.height = 2090;
  const bctx = bomCanvas.getContext('2d')!;
  bctx.fillStyle = '#FFFFFF';
  bctx.fillRect(0, 0, bomCanvas.width, bomCanvas.height);

  bctx.fillStyle = '#111318';
  bctx.font = '700 42px sans-serif';
  bctx.fillText('Спецификация пайеток', 80, 110);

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
  bctx.fillText('Серия и цвет', 80, y);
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

  for (const item of bom.items.slice(0, 34)) {
    bctx.fillStyle = item.colorHex;
    bctx.beginPath();
    bctx.arc(96, y - 7, 12, 0, Math.PI * 2);
    bctx.fill();
    bctx.strokeStyle = '#9CA3AF';
    bctx.lineWidth = 1.5;
    bctx.stroke();

    bctx.fillStyle = '#111318';
    bctx.font = '500 23px sans-serif';
    bctx.fillText(`${getSeriesDisplayName(item.series)} · ${item.colorName}`, 126, y);

    bctx.font = '500 23px monospace';
    bctx.fillText(`${item.diameterMm} мм`, 760, y);
    bctx.fillText(`${item.count}`, 940, y);
    bctx.fillText(`${item.countWithReserve}`, 1100, y);
    bctx.fillText(`${item.weightWithReserveGrams.toFixed(1)} г`, 1320, y);

    y += 48;
  }

  const bomDataUrl = bomCanvas.toDataURL('image/jpeg', 0.92);
  doc.addImage(bomDataUrl, 'JPEG', 0, 0, pageW, pageH);

  doc.save(
    `paillette-1to1-${Math.round(config.physicalWidthMm)}x${Math.round(config.physicalHeightMm)}mm.pdf`
  );
}

export function exportProjectJson(project: SerializedProject) {
  const blob = new Blob([JSON.stringify(project, null, 2)], {
    type: 'application/json',
  });
  triggerDownload(blob, `paillette-project-${new Date().toISOString().slice(0, 10)}.json`);
}

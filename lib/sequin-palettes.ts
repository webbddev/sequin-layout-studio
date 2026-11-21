import { PaletteColor, SequinSeries } from './sequin-types';

export const SERIES_INFO: Record<
  Exclude<SequinSeries, 'custom'>,
  {
    label: string;
    subtitle: string;
    defaultOpacity: number;
  }
> = {
  opaline: {
    label: 'Opaline',
    subtitle: 'Полупрозрачный перламутр',
    defaultOpacity: 0.78,
  },
  satinati: {
    label: 'Satinati',
    subtitle: 'Шёлково-матовый сатин',
    defaultOpacity: 0.96,
  },
  metallizzati: {
    label: 'Metallizzati',
    subtitle: 'Зеркальный металлик',
    defaultOpacity: 1.0,
  },
};

export const SEQUIN_PALETTES: Record<Exclude<SequinSeries, 'custom'>, PaletteColor[]> = {
  opaline: [
    { id: 'op-1', series: 'opaline', name: 'Молочный опал', hex: '#F6F3EC' },
    { id: 'op-2', series: 'opaline', name: 'Жемчужный крем', hex: '#EDE2D3' },
    { id: 'op-3', series: 'opaline', name: 'Нежный персик', hex: '#F4CBB9' },
    { id: 'op-4', series: 'opaline', name: 'Пудровая роза', hex: '#EAB8C4' },
    { id: 'op-5', series: 'opaline', name: 'Пион опал', hex: '#DE8FA6' },
    { id: 'op-6', series: 'opaline', name: 'Лавандовый туман', hex: '#CBB8E6' },
    { id: 'op-7', series: 'opaline', name: 'Сиреневый лёд', hex: '#A996D4' },
    { id: 'op-8', series: 'opaline', name: 'Небесный опал', hex: '#AED4EE' },
    { id: 'op-9', series: 'opaline', name: 'Льдистая бирюза', hex: '#93DCD6' },
    { id: 'op-10', series: 'opaline', name: 'Мятный иней', hex: '#B4E3C9' },
    { id: 'op-11', series: 'opaline', name: 'Фисташка опал', hex: '#CBE2A8' },
    { id: 'op-12', series: 'opaline', name: 'Лимонный кварц', hex: '#F3E7A2' },
    { id: 'op-13', series: 'opaline', name: 'Тёплый янтарь', hex: '#E9BA7A' },
    { id: 'op-14', series: 'opaline', name: 'Коралловый опал', hex: '#EA8D7C' },
    { id: 'op-15', series: 'opaline', name: 'Вишнёвый кварц', hex: '#B94D65' },
    { id: 'op-16', series: 'opaline', name: 'Сапфировая дымка', hex: '#5D80BD' },
    { id: 'op-17', series: 'opaline', name: 'Дымчатый хрусталь', hex: '#9DA4B0' },
    { id: 'op-18', series: 'opaline', name: 'Шоколадный опал', hex: '#7A5B50' },
  ],
  satinati: [
    { id: 'sa-1', series: 'satinati', name: 'Белый шёлк', hex: '#F2F2F0' },
    { id: 'sa-2', series: 'satinati', name: 'Слоновая кость', hex: '#E6DEC8' },
    { id: 'sa-3', series: 'satinati', name: 'Карамель сатин', hex: '#CFA47A' },
    { id: 'sa-4', series: 'satinati', name: 'Терракота', hex: '#C16247' },
    { id: 'sa-5', series: 'satinati', name: 'Алый матовый', hex: '#C42B35' },
    { id: 'sa-6', series: 'satinati', name: 'Бордо бархат', hex: '#7B1E2E' },
    { id: 'sa-7', series: 'satinati', name: 'Пыльная роза', hex: '#C77E8E' },
    { id: 'sa-8', series: 'satinati', name: 'Фуксия сатин', hex: '#BE347A' },
    { id: 'sa-9', series: 'satinati', name: 'Слива матовая', hex: '#63335D' },
    { id: 'sa-10', series: 'satinati', name: 'Индиго шёлк', hex: '#2F467A' },
    { id: 'sa-11', series: 'satinati', name: 'Васильковый сатин', hex: '#4B74BD' },
    { id: 'sa-12', series: 'satinati', name: 'Морская волна', hex: '#2D858D' },
    { id: 'sa-13', series: 'satinati', name: 'Изумруд матовый', hex: '#257555' },
    { id: 'sa-14', series: 'satinati', name: 'Оливковый шёлк', hex: '#758246' },
    { id: 'sa-15', series: 'satinati', name: 'Горчица сатин', hex: '#D1A135' },
    { id: 'sa-16', series: 'satinati', name: 'Тёплый тауп', hex: '#8F7E74' },
    { id: 'sa-17', series: 'satinati', name: 'Графит сатин', hex: '#3E434D' },
    { id: 'sa-18', series: 'satinati', name: 'Угольно-чёрный', hex: '#1B1D22' },
  ],
  metallizzati: [
    { id: 'me-1', series: 'metallizzati', name: 'Зеркальное серебро', hex: '#D8DDE6' },
    { id: 'me-2', series: 'metallizzati', name: 'Светлое золото', hex: '#F0D47A' },
    { id: 'me-3', series: 'metallizzati', name: 'Классическое золото', hex: '#D9A73E' },
    { id: 'me-4', series: 'metallizzati', name: 'Розовое золото', hex: '#DF9B8A' },
    { id: 'me-5', series: 'metallizzati', name: 'Медный блеск', hex: '#C66D42' },
    { id: 'me-6', series: 'metallizzati', name: 'Античная бронза', hex: '#8F6A42' },
    { id: 'me-7', series: 'metallizzati', name: 'Рубин металлик', hex: '#B91C3C' },
    { id: 'me-8', series: 'metallizzati', name: 'Малиновый хром', hex: '#D62D79' },
    { id: 'me-9', series: 'metallizzati', name: 'Аметист металлик', hex: '#7D41AD' },
    { id: 'me-10', series: 'metallizzati', name: 'Кобальт хром', hex: '#2558C4' },
    { id: 'me-11', series: 'metallizzati', name: 'Голубой лёд металлик', hex: '#4AA8DE' },
    { id: 'me-12', series: 'metallizzati', name: 'Бирюза металлик', hex: '#1CA8A1' },
    { id: 'me-13', series: 'metallizzati', name: 'Изумруд металлик', hex: '#168755' },
    { id: 'me-14', series: 'metallizzati', name: 'Лайм хром', hex: '#7AB82E' },
    { id: 'me-15', series: 'metallizzati', name: 'Стальной никель', hex: '#8D95A5' },
    { id: 'me-16', series: 'metallizzati', name: 'Тёмный гематит', hex: '#4A4F5A' },
    { id: 'me-17', series: 'metallizzati', name: 'Чёрный агат', hex: '#1F2229' },
    { id: 'me-18', series: 'metallizzati', name: 'Шампань фольга', hex: '#E5CFA3' },
  ],
};

export const ALL_PALETTE_COLORS: PaletteColor[] = [
  ...SEQUIN_PALETTES.opaline,
  ...SEQUIN_PALETTES.satinati,
  ...SEQUIN_PALETTES.metallizzati,
];

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 226, g: 184, b: 107 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/**
 * Weighted perceptual RGB distance to match sampled pixels to physical sequin colors.
 */
export function findNearestPaletteColor(
  r: number,
  g: number,
  b: number,
  restrictSeries?: Exclude<SequinSeries, 'custom'>
): PaletteColor {
  const pool = restrictSeries ? SEQUIN_PALETTES[restrictSeries] : ALL_PALETTE_COLORS;
  let best = pool[0];
  let bestDist = Infinity;

  for (const item of pool) {
    const rgb = hexToRgb(item.hex);
    const rmean = (r + rgb.r) / 2;
    const dr = r - rgb.r;
    const dg = g - rgb.g;
    const db = b - rgb.b;
    const dist =
      (2 + rmean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rmean) / 256) * db * db;
    if (dist < bestDist) {
      bestDist = dist;
      best = item;
    }
  }
  return best;
}

export function getSeriesDisplayName(series: SequinSeries): string {
  switch (series) {
    case 'opaline':
      return 'Opaline';
    case 'satinati':
      return 'Satinati';
    case 'metallizzati':
      return 'Metallizzati';
    case 'custom':
      return 'Свой';
  }
}

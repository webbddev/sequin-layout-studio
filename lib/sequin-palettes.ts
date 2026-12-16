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
    subtitle: 'Opaline 2005 · перламутр',
    defaultOpacity: 0.78,
  },
  satinati: {
    label: 'Satinati',
    subtitle: 'Satinati MT 2007 · сатин',
    defaultOpacity: 0.96,
  },
  metallizzati: {
    label: 'Metallizzati',
    subtitle: 'Metallizzati 2005 · серебряная база',
    defaultOpacity: 1.0,
  },
};

export const SEQUIN_PALETTES: Record<Exclude<SequinSeries, 'custom'>, PaletteColor[]> = {
  opaline: [
    { id: 'op-1004', code: '1004', series: 'opaline', name: 'bianco ghiaccio', hex: '#F0F1F2' },
    { id: 'op-1024', code: '1024', series: 'opaline', name: 'bianco avorio', hex: '#EDE9DE' },
    { id: 'op-1034', code: '1034', series: 'opaline', name: 'cream', hex: '#F4E6C4' },
    { id: 'op-2014', code: '2014', series: 'opaline', name: 'giallo', hex: '#FED000' },
    { id: 'op-2134', code: '2134', series: 'opaline', name: 'giallo limone', hex: '#FAE800' },
    { id: 'op-3004', code: '3004', series: 'opaline', name: 'arancio chiaro', hex: '#FF9302' },
    { id: 'op-3194', code: '3194', series: 'opaline', name: 'arancione', hex: '#F14100' },
    { id: 'op-3344', code: '3344', series: 'opaline', name: 'rosa baby', hex: '#F4C9CC' },
    { id: 'op-3394', code: '3394', series: 'opaline', name: 'rosa antico', hex: '#DFB1BC' },
    { id: 'op-3504', code: '3504', series: 'opaline', name: 'rosa fucsia', hex: '#F070BF' },
    { id: 'op-4064', code: '4064', series: 'opaline', name: 'rosso vivo', hex: '#D20101' },
    { id: 'op-4374', code: '4374', series: 'opaline', name: 'rosso fucsia', hex: '#F90024' },
    { id: 'op-4494', code: '4494', series: 'opaline', name: 'rosso scarlatto', hex: '#BA0001' },
    { id: 'op-4504', code: '4504', series: 'opaline', name: 'bordeaux', hex: '#904257' },
    { id: 'op-5084', code: '5084', series: 'opaline', name: 'glicine', hex: '#8F93DC' },
    { id: 'op-5144', code: '5144', series: 'opaline', name: 'lilla', hex: '#B38EDF' },
    { id: 'op-5234', code: '5234', series: 'opaline', name: 'vinaccia', hex: '#6C3667' },
    { id: 'op-5254', code: '5254', series: 'opaline', name: 'blu viola', hex: '#423765' },
    { id: 'op-6044', code: '6044', series: 'opaline', name: 'turchese', hex: '#00CED9' },
    { id: 'op-6774', code: '6774', series: 'opaline', name: 'blu elettrico', hex: '#010066' },
    { id: 'op-6104', code: '6104', series: 'opaline', name: 'azzurro chiaro', hex: '#96E1E3' },
    { id: 'op-6904', code: '6904', series: 'opaline', name: 'blu notte', hex: '#495873' },
    { id: 'op-7664', code: '7664', series: 'opaline', name: 'verde chiaro', hex: '#97E882' },
    { id: 'op-7654', code: '7654', series: 'opaline', name: 'verde pisello', hex: '#98AF01' },
    { id: 'op-7244', code: '7244', series: 'opaline', name: 'verde militare', hex: '#64653E' },
    { id: 'op-7994', code: '7994', series: 'opaline', name: 'verde bottiglia', hex: '#455B34' },
    { id: 'op-8134', code: '8134', series: 'opaline', name: 'sabbia', hex: '#E5C69B' },
    { id: 'op-8234', code: '8234', series: 'opaline', name: 'nocciola', hex: '#C5A783' },
    { id: 'op-8154', code: '8154', series: 'opaline', name: 'marrone', hex: '#5E4137' },
    { id: 'op-9004', code: '9004', series: 'opaline', name: 'grigio fumo', hex: '#837880' },
  ],
  satinati: [
    { id: 'sa-226W', code: '226W', series: 'satinati', name: 'champagne', hex: '#F0ECE5' },
    { id: 'sa-216W', code: '216W', series: 'satinati', name: 'giallo sole', hex: '#F3DC82' },
    { id: 'sa-236W', code: '236W', series: 'satinati', name: 'oro giallo', hex: '#F7DFAA' },
    { id: 'sa-256W', code: '256W', series: 'satinati', name: 'rame', hex: '#E37C35' },
    { id: 'sa-336W', code: '336W', series: 'satinati', name: 'rosa antico', hex: '#E1AA7C' },
    { id: 'sa-306W', code: '306W', series: 'satinati', name: 'rosa', hex: '#D0889E' },
    { id: 'sa-396W', code: '396W', series: 'satinati', name: 'rosa scuro', hex: '#D7507B' },
    { id: 'sa-436W', code: '436W', series: 'satinati', name: 'bordeaux', hex: '#790136' },
    { id: 'sa-466W', code: '466W', series: 'satinati', name: 'rosso', hex: '#CE0E1E' },
    { id: 'sa-376W', code: '376W', series: 'satinati', name: 'rosso fucsia', hex: '#DC0149' },
    { id: 'sa-506W', code: '506W', series: 'satinati', name: 'lilla', hex: '#B27ABD' },
    { id: 'sa-556W', code: '556W', series: 'satinati', name: 'viola', hex: '#832FBE' },
    { id: 'sa-606W', code: '606W', series: 'satinati', name: 'azzurro', hex: '#85BED2' },
    { id: 'sa-616W', code: '616W', series: 'satinati', name: 'bluette', hex: '#0149D1' },
    { id: 'sa-686W', code: '686W', series: 'satinati', name: 'blu navy', hex: '#023E66' },
    { id: 'sa-746W', code: '746W', series: 'satinati', name: 'smeraldo', hex: '#02814C' },
    { id: 'sa-726W', code: '726W', series: 'satinati', name: 'lime', hex: '#B1BF0A' },
    { id: 'sa-706W', code: '706W', series: 'satinati', name: 'verde acqua', hex: '#35847D' },
    { id: 'sa-796W', code: '796W', series: 'satinati', name: 'verde scuro', hex: '#015B40' },
    { id: 'sa-766W', code: '766W', series: 'satinati', name: 'verde militare', hex: '#645D33' },
    { id: 'sa-736W', code: '736W', series: 'satinati', name: 'verde salvia', hex: '#8D7D5B' },
    { id: 'sa-866W', code: '866W', series: 'satinati', name: 'oro antico', hex: '#D7A847' },
    { id: 'sa-806W', code: '806W', series: 'satinati', name: 'oro', hex: '#EAD3AC' },
    { id: 'sa-836W', code: '836W', series: 'satinati', name: 'bronzo', hex: '#BC7F2E' },
    { id: 'sa-876W', code: '876W', series: 'satinati', name: 'marrone', hex: '#853B18' },
    { id: 'sa-856W', code: '856W', series: 'satinati', name: 'tortora', hex: '#5C2315' },
    { id: 'sa-916W', code: '916W', series: 'satinati', name: 'argento', hex: '#C6CBCF' },
    { id: 'sa-976W', code: '976W', series: 'satinati', name: 'ardesia', hex: '#827F9C' },
    { id: 'sa-996W', code: '996W', series: 'satinati', name: 'nero', hex: '#16161C' },
    { id: 'sa-176W', code: '176W', series: 'satinati', name: 'bianco', hex: '#F6F6F6' },
  ],
  metallizzati: [
    { id: 'me-1111', code: '1111', series: 'metallizzati', name: 'argento', hex: '#DBDBDB' },
    { id: 'me-2071', code: '2071', series: 'metallizzati', name: 'oro antico', hex: '#D6C9A9' },
    { id: 'me-2001', code: '2001', series: 'metallizzati', name: 'oro chiaro', hex: '#DDD5C5' },
    { id: 'me-2011', code: '2011', series: 'metallizzati', name: 'oro', hex: '#E3CDA3' },
    { id: 'me-3011', code: '3011', series: 'metallizzati', name: 'oro rosa', hex: '#EED6C2' },
    { id: 'me-3071', code: '3071', series: 'metallizzati', name: 'rosa antico', hex: '#E7C6C0' },
    { id: 'me-3271', code: '3271', series: 'metallizzati', name: 'rosa scuro', hex: '#E696A5' },
    { id: 'me-3821', code: '3821', series: 'metallizzati', name: 'rosa', hex: '#F0CCE3' },
    { id: 'me-5511', code: '5511', series: 'metallizzati', name: 'rosso ciliegia', hex: '#DE527E' },
    { id: 'me-3171', code: '3171', series: 'metallizzati', name: 'fucsia', hex: '#DB58A5' },
    { id: 'me-5061', code: '5061', series: 'metallizzati', name: 'viola', hex: '#A45CA2' },
    { id: 'me-5031', code: '5031', series: 'metallizzati', name: 'lilla', hex: '#DFB3D7' },
    { id: 'me-8371', code: '8371', series: 'metallizzati', name: 'rame', hex: '#E5906F' },
    { id: 'me-2341', code: '2341', series: 'metallizzati', name: 'arancio', hex: '#DB7A61' },
    { id: 'me-2201', code: '2201', series: 'metallizzati', name: 'oro giallo', hex: '#EAC154' },
    { id: 'me-4161', code: '4161', series: 'metallizzati', name: 'vinaccia', hex: '#7E5654' },
    { id: 'me-4081', code: '4081', series: 'metallizzati', name: 'bordeaux scuro', hex: '#7E3946' },
    { id: 'me-4071', code: '4071', series: 'metallizzati', name: 'bordeaux', hex: '#9E4150' },
    { id: 'me-4061', code: '4061', series: 'metallizzati', name: 'rosso', hex: '#CE2932' },
    { id: 'me-6741', code: '6741', series: 'metallizzati', name: 'blu navy', hex: '#0D386D' },
    { id: 'me-5561', code: '5561', series: 'metallizzati', name: 'viola scuro', hex: '#682BEA' },
    { id: 'me-5161', code: '5161', series: 'metallizzati', name: 'viola chiaro', hex: '#9A6FEA' },
    { id: 'me-6121', code: '6121', series: 'metallizzati', name: 'blu elettrico', hex: '#0286D3' },
    { id: 'me-6111', code: '6111', series: 'metallizzati', name: 'azzurro', hex: '#02C8D8' },
    { id: 'me-7021', code: '7021', series: 'metallizzati', name: 'verde', hex: '#AEC777' },
    { id: 'me-7031', code: '7031', series: 'metallizzati', name: 'verde bandiera', hex: '#46B561' },
    { id: 'me-7041', code: '7041', series: 'metallizzati', name: 'verde smeraldo', hex: '#0D6432' },
    { id: 'me-7461', code: '7461', series: 'metallizzati', name: 'verde bottiglia', hex: '#084C38' },
    { id: 'me-7011', code: '7011', series: 'metallizzati', name: 'verde lime', hex: '#7AC104' },
    { id: 'me-7241', code: '7241', series: 'metallizzati', name: 'verde militare', hex: '#5A6113' },
    { id: 'me-8031', code: '8031', series: 'metallizzati', name: 'brunito', hex: '#C8921D' },
    { id: 'me-8181', code: '8181', series: 'metallizzati', name: 'marrone', hex: '#A86311' },
    { id: 'me-8171', code: '8171', series: 'metallizzati', name: 'bronzo', hex: '#913D18' },
    { id: 'me-9081', code: '9081', series: 'metallizzati', name: 'tortora', hex: '#C0946E' },
    { id: 'me-9021', code: '9021', series: 'metallizzati', name: 'acciaio', hex: '#9A9695' },
    { id: 'me-9131', code: '9131', series: 'metallizzati', name: 'chiaro di luna', hex: '#49404D' },
  ],
};

export const ALL_PALETTE_COLORS: PaletteColor[] = [
  ...SEQUIN_PALETTES.opaline,
  ...SEQUIN_PALETTES.satinati,
  ...SEQUIN_PALETTES.metallizzati,
];

export function resolveSequinColorCode(seq: {
  series: SequinSeries;
  colorCode?: string;
  colorHex: string;
  colorName?: string;
}): string | undefined {
  if (seq.colorCode) return seq.colorCode;
  if (seq.series === 'custom') return undefined;
  const upperHex = seq.colorHex.toUpperCase();
  const pool = SEQUIN_PALETTES[seq.series];
  const byHex = pool.find((c) => c.hex.toUpperCase() === upperHex);
  if (byHex) return byHex.code;
  if (seq.colorName) {
    const lowerName = seq.colorName.toLowerCase();
    const byName = pool.find((c) => c.name.toLowerCase() === lowerName);
    if (byName) return byName.code;
  }
  return undefined;
}

export function formatSequinColorLabel(colorName: string, colorCode?: string): string {
  return colorCode ? `${colorCode} ${colorName}` : colorName;
}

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

export function mixHexColors(hexA: string, hexB: string, t: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const k = Math.max(0, Math.min(1, t));
  return rgbToHex(
    a.r + (b.r - a.r) * k,
    a.g + (b.g - a.g) * k,
    a.b + (b.b - a.b) * k
  );
}

const METALLIC_STOPS_CACHE = new Map<
  string,
  { deep: string; rich: string; vivid: string; glint: string; silverPeak: string }
>();

/**
 * Derive silver-polyester metallic lacquer stops (deep jewel shadow, vivid mid, bright silver-glint highlight)
 * preserving chromatic saturation rather than desaturating to grey.
 */
export function getMetallicToneStops(hex: string): {
  deep: string;
  rich: string;
  vivid: string;
  glint: string;
  silverPeak: string;
} {
  const key = hex.toUpperCase();
  const cached = METALLIC_STOPS_CACHE.get(key);
  if (cached) return cached;

  const { r, g, b } = hexToRgb(hex);
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));

  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) h = ((bn - rn) / d + 2) / 6;
    else h = ((rn - gn) / d + 4) / 6;
  }

  const hslToHex = (hue: number, sat: number, lig: number): string => {
    const sC = Math.max(0, Math.min(1, sat));
    const lC = Math.max(0, Math.min(1, lig));
    if (sC === 0) {
      const v = Math.round(lC * 255);
      return rgbToHex(v, v, v);
    }
    const q = lC < 0.5 ? lC * (1 + sC) : lC + sC - lC * sC;
    const p = 2 * lC - q;
    const hue2rgb = (t: number) => {
      let tt = t;
      if (tt < 0) tt += 1;
      if (tt > 1) tt -= 1;
      if (tt < 1 / 6) return p + (q - p) * 6 * tt;
      if (tt < 1 / 2) return q;
      if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
      return p;
    };
    return rgbToHex(
      hue2rgb(hue + 1 / 3) * 255,
      hue2rgb(hue) * 255,
      hue2rgb(hue - 1 / 3) * 255
    );
  };

  // Preserve & boost chromatic intensity for jewel-like lacquer over silver polyester
  const vividSat = s < 0.08 ? s : Math.min(1, s * 1.14 + 0.05);
  const deepSat = s < 0.08 ? s : Math.min(1, s * 1.18 + 0.06);

  const deep = hslToHex(h, deepSat, Math.max(0.08, l * 0.54));
  const rich = hslToHex(h, vividSat, Math.max(0.14, l * 0.84));
  const vivid = hslToHex(h, vividSat, Math.min(0.88, l * 1.04));
  const glint = mixHexColors(vivid, '#FFFFFF', 0.56);
  const silverPeak = mixHexColors(vivid, '#FFFFFF', 0.88);

  const result = { deep, rich, vivid, glint, silverPeak };
  if (METALLIC_STOPS_CACHE.size < 256) {
    METALLIC_STOPS_CACHE.set(key, result);
  }
  return result;
}

/**
 * Returns a silver-base metallic CSS gradient for Metallizzati swatches,
 * leaving Opaline, Satinati, and custom swatches as exact flat palette hexes.
 */
export function getSwatchBackground(hex: string, series: SequinSeries): string {
  if (series === 'metallizzati') {
    const t = getMetallicToneStops(hex);
    return `linear-gradient(135deg, ${t.silverPeak} 0%, ${t.glint} 24%, ${t.vivid} 52%, ${t.rich} 76%, ${t.deep} 100%)`;
  }
  return hex;
}


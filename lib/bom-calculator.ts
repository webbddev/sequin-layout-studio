import { resolveSequinColorCode } from './sequin-palettes';
import {
  BomLineItem,
  BomSummary,
  CostSettings,
  SequinDiameter,
  SequinItem,
} from './sequin-types';

/**
 * Average industry weight in grams per single sequin by diameter.
 */
export const WEIGHT_PER_SEQUIN_G: Record<SequinDiameter, number> = {
  2: 0.0028,
  3: 0.0055,
  4: 0.011,
};

export function getSequinBomKey(
  seq: Pick<SequinItem, 'series' | 'colorCode' | 'colorHex' | 'colorName' | 'diameterMm'>
): string {
  const code = resolveSequinColorCode(seq);
  return `${seq.series}__${code ?? seq.colorHex.toUpperCase()}__${seq.diameterMm}`;
}

export function calculateBom(sequins: SequinItem[], costSettings: CostSettings): BomSummary {
  const byDiameter: BomSummary['byDiameter'] = {
    2: { count: 0, withReserve: 0, grams: 0 },
    3: { count: 0, withReserve: 0, grams: 0 },
    4: { count: 0, withReserve: 0, grams: 0 },
  };

  const grouped = new Map<string, BomLineItem>();
  const reserveFactor = 1 + costSettings.reservePercent / 100;

  for (const seq of sequins) {
    byDiameter[seq.diameterMm].count += 1;

    const key = getSequinBomKey(seq);
    const existing = grouped.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      const colorCode = resolveSequinColorCode(seq);
      grouped.set(key, {
        key,
        series: seq.series,
        colorCode,
        colorHex: seq.colorHex.toUpperCase(),
        colorName: seq.colorName,
        diameterMm: seq.diameterMm,
        count: 1,
        countWithReserve: 1,
        weightGrams: 0,
        weightWithReserveGrams: 0,
      });
    }
  }

  let totalWithReserve = 0;
  let totalWeightGrams = 0;
  let totalWeightWithReserveGrams = 0;

  for (const d of [2, 3, 4] as SequinDiameter[]) {
    const count = byDiameter[d].count;
    const withReserve = count > 0 ? Math.ceil(count * reserveFactor) : 0;
    const grams = withReserve * WEIGHT_PER_SEQUIN_G[d];
    byDiameter[d].withReserve = withReserve;
    byDiameter[d].grams = grams;
  }

  const items = Array.from(grouped.values()).map((item) => {
    const countWithReserve = Math.ceil(item.count * reserveFactor);
    const weightGrams = item.count * WEIGHT_PER_SEQUIN_G[item.diameterMm];
    const weightWithReserveGrams = countWithReserve * WEIGHT_PER_SEQUIN_G[item.diameterMm];
    totalWithReserve += countWithReserve;
    totalWeightGrams += weightGrams;
    totalWeightWithReserveGrams += weightWithReserveGrams;
    return {
      ...item,
      countWithReserve,
      weightGrams,
      weightWithReserveGrams,
    };
  });

  // Sort by largest count descending, then diameter descending
  items.sort((a, b) => b.count - a.count || b.diameterMm - a.diameterMm);

  let materialsCost = 0;
  if (costSettings.pricingMode === 'per-gram') {
    materialsCost = totalWeightWithReserveGrams * costSettings.pricePerUnit;
  } else {
    materialsCost = (totalWithReserve / 100) * costSettings.pricePerUnit;
  }

  const totalEstimatedCost = materialsCost + (costSettings.laborCost || 0);

  return {
    totalCount: sequins.length,
    totalWithReserve,
    byDiameter,
    items,
    totalWeightGrams,
    totalWeightWithReserveGrams,
    materialsCost,
    totalEstimatedCost,
  };
}

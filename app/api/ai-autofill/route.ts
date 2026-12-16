import { GenerateContentResponse, ThinkingLevel, Type } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import { getGeminiClient } from '@/lib/gemini-client';
import {
  AiAnalysisResult,
  AiContourPath,
  AiRegionStitchStyle,
  AiSemanticRegion,
  AiZoneRole,
  SequinDiameter,
} from '@/lib/sequin-types';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BASE64_BYTES = 6 * 1024 * 1024; // ~6MB base64 payload limit

function clampNorm(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1000, Math.round(v)));
}

function normalizeRole(raw: unknown): AiZoneRole {
  switch (raw) {
    case 'contour_detail':
    case 'hero_fill':
    case 'secondary_fill':
    case 'highlight_accent':
    case 'background':
      return raw;
    default:
      return 'hero_fill';
  }
}

function normalizeStitchStyle(raw: unknown): AiRegionStitchStyle {
  switch (raw) {
    case 'fan_rows':
    case 'parallel_rows':
    case 'contour_rings':
    case 'single_chain':
    case 'radial_center':
      return raw;
    default:
      return 'parallel_rows';
  }
}

function normalizeDiameter(raw: unknown): SequinDiameter {
  if (raw === 2 || raw === 3 || raw === 4) return raw;
  const n = Number(raw);
  if (n <= 2.4) return 2;
  if (n >= 3.5) return 4;
  return 3;
}

export async function POST(req: NextRequest) {
  const ai = getGeminiClient();
  if (!ai) {
    return NextResponse.json(
      {
        error:
          'Ключ Gemini API не настроен на сервере. Добавьте GEMINI_API_KEY в панели Settings → Secrets.',
      },
      { status: 503 }
    );
  }

  let body: {
    imageDataUrl?: unknown;
    physicalWidthMm?: unknown;
    physicalHeightMm?: unknown;
    fillScope?: unknown;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Некорректный формат запроса.' },
      { status: 400 }
    );
  }

  if (typeof body.imageDataUrl !== 'string') {
    return NextResponse.json(
      { error: 'Отсутствует изображение для анализа.' },
      { status: 400 }
    );
  }

  const dataUrlMatch = body.imageDataUrl.match(
    /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/
  );
  if (!dataUrlMatch) {
    return NextResponse.json(
      { error: 'Поддерживаются только изображения JPEG, PNG или WebP.' },
      { status: 400 }
    );
  }

  const mimeType = dataUrlMatch[1];
  const base64Data = dataUrlMatch[2];
  if (!ALLOWED_MIME_TYPES.has(mimeType) || base64Data.length > MAX_BASE64_BYTES) {
    return NextResponse.json(
      { error: 'Изображение превышает допустимый размер (6 МБ).' },
      { status: 400 }
    );
  }

  const widthMm =
    typeof body.physicalWidthMm === 'number' && Number.isFinite(body.physicalWidthMm)
      ? Math.max(20, Math.min(800, body.physicalWidthMm))
      : 90;
  const heightMm =
    typeof body.physicalHeightMm === 'number' && Number.isFinite(body.physicalHeightMm)
      ? Math.max(20, Math.min(800, body.physicalHeightMm))
      : 76.5;

  const promptText = `Analyze this reference image for haute-couture directional row sequin embroidery on a ${widthMm.toFixed(0)} × ${heightMm.toFixed(0)} mm canvas.
Think like an embroidery master laying neat curved or parallel rows of sequins so the entire motif is richly covered with zero missing petals or awkward gaps.
Available sequin diameters are strictly 2 mm (fine outlines, centers, tiny details), 3 mm (crisp medium rows), and 4 mm (broad smooth fills and background).

Return a structured layout plan with:
1. "subjectSummary": brief 3-7 word Russian description of the main subject.
2. "regions": 6 to 20 polygonal regions in normalized 0..1000 coordinates ([0,0] top-left, [1000,1000] bottom-right).
   - CRITICAL: Cover EVERY visible part of the main subject completely! Split composite subjects into INDIVIDUAL anatomical parts (e.g., EVERY visible flower petal individually, flower center/stamens separately, EACH visible leaf or bud separately, wings/feathers separately) so NO petal or wing lobe is left out. Adjacent petals should touch or slightly overlap at seams rather than leaving empty gaps between them.
   - Also include a "background" region covering the surrounding backdrop if visible.
   - For each region provide:
     * "role": one of "hero_fill", "secondary_fill", "highlight_accent", "contour_detail", "background".
     * "stitchStyle":
       - "fan_rows": curved fanning rows radiating from base to outer edge (best for flower petals, fan shapes, feathers).
       - "parallel_rows": neat parallel curved rows following the spine (best for leaves, ribbons, background, broad areas).
       - "contour_rings": concentric rings tracing inward from perimeter.
       - "single_chain": thin 1-2 line row (thin stems, twigs, narrow veins).
       - "radial_center": tight concentric/radial center medallion (flower stamens, eyes, jewels).
     * "spineX", "spineY": 2 to 4 normalized points (0..1000) tracing the growth/flow axis of THAT region from its base/root (index 0) to its outer tip!
     * "preferredDiameterMm": 2, 3, or 4 (2 for tiny buds/centers/stems, 3 for petals/leaves, 3 or 4 for large background).
     * "flowAngleDeg": 0..180 matching the dominant row orientation.
     * "pointsX", "pointsY": 7 to 14 accurate perimeter points [0..1000] tightly hugging that element's curved outline.
3. "contourPaths": 0 to 8 ONLY for genuinely thin linear elements (twigs, stems, bright veins, crisp focal outlines) in 2 or 3 mm — do NOT trace giant coarse polygons around petals.`;

  const isTransientHighDemand = (err: unknown): boolean => {
    const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
    return (
      msg.includes('503') ||
      msg.includes('unavailable') ||
      msg.includes('high demand') ||
      msg.includes('overloaded')
    );
  };

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const requestModel = async (
    model: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite'
  ): Promise<GenerateContentResponse> => {
    const baseConfig = {
      systemInstruction:
        'You are an expert haute-couture directional sequin embroidery pattern planner. Always return strictly valid JSON matching the requested schema, splitting petals/leaves/parts into separate regions with accurate 0..1000 outlines and base-to-tip flow spines.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          subjectSummary: {
            type: Type.STRING,
            description: 'Short Russian summary of the main subject in the image.',
          },
          regions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                role: {
                  type: Type.STRING,
                  description:
                    'One of: contour_detail, hero_fill, secondary_fill, highlight_accent, background',
                },
                stitchStyle: {
                  type: Type.STRING,
                  description:
                    'One of: fan_rows, parallel_rows, contour_rings, single_chain, radial_center',
                },
                preferredDiameterMm: {
                  type: Type.INTEGER,
                  description: '2, 3, or 4',
                },
                flowAngleDeg: {
                  type: Type.NUMBER,
                  description: 'Stitch orientation angle 0..180 degrees',
                },
                spineX: {
                  type: Type.ARRAY,
                  items: { type: Type.INTEGER },
                  description: '2 to 4 centerline X coordinates from base to tip in 0..1000',
                },
                spineY: {
                  type: Type.ARRAY,
                  items: { type: Type.INTEGER },
                  description: '2 to 4 centerline Y coordinates from base to tip in 0..1000',
                },
                pointsX: {
                  type: Type.ARRAY,
                  items: { type: Type.INTEGER },
                  description: 'Polygon vertex X coordinates in 0..1000',
                },
                pointsY: {
                  type: Type.ARRAY,
                  items: { type: Type.INTEGER },
                  description: 'Polygon vertex Y coordinates in 0..1000',
                },
              },
              required: [
                'label',
                'role',
                'stitchStyle',
                'preferredDiameterMm',
                'flowAngleDeg',
                'spineX',
                'spineY',
                'pointsX',
                'pointsY',
              ],
            },
          },
          contourPaths: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                diameterMm: {
                  type: Type.INTEGER,
                  description: '2 or 3',
                },
                pointsX: {
                  type: Type.ARRAY,
                  items: { type: Type.INTEGER },
                  description: 'Polyline vertex X coordinates in 0..1000',
                },
                pointsY: {
                  type: Type.ARRAY,
                  items: { type: Type.INTEGER },
                  description: 'Polyline vertex Y coordinates in 0..1000',
                },
              },
              required: ['label', 'diameterMm', 'pointsX', 'pointsY'],
            },
          },
        },
        required: ['subjectSummary', 'regions', 'contourPaths'],
      },
    };

    return ai.models.generateContent({
      model,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          { text: promptText },
        ],
      },
      config:
        model === 'gemini-4-hydrogen'
          ? {
              ...baseConfig,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            }
          : baseConfig,
    });
  };

  try {
    let response: GenerateContentResponse | null = null;
    let modelUsed: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite' = 'gemini-4-hydrogen';
    let usedFallbackModel = false;
    try {
      response = await requestModel('gemini-4-hydrogen');
    } catch (firstErr) {
      if (!isTransientHighDemand(firstErr)) throw firstErr;
      await sleep(750);
      try {
        response = await requestModel('gemini-4-hydrogen');
      } catch (secondErr) {
        if (!isTransientHighDemand(secondErr)) throw secondErr;
        // Fallback to lightweight free-tier multimodal model on separate compute pool
        modelUsed = 'gemini-3.1-flash-lite';
        usedFallbackModel = true;
        response = await requestModel('gemini-3.1-flash-lite');
      }
    }

    const rawText = (response?.text ?? '').trim();
    if (!rawText) {
      return NextResponse.json(
        { error: 'Модель вернула пустой ответ. Попробуйте ещё раз.' },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(rawText) as {
      subjectSummary?: string;
      regions?: Array<{
        label?: string;
        role?: string;
        stitchStyle?: string;
        preferredDiameterMm?: number;
        flowAngleDeg?: number;
        spineX?: number[];
        spineY?: number[];
        pointsX?: number[];
        pointsY?: number[];
      }>;
      contourPaths?: Array<{
        label?: string;
        diameterMm?: number;
        pointsX?: number[];
        pointsY?: number[];
      }>;
    };

    const regions: AiSemanticRegion[] = [];
    for (const r of parsed.regions ?? []) {
      const xs = Array.isArray(r.pointsX) ? r.pointsX : [];
      const ys = Array.isArray(r.pointsY) ? r.pointsY : [];
      const count = Math.min(xs.length, ys.length);
      if (count < 3) continue;
      const polygonNorm: Array<[number, number]> = [];
      for (let i = 0; i < count; i++) {
        polygonNorm.push([clampNorm(xs[i]), clampNorm(ys[i])]);
      }

      const sx = Array.isArray(r.spineX) ? r.spineX : [];
      const sy = Array.isArray(r.spineY) ? r.spineY : [];
      const spineCount = Math.min(sx.length, sy.length);
      const spineNorm: Array<[number, number]> = [];
      for (let i = 0; i < spineCount; i++) {
        spineNorm.push([clampNorm(sx[i]), clampNorm(sy[i])]);
      }

      regions.push({
        label: typeof r.label === 'string' && r.label.trim() ? r.label.trim() : 'Зона',
        role: normalizeRole(r.role),
        stitchStyle: normalizeStitchStyle(r.stitchStyle),
        preferredDiameterMm: normalizeDiameter(r.preferredDiameterMm),
        flowAngleDeg:
          typeof r.flowAngleDeg === 'number' && Number.isFinite(r.flowAngleDeg)
            ? ((r.flowAngleDeg % 180) + 180) % 180
            : 0,
        polygonNorm,
        spineNorm: spineNorm.length >= 2 ? spineNorm : undefined,
      });
    }

    const contourPaths: AiContourPath[] = [];
    for (const c of parsed.contourPaths ?? []) {
      const xs = Array.isArray(c.pointsX) ? c.pointsX : [];
      const ys = Array.isArray(c.pointsY) ? c.pointsY : [];
      const count = Math.min(xs.length, ys.length);
      if (count < 2) continue;
      const pointsNorm: Array<[number, number]> = [];
      for (let i = 0; i < count; i++) {
        pointsNorm.push([clampNorm(xs[i]), clampNorm(ys[i])]);
      }
      contourPaths.push({
        label: typeof c.label === 'string' && c.label.trim() ? c.label.trim() : 'Контур',
        diameterMm: normalizeDiameter(c.diameterMm) === 3 ? 3 : 2,
        pointsNorm,
      });
    }

    const result: AiAnalysisResult = {
      subjectSummary:
        typeof parsed.subjectSummary === 'string' && parsed.subjectSummary.trim()
          ? parsed.subjectSummary.trim()
          : 'Художественный макет',
      regions,
      contourPaths,
      modelUsed,
      usedFallbackModel,
    };

    return NextResponse.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const lower = message.toLowerCase();

    if (
      lower.includes('503') ||
      lower.includes('unavailable') ||
      lower.includes('high demand') ||
      lower.includes('overloaded')
    ) {
      return NextResponse.json(
        {
          error:
            'Серверы Gemini сейчас перегружены (503). Автоматический повтор и резервная модель тоже заняты — подождите 15–30 секунд или временно соберите 3 эскиза без ИИ по контурам фото.',
        },
        { status: 503 }
      );
    }

    if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
      return NextResponse.json(
        {
          error:
            'Превышен лимит запросов бесплатного тарифа Gemini API (429). Подождите 15–30 секунд и повторите.',
        },
        { status: 429 }
      );
    }

    if (lower.includes('403') || lower.includes('api_key') || lower.includes('permission_denied')) {
      return NextResponse.json(
        {
          error:
            'Ошибка доступа Gemini API: проверьте ключ GEMINI_API_KEY в Settings → Secrets.',
        },
        { status: 403 }
      );
    }

    return NextResponse.json(
      { error: `Не удалось проанализировать изображение: ${message}` },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from 'next/server';
import {
  StockPhotoItem,
  StockProvider,
  StockProviderFilter,
  StockSearchResponse,
} from '@/lib/stock-photos';

const ALLOWED_PROVIDERS = new Set<StockProviderFilter>(['all', 'pexels', 'unsplash']);

function sanitizeHttpsUrl(raw: unknown): string {
  if (typeof raw !== 'string' || !raw) return '';
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

interface PexelsPhotoRaw {
  id: number;
  width: number;
  height: number;
  url: string;
  photographer: string;
  photographer_url: string;
  alt?: string;
  src: {
    medium?: string;
    large?: string;
    large2x?: string;
    original?: string;
  };
}

interface UnsplashPhotoRaw {
  id: string;
  width: number;
  height: number;
  alt_description?: string | null;
  description?: string | null;
  urls: {
    small?: string;
    regular?: string;
  };
  links: {
    html?: string;
    download_location?: string;
  };
  user: {
    name?: string;
    links?: {
      html?: string;
    };
  };
}

async function fetchPexels(
  query: string,
  page: number,
  apiKey: string
): Promise<StockPhotoItem[]> {
  const endpoint = query
    ? `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=18&page=${page}`
    : `https://api.pexels.com/v1/curated?per_page=18&page=${page}`;

  const res = await fetch(endpoint, {
    headers: {
      Authorization: apiKey,
    },
    signal: AbortSignal.timeout(10000),
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(`Pexels API error (${res.status})`);
  }

  const data = (await res.json()) as { photos?: PexelsPhotoRaw[] };
  const photos = Array.isArray(data.photos) ? data.photos : [];

  return photos
    .map((p): StockPhotoItem | null => {
      const thumbUrl = sanitizeHttpsUrl(p.src?.medium || p.src?.large);
      const imageUrl = sanitizeHttpsUrl(p.src?.large2x || p.src?.large || p.src?.original);
      if (!thumbUrl || !imageUrl) return null;
      return {
        id: `pexels-${p.id}`,
        provider: 'pexels',
        title: (p.alt || `Pexels #${p.id}`).slice(0, 120),
        authorName: (p.photographer || 'Pexels').slice(0, 80),
        authorUrl: sanitizeHttpsUrl(p.photographer_url) || 'https://www.pexels.com',
        photoUrl: sanitizeHttpsUrl(p.url) || 'https://www.pexels.com',
        thumbUrl,
        imageUrl,
        width: Number(p.width) || 1200,
        height: Number(p.height) || 900,
      };
    })
    .filter((item): item is StockPhotoItem => item !== null);
}

async function fetchUnsplash(
  query: string,
  page: number,
  accessKey: string
): Promise<StockPhotoItem[]> {
  const endpoint = query
    ? `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&per_page=18&page=${page}`
    : `https://api.unsplash.com/photos?per_page=18&page=${page}&order_by=popular`;

  const res = await fetch(endpoint, {
    headers: {
      Authorization: `Client-ID ${accessKey}`,
      'Accept-Version': 'v1',
    },
    signal: AbortSignal.timeout(10000),
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(`Unsplash API error (${res.status})`);
  }

  const rawData = await res.json();
  const photos: UnsplashPhotoRaw[] = query
    ? Array.isArray(rawData?.results)
      ? rawData.results
      : []
    : Array.isArray(rawData)
    ? rawData
    : [];

  return photos
    .map((p): StockPhotoItem | null => {
      const thumbUrl = sanitizeHttpsUrl(p.urls?.small || p.urls?.regular);
      const imageUrl = sanitizeHttpsUrl(p.urls?.regular || p.urls?.small);
      if (!thumbUrl || !imageUrl) return null;
      return {
        id: `unsplash-${p.id}`,
        provider: 'unsplash',
        title: (p.alt_description || p.description || `Unsplash #${p.id}`).slice(0, 120),
        authorName: (p.user?.name || 'Unsplash').slice(0, 80),
        authorUrl: sanitizeHttpsUrl(p.user?.links?.html) || 'https://unsplash.com',
        photoUrl: sanitizeHttpsUrl(p.links?.html) || 'https://unsplash.com',
        thumbUrl,
        imageUrl,
        width: Number(p.width) || 1080,
        height: Number(p.height) || 810,
        downloadLocation: sanitizeHttpsUrl(p.links?.download_location) || undefined,
      };
    })
    .filter((item): item is StockPhotoItem => item !== null);
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);

  const rawProvider = (searchParams.get('provider') || 'all') as StockProviderFilter;
  if (!ALLOWED_PROVIDERS.has(rawProvider)) {
    return NextResponse.json({ error: 'Invalid provider' }, { status: 400 });
  }

  const rawQuery = (searchParams.get('q') || '').trim();
  if (rawQuery.length > 120) {
    return NextResponse.json({ error: 'Query is too long' }, { status: 400 });
  }

  const parsedPage = Number.parseInt(searchParams.get('page') || '1', 10);
  const page = Number.isFinite(parsedPage) ? Math.max(1, Math.min(50, parsedPage)) : 1;

  const pexelsKey = (process.env.PEXELS_API_KEY || '').trim();
  const unsplashKey = (process.env.UNSPLASH_ACCESS_KEY || '').trim();

  const configured = {
    pexels: pexelsKey.length > 0,
    unsplash: unsplashKey.length > 0,
  };

  const wantsPexels = rawProvider === 'all' || rawProvider === 'pexels';
  const wantsUnsplash = rawProvider === 'all' || rawProvider === 'unsplash';

  const items: StockPhotoItem[] = [];
  const errors: Partial<Record<StockProvider, string>> = {};

  const tasks: Array<{ provider: StockProvider; promise: Promise<StockPhotoItem[]> }> = [];
  if (wantsPexels && configured.pexels) {
    tasks.push({
      provider: 'pexels',
      promise: fetchPexels(rawQuery, page, pexelsKey),
    });
  }
  if (wantsUnsplash && configured.unsplash) {
    tasks.push({
      provider: 'unsplash',
      promise: fetchUnsplash(rawQuery, page, unsplashKey),
    });
  }

  const results = await Promise.allSettled(tasks.map((t) => t.promise));
  const buckets: StockPhotoItem[][] = [];

  results.forEach((result, idx) => {
    const provider = tasks[idx].provider;
    if (result.status === 'fulfilled') {
      buckets.push(result.value);
    } else {
      errors[provider] =
        provider === 'pexels'
          ? 'Не удалось получить фото с Pexels'
          : 'Не удалось получить фото с Unsplash';
    }
  });

  // Interleave results when browsing both providers
  const maxLen = buckets.reduce((m, b) => Math.max(m, b.length), 0);
  for (let i = 0; i < maxLen; i++) {
    for (const bucket of buckets) {
      if (bucket[i]) items.push(bucket[i]);
    }
  }

  const payload: StockSearchResponse = {
    items,
    configured,
    errors: Object.keys(errors).length > 0 ? errors : undefined,
  };

  return NextResponse.json(payload);
}

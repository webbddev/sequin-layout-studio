import { NextRequest, NextResponse } from 'next/server';

const ALLOWED_IMAGE_HOSTS = new Set([
  'images.pexels.com',
  'images.unsplash.com',
  'plus.unsplash.com',
]);

const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB

function parseAllowedImageUrl(raw: string | null): URL | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    if (parsed.username || parsed.password) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseUnsplashDownloadUrl(raw: string | null): URL | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname.toLowerCase() !== 'api.unsplash.com') return null;
    if (!parsed.pathname.startsWith('/photos/')) return null;
    if (parsed.username || parsed.password) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const imageUrl = parseAllowedImageUrl(searchParams.get('url'));

  if (!imageUrl) {
    return NextResponse.json(
      { error: 'Недопустимый источник изображения' },
      { status: 400 }
    );
  }

  // Trigger Unsplash download attribution endpoint when selecting an Unsplash photo
  const downloadLocation = parseUnsplashDownloadUrl(
    searchParams.get('downloadLocation')
  );
  const unsplashKey = (process.env.UNSPLASH_ACCESS_KEY || '').trim();
  if (downloadLocation && unsplashKey) {
    fetch(downloadLocation.toString(), {
      headers: {
        Authorization: `Client-ID ${unsplashKey}`,
        'Accept-Version': 'v1',
      },
      signal: AbortSignal.timeout(4000),
    }).catch(() => {
      // Best-effort attribution ping
    });
  }

  try {
    let currentUrl = imageUrl;
    let upstream: Response | null = null;

    for (let hop = 0; hop < 3; hop++) {
      const res = await fetch(currentUrl.toString(), {
        signal: AbortSignal.timeout(15000),
        redirect: 'manual',
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        const nextUrl = loc
          ? parseAllowedImageUrl(new URL(loc, currentUrl).toString())
          : null;
        if (!nextUrl) {
          return NextResponse.json(
            { error: 'Недопустимое перенаправление изображения' },
            { status: 400 }
          );
        }
        currentUrl = nextUrl;
        continue;
      }

      upstream = res;
      break;
    }

    if (!upstream || !upstream.ok) {
      return NextResponse.json(
        { error: 'Не удалось загрузить выбранное фото' },
        { status: 502 }
      );
    }

    const contentType = upstream.headers.get('content-type') || '';
    if (!contentType.toLowerCase().startsWith('image/')) {
      return NextResponse.json(
        { error: 'Ответ не является изображением' },
        { status: 400 }
      );
    }

    const contentLength = Number(upstream.headers.get('content-length') || '0');
    if (contentLength > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: 'Изображение слишком большое' },
        { status: 413 }
      );
    }

    const buffer = await upstream.arrayBuffer();
    if (buffer.byteLength > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: 'Изображение слишком большое' },
        { status: 413 }
      );
    }

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Таймаут или ошибка загрузки изображения' },
      { status: 502 }
    );
  }
}

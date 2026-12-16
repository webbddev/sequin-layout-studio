export type StockProvider = 'pexels' | 'unsplash';
export type StockProviderFilter = 'all' | StockProvider;

export interface StockPhotoItem {
  id: string;
  provider: StockProvider;
  title: string;
  authorName: string;
  authorUrl: string;
  photoUrl: string;
  thumbUrl: string;
  imageUrl: string;
  width: number;
  height: number;
  downloadLocation?: string;
}

export interface StockSearchResponse {
  items: StockPhotoItem[];
  configured: {
    pexels: boolean;
    unsplash: boolean;
  };
  errors?: Partial<Record<StockProvider, string>>;
}

export function isSafeHttpUrl(raw: string | undefined | null): raw is string {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

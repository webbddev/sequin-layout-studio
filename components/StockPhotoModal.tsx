'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import {
  Search,
  X,
  Loader2,
  ExternalLink,
  AlertCircle,
  Check,
  ImagePlus,
} from 'lucide-react';
import {
  isSafeHttpUrl,
  StockPhotoItem,
  StockProviderFilter,
  StockSearchResponse,
} from '@/lib/stock-photos';

interface StockPhotoModalProps {
  open: boolean;
  onClose: () => void;
  onSelectDataUrl: (dataUrl: string) => void;
}

const QUICK_TOPICS = [
  { label: 'Цветы', query: 'flowers botanical' },
  { label: 'Бабочка', query: 'butterfly macro' },
  { label: 'Птица', query: 'bird colorful' },
  { label: 'Орнамент', query: 'ornament pattern' },
  { label: 'Портрет', query: 'portrait fashion' },
  { label: 'Кошка', query: 'cat portrait' },
];

export default function StockPhotoModal({
  open,
  onClose,
  onSelectDataUrl,
}: StockPhotoModalProps) {
  const [provider, setProvider] = useState<StockProviderFilter>('all');
  const [queryInput, setQueryInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<StockPhotoItem[]>([]);
  const [configured, setConfigured] = useState({ pexels: true, unsplash: true });
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchPhotos = useCallback(
    async (
      targetProvider: StockProviderFilter,
      targetQuery: string,
      targetPage: number,
      append: boolean
    ) => {
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setErrorMsg(null);

      try {
        const params = new URLSearchParams({
          provider: targetProvider,
          q: targetQuery,
          page: String(targetPage),
        });
        const res = await fetch(`/api/stock-photos/search?${params.toString()}`);
        const data = (await res.json()) as StockSearchResponse & { error?: string };

        if (!res.ok) {
          throw new Error(data.error || 'Не удалось выполнить поиск');
        }

        setConfigured(data.configured);
        setItems((prev) => {
          if (!append) return data.items;
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...data.items.filter((x) => !seen.has(x.id))];
        });

        if (data.errors) {
          const msgs = Object.values(data.errors).filter(Boolean);
          if (msgs.length > 0 && data.items.length === 0) {
            setErrorMsg(msgs.join(' · '));
          }
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Ошибка загрузки каталога фото'
        );
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        void fetchPhotos(provider, activeQuery, 1, false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeQuery, fetchPhotos, open, provider]);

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

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setActiveQuery(queryInput.trim());
  };

  const handlePickPhoto = async (photo: StockPhotoItem) => {
    if (selectingId) return;
    setSelectingId(photo.id);
    setErrorMsg(null);

    try {
      const params = new URLSearchParams({ url: photo.imageUrl });
      if (photo.downloadLocation) {
        params.set('downloadLocation', photo.downloadLocation);
      }
      const res = await fetch(`/api/stock-photos/image?${params.toString()}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Не удалось загрузить изображение');
      }

      const blob = await res.blob();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') resolve(reader.result);
          else reject(new Error('Ошибка чтения изображения'));
        };
        reader.onerror = () => reject(new Error('Ошибка чтения изображения'));
        reader.readAsDataURL(blob);
      });

      onSelectDataUrl(dataUrl);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Не удалось загрузить выбранное фото'
      );
    } finally {
      setSelectingId(null);
    }
  };

  const missingKeyNotice =
    (provider === 'pexels' && !configured.pexels) ||
    (provider === 'unsplash' && !configured.unsplash) ||
    (provider === 'all' && (!configured.pexels || !configured.unsplash));

  const missingNames = [
    !configured.pexels && (provider === 'all' || provider === 'pexels')
      ? 'PEXELS_API_KEY'
      : null,
    !configured.unsplash && (provider === 'all' || provider === 'unsplash')
      ? 'UNSPLASH_ACCESS_KEY'
      : null,
  ].filter(Boolean) as string[];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88dvh] rounded-2xl bg-[#181B22] border border-white/15 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <ImagePlus className="w-5 h-5 text-[#E2B86B] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-white truncate">
                Фотосток Pexels и Unsplash
              </h2>
              <p className="text-xs text-[#9AA3B2] truncate">
                Выберите референс-фото и загрузите прямо на холст
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть фотосток"
            className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[#9AA3B2] hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Provider Filter */}
        <div className="px-5 py-3.5 border-b border-white/10 space-y-3 shrink-0 bg-[#15181F]">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#222630] shrink-0">
              {(
                [
                  { id: 'all', label: 'Все' },
                  { id: 'pexels', label: 'Pexels' },
                  { id: 'unsplash', label: 'Unsplash' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setProvider(tab.id);
                    setPage(1);
                  }}
                  className={`min-h-[34px] px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    provider === tab.id
                      ? 'bg-[#E2B86B] text-[#111318] font-semibold'
                      : 'text-[#CBD2DE] hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmitSearch} className="flex-1 flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#8E97A8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={queryInput}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder="Поиск фото (например: butterfly, rose, portrait...)"
                  className="w-full min-h-[42px] rounded-lg bg-[#222630] border border-white/10 pl-9 pr-3 text-sm text-white placeholder:text-[#7E8796] focus:outline-none focus:border-[#E2B86B]"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="min-h-[42px] px-4 rounded-lg bg-[#E2B86B] hover:bg-[#EBCA88] disabled:opacity-50 text-xs font-semibold text-[#111318] transition-colors whitespace-nowrap shrink-0"
              >
                Найти
              </button>
            </form>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[#8E97A8] mr-1">Идеи:</span>
            {QUICK_TOPICS.map((topic) => (
              <button
                key={topic.query}
                type="button"
                onClick={() => {
                  setQueryInput(topic.query);
                  setPage(1);
                  setActiveQuery(topic.query);
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  activeQuery === topic.query
                    ? 'bg-[#E2B86B]/20 text-[#E2B86B] border border-[#E2B86B]/50'
                    : 'bg-[#222630] text-[#CBD2DE] hover:bg-[#2A2F3C] hover:text-white'
                }`}
              >
                {topic.label}
              </button>
            ))}
          </div>

          {missingKeyNotice && missingNames.length > 0 && (
            <div className="flex items-start gap-2.5 rounded-lg bg-amber-500/10 border border-amber-400/30 px-3 py-2 text-xs text-amber-200">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <span>
                  Чтобы поиск работал для всех источников, добавьте переменные окружения{' '}
                </span>
                <span className="font-mono font-semibold text-amber-100">
                  {missingNames.join(', ')}
                </span>
                <span> в разделе Settings → Secrets.</span>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-center gap-2 rounded-lg bg-rose-500/10 border border-rose-400/35 px-3 py-2 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Photo Results Grid */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="h-64 flex flex-col items-center justify-center gap-2 text-[#9AA3B2]">
              <Loader2 className="w-7 h-7 animate-spin text-[#E2B86B]" />
              <span className="text-xs">Загружаем подборку фотографий…</span>
            </div>
          ) : items.length === 0 ? (
            <div className="h-56 flex flex-col items-center justify-center gap-2 text-center text-[#9AA3B2]">
              <p className="text-sm font-medium text-[#CBD2DE]">
                Ничего не найдено
              </p>
              <p className="text-xs max-w-md">
                {missingNames.length > 0
                  ? 'Проверьте, что ключи API добавлены в Settings → Secrets, или попробуйте другой поисковый запрос.'
                  : 'Попробуйте изменить запрос (лучше на английском, например: flower, tiger, gold texture).'}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {items.map((photo) => {
                  const isBusy = selectingId === photo.id;
                  return (
                    <div
                      key={photo.id}
                      onClick={() => handlePickPhoto(photo)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          void handlePickPhoto(photo);
                        }
                      }}
                      className="group relative rounded-xl overflow-hidden bg-[#222630] border border-white/10 hover:border-[#E2B86B]/70 cursor-pointer transition-all focus:outline-none focus:ring-2 focus:ring-[#E2B86B]"
                    >
                      <div className="relative aspect-[4/3] w-full bg-[#111318]">
                        <Image
                          src={photo.thumbUrl}
                          alt={photo.title}
                          fill
                          sizes="(max-width: 640px) 50vw, 280px"
                          referrerPolicy="no-referrer"
                          className="object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent opacity-80 group-hover:opacity-95 transition-opacity" />

                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/65 backdrop-blur-xs text-[10px] font-medium text-white/90 uppercase tracking-wider">
                          {photo.provider}
                        </span>

                        {isBusy && (
                          <div className="absolute inset-0 bg-black/65 flex flex-col items-center justify-center gap-1.5 text-xs text-[#E2B86B]">
                            <Loader2 className="w-6 h-6 animate-spin" />
                            <span>Загрузка…</span>
                          </div>
                        )}

                        <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            {isSafeHttpUrl(photo.authorUrl) ? (
                              <a
                                href={photo.authorUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 text-[11px] text-white/85 hover:text-[#E2B86B] truncate max-w-full"
                              >
                                <span className="truncate">{photo.authorName}</span>
                                <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                              </a>
                            ) : (
                              <span className="text-[11px] text-white/85 truncate block">
                                {photo.authorName}
                              </span>
                            )}
                          </div>

                          <span className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#E2B86B] text-[#111318] text-[11px] font-semibold opacity-95 group-hover:opacity-100">
                            <Check className="w-3 h-3" />
                            <span>Выбрать</span>
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 flex justify-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => {
                    const nextPage = page + 1;
                    setPage(nextPage);
                    void fetchPhotos(provider, activeQuery, nextPage, true);
                  }}
                  className="min-h-[40px] px-5 rounded-lg bg-[#222630] hover:bg-[#2C3240] border border-white/10 text-xs font-medium text-[#CBD2DE] hover:text-white flex items-center gap-2 transition-colors disabled:opacity-50"
                >
                  {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Загрузить ещё</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

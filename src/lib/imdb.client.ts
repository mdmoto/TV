import { DoubanItem } from './types';

export interface ImdbRatingInfo {
  imdbRating: string;
  imdbID?: string;
}

export type ImdbRatings = Record<string, ImdbRatingInfo>;

const CLIENT_BATCH_SIZE = 6;
const CLIENT_CONCURRENCY = 2;

function getItemKey(item: Pick<DoubanItem, 'title' | 'year'>): string {
  return `${item.title.trim()}_${item.year || ''}`.toLowerCase();
}

function getExtraHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const headers: Record<string, string> = {};
  const token = localStorage.getItem('tmdbAccessToken')?.trim();
  const key = localStorage.getItem('tmdbApiKey')?.trim();
  if (token) headers['x-tmdb-token'] = token;
  if (key) headers['x-tmdb-key'] = key;
  return headers;
}

export function applyImdbRatings(
  items: DoubanItem[],
  ratings: ImdbRatings
): DoubanItem[] {
  return items.map((item) => {
    const info = ratings[getItemKey(item)] || ratings[item.title];
    if (!info || info.imdbRating === '暂无评分' || info.imdbRating === 'N/A') {
      return item;
    }
    return {
      ...item,
      imdb_rate: info.imdbRating,
      imdb_id: info.imdbID || item.imdb_id,
    };
  });
}

/**
 * 分小批并发请求（每批 6 条、并发度 2），兼顾 Cloudflare 子请求限制与极速刷新。
 */
export async function fetchImdbRatingsClient(
  items: DoubanItem[],
  onBatch?: (ratings: ImdbRatings) => void,
  signal?: AbortSignal
): Promise<ImdbRatings> {
  if (typeof window === 'undefined' || !items?.length) return {};

  const uniqueItems = Array.from(
    new Map(items.map((item) => [getItemKey(item), item])).values()
  ).filter((item) => !item.imdb_rate || item.imdb_rate === '暂无评分');

  if (uniqueItems.length === 0) return {};

  const batches: DoubanItem[][] = [];
  for (let i = 0; i < uniqueItems.length; i += CLIENT_BATCH_SIZE) {
    batches.push(uniqueItems.slice(i, i + CLIENT_BATCH_SIZE));
  }

  const allRatings: ImdbRatings = {};
  let cursor = 0;

  const worker = async () => {
    while (cursor < batches.length) {
      if (signal?.aborted) break;
      const idx = cursor;
      cursor += 1;
      const batch = batches[idx];

      try {
        const response = await fetch('/api/imdb', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getExtraHeaders(),
          },
          body: JSON.stringify({
            items: batch.map((item) => ({
              title: item.title,
              original_title: item.original_title,
              year: item.year,
              imdb_id: item.imdb_id,
              tmdb_id: item.tmdb_id,
              media_type: item.media_type,
            })),
          }),
          cache: 'no-store',
          signal,
        });
        if (!response.ok) continue;

        const data = await response.json();
        const batchRatings: ImdbRatings = data.ratings || {};
        Object.assign(allRatings, batchRatings);
        if (!signal?.aborted) {
          onBatch?.(batchRatings);
        }
      } catch {
        if (signal?.aborted) break;
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(CLIENT_CONCURRENCY, batches.length) }, () =>
      worker()
    )
  );

  return allRatings;
}

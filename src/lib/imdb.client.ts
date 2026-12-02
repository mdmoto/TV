import { DoubanItem } from './types';

export interface ImdbRatingInfo {
  imdbRating: string;
  imdbID?: string;
}

export type ImdbRatings = Record<string, ImdbRatingInfo>;

const CLIENT_BATCH_SIZE = 8;

function getItemKey(item: Pick<DoubanItem, 'title' | 'year'>): string {
  return `${item.title.trim()}_${item.year || ''}`.toLowerCase();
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
 * 分小批请求，避免 Edge/Serverless 单个请求超时；每批完成立即通知页面更新。
 */
export async function fetchImdbRatingsClient(
  items: DoubanItem[],
  onBatch?: (ratings: ImdbRatings) => void,
  signal?: AbortSignal
): Promise<ImdbRatings> {
  if (typeof window === 'undefined' || !items?.length) return {};

  const uniqueItems = Array.from(
    new Map(items.map((item) => [getItemKey(item), item])).values()
  );
  const allRatings: ImdbRatings = {};

  for (let index = 0; index < uniqueItems.length; index += CLIENT_BATCH_SIZE) {
    if (signal?.aborted) break;
    const batch = uniqueItems.slice(index, index + CLIENT_BATCH_SIZE);

    try {
      const response = await fetch('/api/imdb', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: batch }),
        cache: 'no-store',
        signal,
      });
      if (!response.ok) continue;

      const data = await response.json();
      const batchRatings: ImdbRatings = data.ratings || {};
      Object.assign(allRatings, batchRatings);
      onBatch?.(batchRatings);
    } catch {
      if (signal?.aborted) break;
    }
  }

  return allRatings;
}

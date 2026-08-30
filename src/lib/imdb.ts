/* eslint-disable @typescript-eslint/no-explicit-any */

interface ImdbInfo {
  imdbRating: string;
  imdbID?: string;
  timestamp: number;
}

// 内存缓存（TTL 24小时）
const ratingCache = new Map<string, ImdbInfo>();
const CACHE_TTL = 24 * 60 * 60 * 1000;

// OMDb 免费公开 API 密钥池（轮询保障稳定性）
const OMDB_KEYS = ['trilogy', 'b78864ec', '2b694b79', '9405d4b8'];
let currentKeyIndex = 0;

function getOmdbKey(): string {
  const key = OMDB_KEYS[currentKeyIndex % OMDB_KEYS.length];
  currentKeyIndex++;
  return key;
}

/**
 * 清理影视标题（去除季数、后缀等便于英文或拼音检索）
 */
function cleanTitleForSearch(title: string): string {
  return title
    .replace(/第[一二三四五六七八九十\d]+[季部篇]/g, '')
    .replace(/[（(].*?[）)]/g, '')
    .replace(/[：:].*$/g, '')
    .trim();
}

/**
 * 单个获取影视的 IMDb 评分（服务端执行）
 */
export async function getImdbRating(
  title: string,
  year?: string
): Promise<{ imdbRating: string; imdbID?: string }> {
  if (!title) return { imdbRating: '暂无评分' };

  const cacheKey = `${title}_${year || ''}`.toLowerCase();
  const cached = ratingCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return { imdbRating: cached.imdbRating, imdbID: cached.imdbID };
  }

  const cleanedTitle = cleanTitleForSearch(title);

  try {
    // 策略 1: 直接通过 OMDb 按标题查询（极速 1.5s 超时）
    const apiKey = getOmdbKey();
    const omdbUrl = `http://www.omdbapi.com/?t=${encodeURIComponent(
      cleanedTitle
    )}${year ? `&y=${year}` : ''}&apikey=${apiKey}`;

    const controller1 = new AbortController();
    const t1 = setTimeout(() => controller1.abort(), 1800);

    const res = await fetch(omdbUrl, { signal: controller1.signal });
    clearTimeout(t1);

    if (res.ok) {
      const data = await res.json();
      if (
        data.Response === 'True' &&
        data.imdbRating &&
        data.imdbRating !== 'N/A'
      ) {
        const result = { imdbRating: data.imdbRating, imdbID: data.imdbID };
        ratingCache.set(cacheKey, { ...result, timestamp: Date.now() });
        return result;
      }
    }
  } catch {
    // 继续策略 2
  }

  try {
    // 策略 2: 通过 IMDb 官方 Suggestion 接口匹配 tt... ID
    const suggestUrl = `https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(
      cleanedTitle.toLowerCase()
    )}.json`;

    const controller2 = new AbortController();
    const t2 = setTimeout(() => controller2.abort(), 1800);

    const sRes = await fetch(suggestUrl, { signal: controller2.signal });
    clearTimeout(t2);

    if (sRes.ok) {
      const sData = await sRes.json();
      const first = (sData.d || []).find(
        (item: any) => item.id && item.id.startsWith('tt')
      );

      if (first && first.id) {
        const apiKey = getOmdbKey();
        const oUrl = `http://www.omdbapi.com/?i=${first.id}&apikey=${apiKey}`;
        const controller3 = new AbortController();
        const t3 = setTimeout(() => controller3.abort(), 1800);

        const oRes = await fetch(oUrl, { signal: controller3.signal });
        clearTimeout(t3);

        if (oRes.ok) {
          const oData = await oRes.json();
          if (
            oData.Response === 'True' &&
            oData.imdbRating &&
            oData.imdbRating !== 'N/A'
          ) {
            const result = {
              imdbRating: oData.imdbRating,
              imdbID: first.id,
            };
            ratingCache.set(cacheKey, { ...result, timestamp: Date.now() });
            return result;
          }
        }
      }
    }
  } catch {
    // 兜底返回
  }

  const fallback = { imdbRating: '暂无评分' };
  ratingCache.set(cacheKey, { ...fallback, timestamp: Date.now() });
  return fallback;
}

/**
 * 客户端异步批量获取 IMDb 评分（非阻塞）
 */
export async function fetchImdbRatingsClient(
  items: Array<{ title: string; year?: string }>
): Promise<Record<string, { imdbRating: string; imdbID?: string }>> {
  if (typeof window === 'undefined' || !items || items.length === 0) return {};

  try {
    const res = await fetch('/api/imdb', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ items }),
    });

    if (!res.ok) return {};
    const data = await res.json();
    return data.ratings || {};
  } catch {
    return {};
  }
}

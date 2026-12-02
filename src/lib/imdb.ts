/* eslint-disable @typescript-eslint/no-explicit-any */

export interface ImdbRatingResult {
  imdbRating: string;
  imdbID?: string;
}

interface CachedImdbInfo extends ImdbRatingResult {
  timestamp: number;
}

interface ImdbSuggestion {
  id?: string;
  l?: string;
  q?: string;
  y?: number;
}

const ratingCache = new Map<string, CachedImdbInfo>();
const POSITIVE_CACHE_TTL = 24 * 60 * 60 * 1000;
// 网络抖动也会落入“暂无评分”，不能像真实评分一样缓存一整天。
const NEGATIVE_CACHE_TTL = 5 * 60 * 1000;
const REQUEST_TIMEOUT = 4500;

// trilogy 是 OMDb 官方示例 Key。生产环境建议通过环境变量提供自己的 Key。
const DEFAULT_OMDB_KEYS = ['trilogy'];
let currentKeyIndex = 0;

function getOmdbKeys(): string[] {
  const configuredKeys = [
    process.env.OMDB_API_KEY || '',
    ...(process.env.OMDB_API_KEYS || '').split(','),
  ]
    .map((key) => key.trim())
    .filter(Boolean);

  return Array.from(new Set([...configuredKeys, ...DEFAULT_OMDB_KEYS]));
}

function getOmdbKey(): string {
  const keys = getOmdbKeys();
  const key = keys[currentKeyIndex % keys.length];
  currentKeyIndex += 1;
  return key;
}

function getCacheKey(title: string, year?: string): string {
  return `${title.trim()}_${year || ''}`.toLowerCase();
}

function cleanTitleForSearch(title: string): string {
  return title
    .replace(/第[一二三四五六七八九十\d]+[季部篇]/g, '')
    .replace(/[（(].*?[）)]/g, '')
    .replace(/[：:].*$/g, '')
    .trim();
}

function isValidRating(value: unknown): value is string {
  if (typeof value !== 'string' || value === 'N/A') return false;
  const rating = Number.parseFloat(value);
  return Number.isFinite(rating) && rating > 0 && rating <= 10;
}

async function fetchJson(url: string): Promise<any | null> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchFromOmdb(
  params: { title: string; year?: string } | { imdbID: string }
): Promise<ImdbRatingResult | null> {
  const apiKey = getOmdbKey();
  const query =
    'imdbID' in params
      ? `i=${encodeURIComponent(params.imdbID)}`
      : `t=${encodeURIComponent(params.title)}${
          params.year ? `&y=${encodeURIComponent(params.year)}` : ''
        }`;
  const data = await fetchJson(
    `https://www.omdbapi.com/?${query}&apikey=${encodeURIComponent(apiKey)}`
  );

  if (data?.Response === 'True' && isValidRating(data.imdbRating)) {
    return { imdbRating: data.imdbRating, imdbID: data.imdbID };
  }
  return null;
}

function pickSuggestion(
  suggestions: ImdbSuggestion[],
  year?: string
): ImdbSuggestion | undefined {
  const candidates = suggestions.filter(
    (item) => item.id?.startsWith('tt') && item.l
  );
  const targetYear = Number.parseInt(year || '', 10);

  if (Number.isFinite(targetYear)) {
    const yearMatch = candidates.find(
      (item) => item.y && Math.abs(item.y - targetYear) <= 1
    );
    if (yearMatch) return yearMatch;
  }

  return candidates[0];
}

async function findImdbSuggestion(
  title: string,
  year?: string
): Promise<ImdbSuggestion | undefined> {
  const data = await fetchJson(
    `https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(
      title.toLowerCase()
    )}.json`
  );
  return pickSuggestion(data?.d || [], year);
}

async function fetchFromCinemeta(
  imdbID: string,
  suggestionType?: string
): Promise<ImdbRatingResult | null> {
  const isSeries = /tv|series/i.test(suggestionType || '');
  const mediaTypes = isSeries ? ['series', 'movie'] : ['movie', 'series'];

  for (const mediaType of mediaTypes) {
    const data = await fetchJson(
      `https://v3-cinemeta.strem.io/meta/${mediaType}/${encodeURIComponent(
        imdbID
      )}.json`
    );
    if (isValidRating(data?.meta?.imdbRating)) {
      return { imdbRating: data.meta.imdbRating, imdbID };
    }
  }
  return null;
}

/**
 * 服务端获取单个影视的 IMDb 评分。
 * 中文标题优先使用 IMDb Suggestion 找 ID，英文标题优先用 OMDb 精确匹配。
 */
export async function getImdbRating(
  title: string,
  year?: string,
  imdbID?: string
): Promise<ImdbRatingResult> {
  const normalizedTitle = title?.trim() || imdbID?.trim();
  if (!normalizedTitle) return { imdbRating: '暂无评分' };

  const cacheKey = imdbID
    ? `id_${imdbID.toLowerCase()}`
    : getCacheKey(normalizedTitle, year);
  const cached = ratingCache.get(cacheKey);
  const cacheTtl =
    cached?.imdbRating === '暂无评分' ? NEGATIVE_CACHE_TTL : POSITIVE_CACHE_TTL;
  if (cached && Date.now() - cached.timestamp < cacheTtl) {
    return { imdbRating: cached.imdbRating, imdbID: cached.imdbID };
  }

  if (imdbID && /^tt\d+$/i.test(imdbID.trim())) {
    const id = imdbID.trim();
    const directResult =
      (await fetchFromOmdb({ imdbID: id })) || (await fetchFromCinemeta(id));
    if (directResult) {
      ratingCache.set(cacheKey, { ...directResult, timestamp: Date.now() });
      return directResult;
    }
  }

  const cleanedTitle = cleanTitleForSearch(normalizedTitle) || normalizedTitle;
  const containsChinese = /[\u3400-\u9fff]/.test(cleanedTitle);
  let result: ImdbRatingResult | null = null;

  if (!containsChinese) {
    result = await fetchFromOmdb({ title: cleanedTitle, year });
  }

  if (!result) {
    const suggestion = await findImdbSuggestion(cleanedTitle, year);
    if (suggestion?.id) {
      result =
        (await fetchFromOmdb({ imdbID: suggestion.id })) ||
        (await fetchFromCinemeta(suggestion.id, suggestion.q));
    }
  }

  // 部分中文标题无法通过 Suggestion 命中，再尝试一次标题查询。
  if (!result && containsChinese) {
    result = await fetchFromOmdb({ title: cleanedTitle, year });
  }

  const finalResult = result || { imdbRating: '暂无评分' };
  ratingCache.set(cacheKey, { ...finalResult, timestamp: Date.now() });
  return finalResult;
}

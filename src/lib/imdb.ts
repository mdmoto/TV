/* eslint-disable @typescript-eslint/no-explicit-any */

import { getTmdbImdbId, hasTmdbCredentials, TmdbCredentials } from './tmdb';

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

export interface GetImdbRatingOptions {
  tmdbID?: number;
  mediaType?: 'movie' | 'tv';
  fallbackTitle?: string;
  tmdbCreds?: TmdbCredentials;
  omdbApiKey?: string;
}

const ratingCache = new Map<string, CachedImdbInfo>();
const POSITIVE_CACHE_TTL = 24 * 60 * 60 * 1000;
const NEGATIVE_CACHE_TTL = 3 * 60 * 1000;
const REQUEST_TIMEOUT = 3500;

const DEFAULT_OMDB_KEYS = ['trilogy'];
let currentKeyIndex = 0;

function getOmdbKeys(overrideKey?: string): string[] {
  const configuredKeys = [
    overrideKey || '',
    process.env.OMDB_API_KEY || '',
    ...(process.env.OMDB_API_KEYS || '').split(','),
  ]
    .map((key) => key.trim())
    .filter(Boolean);

  return Array.from(new Set([...configuredKeys, ...DEFAULT_OMDB_KEYS]));
}

function getOmdbKey(overrideKey?: string): string {
  const keys = getOmdbKeys(overrideKey);
  const key = keys[currentKeyIndex % keys.length];
  currentKeyIndex += 1;
  return key;
}

function getCacheKey(title: string, year?: string): string {
  return `${title.trim()}_${year || ''}`.toLowerCase();
}

function cleanTitleBase(title: string): string {
  return title
    .replace(/第[一二三四五六七八九十\d]+[季部篇]/g, '')
    .replace(/[（(].*?[）)]/g, '')
    .trim();
}

function stripSubtitle(title: string): string {
  return cleanTitleBase(title)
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
  params: { title: string; year?: string } | { imdbID: string },
  overrideKey?: string
): Promise<ImdbRatingResult | null> {
  const apiKey = getOmdbKey(overrideKey);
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
  mediaHint?: string
): Promise<ImdbRatingResult | null> {
  const isSeries = /tv|series/i.test(mediaHint || '');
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

async function resolveByTitle(
  queryTitle: string,
  year?: string,
  mediaHint?: string,
  omdbApiKey?: string
): Promise<ImdbRatingResult | null> {
  const cleanedFull = cleanTitleBase(queryTitle) || queryTitle;
  const containsChinese = /[\u3400-\u9fff]/.test(cleanedFull);
  let result: ImdbRatingResult | null = null;

  if (!containsChinese) {
    result = await fetchFromOmdb({ title: cleanedFull, year }, omdbApiKey);
  }

  if (!result) {
    const suggestion = await findImdbSuggestion(cleanedFull, year);
    if (suggestion?.id) {
      result =
        (await fetchFromOmdb({ imdbID: suggestion.id }, omdbApiKey)) ||
        (await fetchFromCinemeta(suggestion.id, suggestion.q || mediaHint));
    }
  }

  // 若包含副标题冒号且完整标题未命中，尝试剥离副标题再搜一次
  if (!result) {
    const baseWithoutSub = stripSubtitle(cleanedFull);
    if (baseWithoutSub && baseWithoutSub !== cleanedFull) {
      const subSuggestion = await findImdbSuggestion(baseWithoutSub, year);
      if (subSuggestion?.id) {
        result =
          (await fetchFromOmdb({ imdbID: subSuggestion.id }, omdbApiKey)) ||
          (await fetchFromCinemeta(
            subSuggestion.id,
            subSuggestion.q || mediaHint
          ));
      }
    }
  }

  // 部分中文标题无法通过 Suggestion 命中，再尝试一次 OMDb 标题查询
  if (!result && containsChinese) {
    result = await fetchFromOmdb({ title: cleanedFull, year }, omdbApiKey);
  }

  return result;
}

/**
 * 服务端获取单个影视的 IMDb 评分。
 * 优先级：直接 imdbID / TMDB external_ids 精确映射 > 英文完整片名 > IMDb Suggestion > 中文备选名。
 */
export async function getImdbRating(
  title: string,
  year?: string,
  imdbID?: string,
  options?: GetImdbRatingOptions
): Promise<ImdbRatingResult> {
  const normalizedTitle = title?.trim() || imdbID?.trim();
  if (!normalizedTitle) return { imdbRating: '暂无评分' };

  const cacheKey = imdbID
    ? `id_${imdbID.toLowerCase()}`
    : options?.tmdbID
    ? `tmdb_${options.mediaType || 'movie'}_${options.tmdbID}`
    : getCacheKey(normalizedTitle, year);

  const cached = ratingCache.get(cacheKey);
  const cacheTtl =
    cached?.imdbRating === '暂无评分' ? NEGATIVE_CACHE_TTL : POSITIVE_CACHE_TTL;
  if (cached && Date.now() - cached.timestamp < cacheTtl) {
    return { imdbRating: cached.imdbRating, imdbID: cached.imdbID };
  }

  let resolvedImdbId =
    imdbID && /^tt\d+$/i.test(imdbID.trim()) ? imdbID.trim() : undefined;

  // 若仅有 tmdbID，先通过 TMDB external_ids 精确换取 tt... ID（零猜名误差）
  if (
    !resolvedImdbId &&
    options?.tmdbID &&
    hasTmdbCredentials(options.tmdbCreds)
  ) {
    resolvedImdbId = await getTmdbImdbId(
      options.mediaType || 'movie',
      options.tmdbID,
      options.tmdbCreds
    );
  }

  let result: ImdbRatingResult | null = null;

  if (resolvedImdbId) {
    // 已有精确 IMDb ID 时，同时探测 OMDb 与 Cinemeta，谁先返回有效评分用谁
    const [omdbRes, cineRes] = await Promise.allSettled([
      fetchFromOmdb({ imdbID: resolvedImdbId }, options?.omdbApiKey),
      fetchFromCinemeta(resolvedImdbId, options?.mediaType),
    ]);
    const omdbVal = omdbRes.status === 'fulfilled' ? omdbRes.value : null;
    const cineVal = cineRes.status === 'fulfilled' ? cineRes.value : null;
    result = omdbVal || cineVal;
  }

  if (!result && title?.trim()) {
    result = await resolveByTitle(
      title.trim(),
      year,
      options?.mediaType,
      options?.omdbApiKey
    );
  }

  // 若主查询名（如韩文/日文/印地语原名）未命中且存在中文标题备选，用中文名补查
  if (
    !result &&
    options?.fallbackTitle &&
    options.fallbackTitle.trim() !== title?.trim()
  ) {
    result = await resolveByTitle(
      options.fallbackTitle.trim(),
      year,
      options?.mediaType,
      options?.omdbApiKey
    );
  }

  const finalResult =
    result ||
    (resolvedImdbId
      ? { imdbRating: '暂无评分', imdbID: resolvedImdbId }
      : { imdbRating: '暂无评分' });

  ratingCache.set(cacheKey, { ...finalResult, timestamp: Date.now() });
  return finalResult;
}

import { DoubanItem, TmdbDetail } from './types';

function getTmdbHeaders(): HeadersInit {
  if (typeof window === 'undefined') return {};
  const headers: Record<string, string> = {};
  const token = localStorage.getItem('tmdbAccessToken')?.trim();
  const key = localStorage.getItem('tmdbApiKey')?.trim();
  if (token) headers['x-tmdb-token'] = token;
  if (key) headers['x-tmdb-key'] = key;
  return headers;
}

export interface TmdbListResponse {
  configured: boolean;
  list: DoubanItem[];
  page?: number;
  totalPages?: number;
}

export async function fetchTmdbTrendingClient(
  mediaType: 'all' | 'movie' | 'tv' = 'all',
  page = 1,
  signal?: AbortSignal
): Promise<TmdbListResponse> {
  const res = await fetch(
    `/api/tmdb?action=trending&mediaType=${mediaType}&page=${page}`,
    {
      headers: getTmdbHeaders(),
      signal,
    }
  );
  if (!res.ok) {
    const errData = await res.json().catch(() => null);
    if (errData && errData.configured === false) {
      return { configured: false, list: [] };
    }
    throw new Error(errData?.error || `TMDB 请求失败 (${res.status})`);
  }
  const data = await res.json();
  return {
    configured: Boolean(data.configured),
    list: data.list || [],
    page: data.page,
    totalPages: data.totalPages,
  };
}

export async function fetchTmdbDiscoverClient(
  params: {
    type: 'movie' | 'tv';
    page?: number;
    sort?: string;
    genres?: string;
    countries?: string;
    year_range?: string;
    min_rating?: string;
  },
  signal?: AbortSignal
): Promise<TmdbListResponse> {
  const qs = new URLSearchParams({
    action: 'discover',
    type: params.type,
    page: String(params.page || 1),
  });
  if (params.sort) qs.set('sort', params.sort);
  if (params.genres) qs.set('genres', params.genres);
  if (params.countries) qs.set('countries', params.countries);
  if (params.year_range) qs.set('year_range', params.year_range);
  if (params.min_rating) qs.set('min_rating', params.min_rating);

  const res = await fetch(`/api/tmdb?${qs.toString()}`, {
    headers: getTmdbHeaders(),
    signal,
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => null);
    if (errData && errData.configured === false) {
      return { configured: false, list: [] };
    }
    throw new Error(errData?.error || `TMDB 请求失败 (${res.status})`);
  }
  const data = await res.json();
  return {
    configured: Boolean(data.configured),
    list: data.list || [],
    page: data.page,
    totalPages: data.totalPages,
  };
}

export async function searchTmdbClient(
  query: string,
  page = 1,
  signal?: AbortSignal
): Promise<TmdbListResponse> {
  if (!query.trim()) return { configured: true, list: [] };
  const res = await fetch(
    `/api/tmdb?action=search&q=${encodeURIComponent(
      query.trim()
    )}&page=${page}`,
    {
      headers: getTmdbHeaders(),
      signal,
    }
  );
  if (!res.ok) {
    return { configured: false, list: [] };
  }
  const data = await res.json();
  return {
    configured: Boolean(data.configured),
    list: data.list || [],
  };
}

export async function fetchTmdbDetailClient(
  mediaType: 'movie' | 'tv',
  tmdbId: number | string,
  signal?: AbortSignal
): Promise<{ configured: boolean; detail: TmdbDetail | null }> {
  const res = await fetch(
    `/api/tmdb?action=detail&type=${mediaType}&id=${tmdbId}`,
    {
      headers: getTmdbHeaders(),
      signal,
    }
  );
  if (!res.ok) {
    return { configured: false, detail: null };
  }
  const data = await res.json();
  return {
    configured: Boolean(data.configured),
    detail: data.detail || null,
  };
}

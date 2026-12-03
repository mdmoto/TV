/* eslint-disable @typescript-eslint/no-explicit-any */

import { DoubanItem, TmdbDetail } from './types';

const TMDB_API_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMG_POSTER = 'https://image.tmdb.org/t/p/w500';
const TMDB_IMG_BACKDROP = 'https://image.tmdb.org/t/p/w1280';
const TMDB_IMG_PROFILE = 'https://image.tmdb.org/t/p/w185';

export interface TmdbCredentials {
  accessToken?: string | null;
  apiKey?: string | null;
}

const MOVIE_GENRE_MAP: Record<string, number> = {
  剧情: 18,
  喜剧: 35,
  动作: 28,
  爱情: 10749,
  科幻: 878,
  动画: 16,
  悬疑: 9648,
  惊悚: 53,
  恐怖: 27,
  犯罪: 80,
  冒险: 12,
  奇幻: 14,
  战争: 10752,
  纪录片: 99,
  历史: 36,
  家庭: 10751,
  音乐: 10402,
};

const TV_GENRE_MAP: Record<string, number> = {
  剧情: 18,
  喜剧: 35,
  动作: 10759,
  爱情: 10749,
  科幻: 10765,
  动画: 16,
  悬疑: 9648,
  惊悚: 80,
  恐怖: 9648,
  犯罪: 80,
  冒险: 10759,
  奇幻: 10765,
  战争: 10768,
  纪录片: 99,
  历史: 36,
  家庭: 10751,
};

const COUNTRY_MAP: Record<string, string> = {
  华语: 'CN|HK|TW',
  中国大陆: 'CN',
  中国香港: 'HK',
  中国台湾: 'TW',
  美国: 'US',
  日本: 'JP',
  韩国: 'KR',
  英国: 'GB',
  法国: 'FR',
  德国: 'DE',
  意大利: 'IT',
  印度: 'IN',
  泰国: 'TH',
  西班牙: 'ES',
};

const MOVIE_GENRE_ID_TO_NAME: Record<number, string> = Object.fromEntries(
  Object.entries(MOVIE_GENRE_MAP).map(([name, id]) => [id, name])
);
const TV_GENRE_ID_TO_NAME: Record<number, string> = Object.fromEntries(
  Object.entries(TV_GENRE_MAP).map(([name, id]) => [id, name])
);

export function resolveTmdbCredentials(
  override?: TmdbCredentials
): TmdbCredentials {
  const accessToken =
    override?.accessToken?.trim() ||
    process.env.TMDB_ACCESS_TOKEN?.trim() ||
    '';
  const apiKey =
    override?.apiKey?.trim() || process.env.TMDB_API_KEY?.trim() || '';
  return { accessToken, apiKey };
}

export function hasTmdbCredentials(override?: TmdbCredentials): boolean {
  const { accessToken, apiKey } = resolveTmdbCredentials(override);
  return Boolean(accessToken || apiKey);
}

async function fetchTmdb(
  path: string,
  params: Record<string, string | number | undefined>,
  creds?: TmdbCredentials
): Promise<any> {
  const { accessToken, apiKey } = resolveTmdbCredentials(creds);
  if (!accessToken && !apiKey) {
    throw new Error('TMDB_NOT_CONFIGURED');
  }

  const url = new URL(`${TMDB_API_BASE}${path}`);
  url.searchParams.set('language', 'zh-CN');

  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') {
      url.searchParams.set(k, String(v));
    }
  });

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  } else if (apiKey) {
    url.searchParams.set('api_key', apiKey);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(url.toString(), {
      headers,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`TMDB HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

export function mapTmdbItem(
  raw: any,
  explicitType?: 'movie' | 'tv'
): DoubanItem {
  const mediaType: 'movie' | 'tv' =
    explicitType || (raw.media_type === 'tv' ? 'tv' : 'movie');
  const title =
    raw.title || raw.name || raw.original_title || raw.original_name || '';
  const originalTitle = raw.original_title || raw.original_name || '';
  const dateStr = raw.release_date || raw.first_air_date || '';
  const year = dateStr ? dateStr.slice(0, 4) : '';
  const vote =
    typeof raw.vote_average === 'number' && raw.vote_average > 0
      ? raw.vote_average.toFixed(1)
      : '';

  const genreMap =
    mediaType === 'tv' ? TV_GENRE_ID_TO_NAME : MOVIE_GENRE_ID_TO_NAME;
  const genres = Array.isArray(raw.genre_ids)
    ? raw.genre_ids
        .map((id: number) => genreMap[id])
        .filter(Boolean)
        .slice(0, 3)
    : Array.isArray(raw.genres)
    ? raw.genres.map((g: any) => g.name).slice(0, 3)
    : [];

  return {
    id: `tmdb_${mediaType}_${raw.id}`,
    tmdb_id: raw.id,
    media_type: mediaType,
    title,
    original_title: originalTitle !== title ? originalTitle : undefined,
    poster: raw.poster_path ? `${TMDB_IMG_POSTER}${raw.poster_path}` : '',
    backdrop: raw.backdrop_path
      ? `${TMDB_IMG_BACKDROP}${raw.backdrop_path}`
      : undefined,
    overview: raw.overview || undefined,
    rate: vote,
    year,
    genres,
  };
}

export interface TmdbListMetaResult {
  list: DoubanItem[];
  page: number;
  totalPages: number;
}

export async function getTmdbImdbId(
  mediaType: 'movie' | 'tv',
  tmdbId: number | string,
  creds?: TmdbCredentials
): Promise<string | undefined> {
  try {
    const data = await fetchTmdb(
      `/${mediaType}/${tmdbId}/external_ids`,
      {},
      creds
    );
    return typeof data?.imdb_id === 'string' && data.imdb_id.startsWith('tt')
      ? data.imdb_id
      : undefined;
  } catch {
    return undefined;
  }
}

export async function getTmdbTrendingWithMeta(
  mediaType: 'all' | 'movie' | 'tv' = 'all',
  page = 1,
  creds?: TmdbCredentials
): Promise<TmdbListMetaResult> {
  const data = await fetchTmdb(`/trending/${mediaType}/week`, { page }, creds);
  const list = (data.results || [])
    .filter(
      (item: any) =>
        item.media_type !== 'person' && (item.poster_path || item.backdrop_path)
    )
    .map((item: any) =>
      mapTmdbItem(item, mediaType === 'all' ? undefined : mediaType)
    );
  return {
    list,
    page: Number(data.page || page),
    totalPages: Math.min(Number(data.total_pages || 1), 500),
  };
}

export async function getTmdbTrending(
  mediaType: 'all' | 'movie' | 'tv' = 'all',
  page = 1,
  creds?: TmdbCredentials
): Promise<DoubanItem[]> {
  const res = await getTmdbTrendingWithMeta(mediaType, page, creds);
  return res.list;
}

export interface TmdbDiscoverParams {
  type: 'movie' | 'tv';
  page?: number;
  sort?: string;
  genres?: string;
  countries?: string;
  year_range?: string;
  min_rating?: string;
  with_original_language?: string;
}

export async function discoverTmdbWithMeta(
  params: TmdbDiscoverParams,
  creds?: TmdbCredentials
): Promise<TmdbListMetaResult> {
  const {
    type,
    page = 1,
    sort = 'U',
    genres,
    countries,
    year_range,
    min_rating,
  } = params;

  const queryParams: Record<string, string | number | undefined> = {
    page,
    include_adult: 'false',
  };

  const isMovie = type === 'movie';
  const dateKey = isMovie ? 'primary_release_date' : 'first_air_date';
  const todayStr = new Date().toISOString().slice(0, 10);

  // 排序映射
  if (sort === 'R') {
    queryParams.sort_by = isMovie
      ? 'primary_release_date.desc'
      : 'first_air_date.desc';
    queryParams['vote_count.gte'] = 10;
    if (!year_range) {
      queryParams[`${dateKey}.lte`] = todayStr;
    }
  } else if (sort === 'S_DOUBAN' || sort === 'S_IMDB' || sort === 'S') {
    queryParams.sort_by = 'vote_average.desc';
    queryParams['vote_count.gte'] = 150;
  } else if (sort === 'T') {
    queryParams.sort_by = 'vote_count.desc';
  } else {
    queryParams.sort_by = 'popularity.desc';
    // 近期热门过滤未上映/零评分占位条目
    queryParams['vote_count.gte'] = 15;
    if (!year_range) {
      queryParams[`${dateKey}.lte`] = todayStr;
    }
  }

  // 类型映射
  if (genres) {
    const genreMap = isMovie ? MOVIE_GENRE_MAP : TV_GENRE_MAP;
    const genreId = genreMap[genres];
    if (genreId) {
      queryParams.with_genres = genreId;
    }
  }

  // 国家/地区映射
  if (countries) {
    const code = COUNTRY_MAP[countries];
    if (code) {
      queryParams.with_origin_country = code;
    }
  }

  // 年代范围映射
  if (year_range) {
    const [startYear, endYear] = year_range.split(',');
    if (startYear) {
      queryParams[`${dateKey}.gte`] = `${startYear}-01-01`;
    }
    if (endYear) {
      queryParams[`${dateKey}.lte`] = `${endYear}-12-31`;
    }
  }

  // 最低评分过滤
  if (min_rating) {
    const num = Number.parseFloat(min_rating);
    if (Number.isFinite(num) && num > 0) {
      queryParams['vote_average.gte'] = num;
      queryParams['vote_count.gte'] = Math.max(
        Number(queryParams['vote_count.gte'] || 0),
        50
      );
    }
  }

  const data = await fetchTmdb(`/discover/${type}`, queryParams, creds);
  const list = (data.results || [])
    .filter((item: any) => item.poster_path)
    .map((item: any) => mapTmdbItem(item, type));

  return {
    list,
    page: Number(data.page || page),
    totalPages: Math.min(Number(data.total_pages || 1), 500),
  };
}

export async function discoverTmdb(
  params: TmdbDiscoverParams,
  creds?: TmdbCredentials
): Promise<DoubanItem[]> {
  const res = await discoverTmdbWithMeta(params, creds);
  return res.list;
}

export async function searchTmdbMulti(
  query: string,
  page = 1,
  creds?: TmdbCredentials
): Promise<DoubanItem[]> {
  if (!query.trim()) return [];
  const data = await fetchTmdb(
    '/search/multi',
    {
      query: query.trim(),
      page,
      include_adult: 'false',
    },
    creds
  );

  const results: DoubanItem[] = [];
  for (const item of data.results || []) {
    if (item.media_type === 'movie' || item.media_type === 'tv') {
      if (item.poster_path || item.backdrop_path) {
        results.push(mapTmdbItem(item, item.media_type));
      }
    } else if (item.media_type === 'person' && Array.isArray(item.known_for)) {
      // 如果用户搜的是演员/导演，顺带把其代表作推上来！
      for (const work of item.known_for) {
        if (
          (work.media_type === 'movie' || work.media_type === 'tv') &&
          (work.poster_path || work.backdrop_path)
        ) {
          results.push(mapTmdbItem(work, work.media_type));
        }
      }
    }
  }

  // 按 tmdb_id 去重
  const seen = new Set<string>();
  return results.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export async function getTmdbDetail(
  mediaType: 'movie' | 'tv',
  tmdbId: number | string,
  creds?: TmdbCredentials
): Promise<TmdbDetail> {
  const data = await fetchTmdb(
    `/${mediaType}/${tmdbId}`,
    {
      append_to_response: 'credits,external_ids,recommendations',
    },
    creds
  );

  const dateStr = data.release_date || data.first_air_date || '';
  const year = dateStr ? dateStr.slice(0, 4) : '';
  const title = data.title || data.name || '';
  const originalTitle = data.original_title || data.original_name || title;

  const cast = (data.credits?.cast || []).slice(0, 12).map((person: any) => ({
    id: person.id,
    name: person.name,
    character: person.character,
    profile_path: person.profile_path
      ? `${TMDB_IMG_PROFILE}${person.profile_path}`
      : undefined,
  }));

  const directors = (data.credits?.crew || [])
    .filter((c: any) => c.job === 'Director' || c.job === 'Creator')
    .slice(0, 4)
    .map((c: any) => c.name);

  const seasons = Array.isArray(data.seasons)
    ? data.seasons
        .filter((s: any) => s.season_number > 0)
        .map((s: any) => ({
          id: s.id,
          season_number: s.season_number,
          name: s.name,
          episode_count: s.episode_count,
          air_date: s.air_date,
          poster_path: s.poster_path
            ? `${TMDB_IMG_POSTER}${s.poster_path}`
            : undefined,
          overview: s.overview,
        }))
    : undefined;

  const recommendations = (data.recommendations?.results || [])
    .slice(0, 12)
    .filter((item: any) => item.poster_path)
    .map((item: any) => mapTmdbItem(item, mediaType));

  const runtime =
    data.runtime ||
    (Array.isArray(data.episode_run_time) && data.episode_run_time[0]) ||
    undefined;

  return {
    id: data.id,
    media_type: mediaType,
    title,
    original_title: originalTitle,
    overview: data.overview || '',
    poster: data.poster_path ? `${TMDB_IMG_POSTER}${data.poster_path}` : '',
    backdrop: data.backdrop_path
      ? `${TMDB_IMG_BACKDROP}${data.backdrop_path}`
      : '',
    release_date: dateStr,
    year,
    runtime,
    vote_average:
      typeof data.vote_average === 'number'
        ? Number(data.vote_average.toFixed(1))
        : 0,
    vote_count: data.vote_count || 0,
    genres: (data.genres || []).map((g: any) => g.name),
    countries: (data.production_countries || []).map(
      (c: any) => c.name || c.iso_3166_1
    ),
    imdb_id: data.external_ids?.imdb_id || undefined,
    tagline: data.tagline || undefined,
    status: data.status || undefined,
    number_of_seasons: data.number_of_seasons,
    number_of_episodes: data.number_of_episodes,
    seasons,
    cast,
    directors,
    recommendations,
  };
}

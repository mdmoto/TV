import { DoubanItem, DoubanResult } from './types';

interface RexxarApiResponse {
  subject_collection_items?: Array<{
    id: string;
    title: string;
    cover?: {
      url: string;
    };
    pic?: {
      large: string;
      normal: string;
    };
    rating?: {
      value: number | null;
    } | null;
    year?: string;
    original_title?: string;
  }>;
}

interface NewSearchSubjectsResponse {
  data?: Array<{
    id: string;
    title: string;
    cover: string;
    rate: string;
  }>;
}

export interface DoubanClientParams {
  type: 'tv' | 'movie';
  tag: string;
  pageSize?: number;
  pageStart?: number;
  genres?: string;
  countries?: string;
  year_range?: string;
  sort?: string;
  min_rating?: string;
}

function getCollectionId(type: string, tag: string): string {
  if (type === 'movie') {
    if (tag === '热门') return 'movie_hot';
    return 'movie_hot';
  } else {
    if (tag === '热门') return 'tv_hot';
    if (tag === '综艺') return 'tv_variety_show';
    if (tag === '美剧') return 'tv_american';
    if (tag === '韩剧') return 'tv_korean';
    if (tag === '日剧') return 'tv_japanese';
    if (tag === '日本动画') return 'tv_animation';
    return 'tv_hot';
  }
}

/**
 * 浏览器端豆瓣数据获取函数
 */
export async function fetchDoubanDataClient(
  params: DoubanClientParams,
  signal?: AbortSignal
): Promise<DoubanResult> {
  const {
    type,
    tag,
    pageSize = 16,
    pageStart = 0,
    genres,
    countries,
    year_range,
    sort = 'U',
    min_rating,
  } = params;

  // 验证参数
  if (!['tv', 'movie'].includes(type)) {
    throw new Error('type 参数必须是 tv 或 movie');
  }

  if (pageSize < 1 || pageSize > 100) {
    throw new Error('pageSize 必须在 1-100 之间');
  }

  if (pageStart < 0) {
    throw new Error('pageStart 不能小于 0');
  }

  // 处理 top250 特殊情况
  if (tag === 'top250') {
    return handleTop250Client(pageStart, signal);
  }

  const hasCustomFilter = Boolean(
    genres || countries || year_range || min_rating || (sort && sort !== 'U')
  );

  if (hasCustomFilter) {
    const tagParam = type === 'tv' ? '电视剧' : '电影';
    const effectiveSort =
      sort === 'S_IMDB' || sort === 'IMDB' || sort === 'S_DOUBAN' ? 'S' : sort;
    const minRatingNum = min_rating ? Number.parseFloat(min_rating) : NaN;
    const rangeParam =
      Number.isFinite(minRatingNum) && minRatingNum > 0
        ? `${minRatingNum},10`
        : '0,10';
    const queryParams = new URLSearchParams({
      sort: effectiveSort || 'U',
      range: rangeParam,
      tags: tagParam,
      start: pageStart.toString(),
      limit: pageSize.toString(),
    });
    if (genres) queryParams.set('genres', genres);
    if (countries) queryParams.set('countries', countries);
    if (year_range) queryParams.set('year_range', year_range);

    const target = `https://movie.douban.com/j/new_search_subjects?${queryParams.toString()}`;

    try {
      const response = await fetchWithTimeout(
        target,
        {
          headers: {
            Referer: 'https://movie.douban.com/tag/',
          },
        },
        signal
      );

      if (!response.ok) {
        throw new Error(`HTTP error! Status: ${response.status}`);
      }

      const data: NewSearchSubjectsResponse = await response.json();
      const list: DoubanItem[] = (data.data || []).map((item) => ({
        id: item.id,
        title: item.title,
        poster: (item.cover || '').replace(/^http:/, 'https:'),
        rate: item.rate && item.rate !== '0.0' ? item.rate : '暂无评分',
      }));

      return {
        code: 200,
        message: '获取成功',
        list: list,
      };
    } catch (error) {
      throw new Error(`获取豆瓣数据失败: ${(error as Error).message}`);
    }
  }

  const collectionId = getCollectionId(type, tag);
  const target = `https://m.douban.com/rexxar/api/v2/subject_collection/${collectionId}/items?start=${pageStart}&count=${pageSize}`;

  try {
    const response = await fetchWithTimeout(
      target,
      {
        headers: {
          Referer: 'https://m.douban.com/movie/',
        },
      },
      signal
    );

    if (!response.ok) {
      throw new Error(`HTTP error! Status: ${response.status}`);
    }

    const doubanData: RexxarApiResponse = await response.json();

    // 转换数据格式
    const list: DoubanItem[] = (doubanData.subject_collection_items || []).map(
      (item) => {
        const poster =
          item.cover?.url || item.pic?.normal || item.pic?.large || '';
        const processedCover = poster.replace(/^http:/, 'https:');

        let rate = '暂无评分';
        if (
          item.rating &&
          typeof item.rating.value === 'number' &&
          item.rating.value > 0
        ) {
          rate = item.rating.value.toFixed(1);
        }

        return {
          id: item.id,
          title: item.title,
          original_title: item.original_title || undefined,
          poster: processedCover,
          rate: rate,
          year: item.year || undefined,
        };
      }
    );

    return {
      code: 200,
      message: '获取成功',
      list: list,
    };
  } catch (error) {
    throw new Error(`获取豆瓣数据失败: ${(error as Error).message}`);
  }
}

/**
 * 处理豆瓣 Top250 数据获取
 */
async function handleTop250Client(
  pageStart: number,
  signal?: AbortSignal
): Promise<DoubanResult> {
  const target = `https://movie.douban.com/top250?start=${pageStart}&filter=`;

  try {
    const response = await fetchWithTimeout(
      target,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
          Referer: 'https://movie.douban.com/',
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        },
      },
      signal
    );

    if (!response.ok) {
      throw new Error(`HTTP error! Status: ${response.status}`);
    }

    // 获取 HTML 内容
    const html = await response.text();

    // 通过正则同时捕获影片 id、标题、封面以及评分
    const moviePattern =
      /<div class="item">[\s\S]*?<a[^>]+href="https?:\/\/movie\.douban\.com\/subject\/(\d+)\/"[\s\S]*?<img[^>]+alt="([^"]+)"[^>]*src="([^"]+)"[\s\S]*?<span class="rating_num"[^>]*>([^<]*)<\/span>[\s\S]*?<\/div>/g;
    const movies: DoubanItem[] = [];
    let match;

    while ((match = moviePattern.exec(html)) !== null) {
      const id = match[1];
      const title = match[2];
      const cover = match[3];
      const rate = match[4] || '';

      // 处理图片 URL，确保使用 HTTPS
      const processedCover = cover.replace(/^http:/, 'https:');

      movies.push({
        id: id,
        title: title,
        poster: processedCover,
        rate: rate,
      });
    }

    return {
      code: 200,
      message: '获取成功',
      list: movies,
    };
  } catch (error) {
    throw new Error(`获取豆瓣 Top250 数据失败: ${(error as Error).message}`);
  }
}

/**
 * 带超时的 fetch 请求
 */
async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000); // 10秒超时
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timeoutId);
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  // 检查是否使用代理
  const proxyUrl = getDoubanProxyUrl();
  const finalUrl = proxyUrl ? `${proxyUrl}${encodeURIComponent(url)}` : url;

  const fetchOptions: RequestInit = {
    ...options,
    signal: controller.signal,
    headers: {
      'User-Agent':
        'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
      Referer: 'https://m.douban.com/movie/',
      Accept: 'application/json, text/plain, */*',
      ...options.headers,
    },
  };

  try {
    const response = await fetch(finalUrl, fetchOptions);
    return response;
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * 获取豆瓣代理 URL 设置
 */
export function getDoubanProxyUrl(): string | null {
  if (typeof window === 'undefined') return null;

  const doubanProxyUrl = localStorage.getItem('doubanProxyUrl');
  return doubanProxyUrl && doubanProxyUrl.trim() ? doubanProxyUrl.trim() : null;
}

/**
 * 检查是否应该使用客户端获取豆瓣数据
 */
export function shouldUseDoubanClient(): boolean {
  return getDoubanProxyUrl() !== null;
}

/**
 * 统一的豆瓣数据获取函数，根据代理设置选择使用服务端 API 或客户端代理获取
 */
export async function getDoubanData(
  params: DoubanClientParams,
  signal?: AbortSignal
): Promise<DoubanResult> {
  if (shouldUseDoubanClient()) {
    // 使用客户端代理获取（当设置了代理 URL 时）
    return fetchDoubanDataClient(params, signal);
  } else {
    // 使用服务端 API（当没有设置代理 URL 时）
    const {
      type,
      tag,
      pageSize = 16,
      pageStart = 0,
      genres,
      countries,
      year_range,
      sort,
      min_rating,
    } = params;

    const queryParams = new URLSearchParams({
      type,
      tag,
      pageSize: pageSize.toString(),
      pageStart: pageStart.toString(),
    });

    if (genres) queryParams.set('genres', genres);
    if (countries) queryParams.set('countries', countries);
    if (year_range) queryParams.set('year_range', year_range);
    if (sort) queryParams.set('sort', sort);
    if (min_rating) queryParams.set('min_rating', min_rating);

    const response = await fetch(`/api/douban?${queryParams.toString()}`, {
      signal,
    });

    if (!response.ok) {
      throw new Error(`获取豆瓣数据失败 (${response.status})`);
    }

    return response.json();
  }
}

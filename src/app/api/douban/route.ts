import { NextResponse } from 'next/server';

import { getCacheTime } from '@/lib/config';
import { DoubanItem, DoubanResult } from '@/lib/types';

interface RexxarApiResponse {
  total?: number;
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

interface RexxarResult {
  list: DoubanItem[];
  total: number;
}

interface NewSearchSubjectsResponse {
  data?: Array<{
    id: string;
    title: string;
    cover: string;
    rate: string;
  }>;
}

/**
 * 接口 1: 豆瓣移动端 Rexxar 接口
 */
async function fetchRexxarData(
  collectionId: string,
  pageStart: number,
  pageSize: number
): Promise<RexxarResult> {
  const url = `https://m.douban.com/rexxar/api/v2/subject_collection/${collectionId}/items?start=${pageStart}&count=${pageSize}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
        Referer: 'https://m.douban.com/movie/',
        Accept: 'application/json, text/plain, */*',
      },
    });

    if (!response.ok) {
      throw new Error(`Rexxar HTTP error! Status: ${response.status}`);
    }

    const data: RexxarApiResponse = await response.json();
    const list = (data.subject_collection_items || []).map((item) => {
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
    });

    return {
      list,
      total: typeof data.total === 'number' ? data.total : list.length,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

function resolveSearchTagAndCountry(
  type: string,
  tag: string,
  countries: string
): { tagParam: string; countryParam: string } {
  if (type === 'movie') {
    return { tagParam: '电影', countryParam: countries };
  }
  if (tag === '美剧') {
    return { tagParam: '美剧', countryParam: countries };
  }
  if (tag === '韩剧') {
    return { tagParam: '韩剧', countryParam: countries };
  }
  if (tag === '日剧') {
    return { tagParam: '日剧', countryParam: countries };
  }
  if (tag === '综艺') {
    return { tagParam: '综艺', countryParam: countries };
  }
  if (tag === '日本动画') {
    return { tagParam: '动画', countryParam: countries || '日本' };
  }
  return { tagParam: '电视剧', countryParam: countries };
}

/**
 * 接口 2: 豆瓣 Web 端 new_search_subjects 筛选分类接口
 */
async function fetchNewSearchSubjectsData(
  type: string,
  tag: string,
  pageStart: number,
  pageSize: number,
  sort = 'U',
  genres = '',
  countries = '',
  year_range = '',
  min_rating = ''
): Promise<DoubanItem[]> {
  const { tagParam, countryParam } = resolveSearchTagAndCountry(
    type,
    tag,
    countries
  );
  const minNum = min_rating ? Number.parseFloat(min_rating) : NaN;
  const rangeParam =
    Number.isFinite(minNum) && minNum > 0 ? `${minNum},10` : '0,10';

  const queryParams = new URLSearchParams({
    sort: sort || 'U',
    range: rangeParam,
    tags: tagParam,
    start: pageStart.toString(),
    limit: pageSize.toString(),
  });

  if (genres) queryParams.set('genres', genres);
  if (countryParam) queryParams.set('countries', countryParam);
  if (year_range) queryParams.set('year_range', year_range);

  const url = `https://movie.douban.com/j/new_search_subjects?${queryParams.toString()}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
        Referer: 'https://movie.douban.com/tag/',
        Accept: 'application/json, text/plain, */*',
      },
    });

    if (!response.ok) {
      throw new Error(
        `NewSearchSubjects HTTP error! Status: ${response.status}`
      );
    }

    const data: NewSearchSubjectsResponse = await response.json();
    return (data.data || []).map((item) => ({
      id: item.id,
      title: item.title,
      poster: (item.cover || '').replace(/^http:/, 'https:'),
      rate: item.rate && item.rate !== '0.0' ? item.rate : '暂无评分',
    }));
  } finally {
    clearTimeout(timeoutId);
  }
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

export const runtime = 'edge';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  // 获取参数
  const type = searchParams.get('type');
  const tag = searchParams.get('tag');
  const pageSize = parseInt(searchParams.get('pageSize') || '16');
  const pageStart = parseInt(searchParams.get('pageStart') || '0');

  // 高级筛选参数
  const sort = searchParams.get('sort') || 'U';
  const genres = searchParams.get('genres') || '';
  const countries = searchParams.get('countries') || '';
  const year_range = searchParams.get('year_range') || '';
  const min_rating = searchParams.get('min_rating') || '';

  // 验证参数
  if (!type || !tag) {
    return NextResponse.json(
      { error: '缺少必要参数: type 或 tag' },
      { status: 400 }
    );
  }

  if (!['tv', 'movie'].includes(type)) {
    return NextResponse.json(
      { error: 'type 参数必须是 tv 或 movie' },
      { status: 400 }
    );
  }

  if (pageSize < 1 || pageSize > 100) {
    return NextResponse.json(
      { error: 'pageSize 必须在 1-100 之间' },
      { status: 400 }
    );
  }

  if (pageStart < 0) {
    return NextResponse.json(
      { error: 'pageStart 不能小于 0' },
      { status: 400 }
    );
  }

  if (tag === 'top250') {
    return handleTop250(pageStart);
  }

  const isImdbSort = sort === 'S_IMDB' || sort === 'IMDB';
  const effectiveSort = isImdbSort ? 'S' : sort === 'S_DOUBAN' ? 'S' : sort;

  const hasCustomFilter = Boolean(
    genres ||
      countries ||
      year_range ||
      min_rating ||
      (sort && sort !== 'U') ||
      isImdbSort
  );

  let list: DoubanItem[] = [];
  let hasMore = false;
  let fetchError: Error | null = null;

  // 双接口故障转移与无缝续页机制（避免 Rexxar 30 条上限导致瀑布流提前终止）
  if (hasCustomFilter) {
    // 带有复杂多维筛选条件时：优先使用 new_search_subjects 接口
    try {
      list = await fetchNewSearchSubjectsData(
        type,
        tag,
        pageStart,
        pageSize,
        effectiveSort,
        genres,
        countries,
        year_range,
        min_rating
      );
      hasMore = list.length >= Math.min(pageSize, 10);
    } catch {
      try {
        const collectionId = getCollectionId(type, tag);
        const rexxar = await fetchRexxarData(collectionId, pageStart, pageSize);
        list = rexxar.list;
        hasMore = pageStart + rexxar.list.length < rexxar.total;
      } catch (backupErr) {
        fetchError = backupErr as Error;
      }
    }
  } else {
    // 默认列表：优先使用 Rexxar 移动端接口；当 Rexxar 触达合集上限（如热门电影仅 30 条）时无缝续接 new_search_subjects
    try {
      const collectionId = getCollectionId(type, tag);
      const rexxar = await fetchRexxarData(collectionId, pageStart, pageSize);
      list = rexxar.list;

      if (list.length >= pageSize) {
        hasMore = true;
      } else {
        // Rexxar 本页不足或已超出合集总数，无缝使用 new_search_subjects 补齐并持续翻页
        const fallbackStart = Math.max(0, pageStart - rexxar.total);
        const fallbackLimit =
          list.length > 0 ? Math.max(pageSize - list.length, 10) : pageSize;
        try {
          const extra = await fetchNewSearchSubjectsData(
            type,
            tag,
            fallbackStart,
            fallbackLimit,
            effectiveSort,
            genres,
            countries,
            year_range,
            min_rating
          );
          const seen = new Set(list.map((item) => item.id));
          for (const item of extra) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              list.push(item);
            }
          }
          hasMore = extra.length >= Math.min(fallbackLimit, 10);
        } catch {
          hasMore = pageStart + rexxar.list.length < rexxar.total;
        }
      }
    } catch {
      try {
        list = await fetchNewSearchSubjectsData(
          type,
          tag,
          pageStart,
          pageSize,
          effectiveSort,
          genres,
          countries,
          year_range,
          min_rating
        );
        hasMore = list.length >= Math.min(pageSize, 10);
      } catch (backupErr) {
        fetchError = backupErr as Error;
      }
    }
  }

  if (fetchError && list.length === 0) {
    return NextResponse.json(
      { error: '获取豆瓣数据失败', details: fetchError.message },
      { status: 500 }
    );
  }

  const response: DoubanResult = {
    code: 200,
    message: '获取成功',
    list: list,
    hasMore,
  };

  const cacheTime = await getCacheTime();
  return NextResponse.json(response, {
    headers: {
      'Cache-Control': `public, max-age=${cacheTime}`,
    },
  });
}

function handleTop250(pageStart: number) {
  const target = `https://movie.douban.com/top250?start=${pageStart}&filter=`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  const fetchOptions = {
    signal: controller.signal,
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
      Referer: 'https://movie.douban.com/',
      Accept:
        'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
    },
  };

  return fetch(target, fetchOptions)
    .then(async (fetchResponse) => {
      clearTimeout(timeoutId);

      if (!fetchResponse.ok) {
        throw new Error(`HTTP error! Status: ${fetchResponse.status}`);
      }

      const html = await fetchResponse.text();

      const moviePattern =
        /<div class="item">[\s\S]*?<a[^>]+href="https?:\/\/movie\.douban\.com\/subject\/(\d+)\/"[\s\S]*?<img[^>]+alt="([^"]+)"[^>]*src="([^"]+)"[\s\S]*?<span class="rating_num"[^>]*>([^<]*)<\/span>[\s\S]*?<\/div>/g;
      const movies: DoubanItem[] = [];
      let match;

      while ((match = moviePattern.exec(html)) !== null) {
        const id = match[1];
        const title = match[2];
        const cover = match[3];
        const rate = match[4] || '';

        const processedCover = cover.replace(/^http:/, 'https:');

        movies.push({
          id: id,
          title: title,
          poster: processedCover,
          rate: rate,
        });
      }

      const apiResponse: DoubanResult = {
        code: 200,
        message: '获取成功',
        list: movies,
        hasMore: pageStart + 25 < 250 && movies.length > 0,
      };

      const cacheTime = await getCacheTime();
      return NextResponse.json(apiResponse, {
        headers: {
          'Cache-Control': `public, max-age=${cacheTime}`,
        },
      });
    })
    .catch(async (error) => {
      clearTimeout(timeoutId);
      // 备用方案：通过 new_search_subjects 降级获取高分榜
      try {
        const list = await fetchNewSearchSubjectsData(
          'movie',
          '热门',
          pageStart,
          25,
          'S'
        );
        const apiResponse: DoubanResult = {
          code: 200,
          message: '获取成功(降级)',
          list: list,
          hasMore: pageStart + 25 < 250 && list.length >= 10,
        };
        return NextResponse.json(apiResponse);
      } catch (fallbackError) {
        return NextResponse.json(
          {
            error: '获取豆瓣 Top250 数据失败',
            details: (error as Error).message,
          },
          { status: 500 }
        );
      }
    });
}

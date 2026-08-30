import { NextResponse } from 'next/server';

import { getCacheTime } from '@/lib/config';
import { enrichWithImdbRatings } from '@/lib/imdb';
import { DoubanItem, DoubanResult } from '@/lib/types';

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

/**
 * 接口 1: 豆瓣移动端 Rexxar 接口
 */
async function fetchRexxarData(
  collectionId: string,
  pageStart: number,
  pageSize: number
): Promise<DoubanItem[]> {
  const url = `https://m.douban.com/rexxar/api/v2/subject_collection/${collectionId}/items?start=${pageStart}&count=${pageSize}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  const response = await fetch(url, {
    signal: controller.signal,
    headers: {
      'User-Agent':
        'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
      Referer: 'https://m.douban.com/movie/',
      Accept: 'application/json, text/plain, */*',
    },
  });
  clearTimeout(timeoutId);

  if (!response.ok) {
    throw new Error(`Rexxar HTTP error! Status: ${response.status}`);
  }

  const data: RexxarApiResponse = await response.json();
  return (data.subject_collection_items || []).map((item) => {
    const poster = item.cover?.url || item.pic?.normal || item.pic?.large || '';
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
      poster: processedCover,
      rate: rate,
    };
  });
}

/**
 * 接口 2: 豆瓣 Web 端 new_search_subjects 筛选分类接口
 */
async function fetchNewSearchSubjectsData(
  type: string,
  pageStart: number,
  pageSize: number,
  sort = 'U',
  genres = '',
  countries = '',
  year_range = ''
): Promise<DoubanItem[]> {
  const tagParam = type === 'tv' ? '电视剧' : '电影';
  const queryParams = new URLSearchParams({
    sort: sort || 'U',
    range: '0,10',
    tags: tagParam,
    start: pageStart.toString(),
    limit: pageSize.toString(),
  });

  if (genres) queryParams.set('genres', genres);
  if (countries) queryParams.set('countries', countries);
  if (year_range) queryParams.set('year_range', year_range);

  const url = `https://movie.douban.com/j/new_search_subjects?${queryParams.toString()}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  const response = await fetch(url, {
    signal: controller.signal,
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
      Referer: 'https://movie.douban.com/tag/',
      Accept: 'application/json, text/plain, */*',
    },
  });
  clearTimeout(timeoutId);

  if (!response.ok) {
    throw new Error(`NewSearchSubjects HTTP error! Status: ${response.status}`);
  }

  const data: NewSearchSubjectsResponse = await response.json();
  return (data.data || []).map((item) => ({
    id: item.id,
    title: item.title,
    poster: (item.cover || '').replace(/^http:/, 'https:'),
    rate: item.rate && item.rate !== '0.0' ? item.rate : '暂无评分',
  }));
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
    genres || countries || year_range || (sort && sort !== 'U') || isImdbSort
  );

  let list: DoubanItem[] = [];
  let fetchError: Error | null = null;

  // 双接口故障转移机制
  if (hasCustomFilter) {
    // 带有复杂多维筛选条件时：优先使用 new_search_subjects 接口
    try {
      list = await fetchNewSearchSubjectsData(
        type,
        pageStart,
        pageSize,
        effectiveSort,
        genres,
        countries,
        year_range
      );
    } catch {
      try {
        const collectionId = getCollectionId(type, tag);
        list = await fetchRexxarData(collectionId, pageStart, pageSize);
      } catch (backupErr) {
        fetchError = backupErr as Error;
      }
    }
  } else {
    // 默认列表：优先使用 Rexxar 移动端接口，失败时自动平滑降级到 new_search_subjects
    try {
      const collectionId = getCollectionId(type, tag);
      list = await fetchRexxarData(collectionId, pageStart, pageSize);
    } catch {
      try {
        list = await fetchNewSearchSubjectsData(
          type,
          pageStart,
          pageSize,
          effectiveSort,
          genres,
          countries,
          year_range
        );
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

  // 批量注入 IMDb 评分
  if (list.length > 0) {
    list = await enrichWithImdbRatings(list);

    // 如果指定了按 IMDb 评分排序，则重新对结果进行降序排序
    if (isImdbSort) {
      list.sort((a, b) => {
        const scoreA =
          a.imdb_rate && a.imdb_rate !== '暂无评分'
            ? parseFloat(a.imdb_rate)
            : 0;
        const scoreB =
          b.imdb_rate && b.imdb_rate !== '暂无评分'
            ? parseFloat(b.imdb_rate)
            : 0;
        return scoreB - scoreA;
      });
    }
  }

  const response: DoubanResult = {
    code: 200,
    message: '获取成功',
    list: list,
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
          pageStart,
          25,
          'S'
        );
        const apiResponse: DoubanResult = {
          code: 200,
          message: '获取成功(降级)',
          list: list,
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

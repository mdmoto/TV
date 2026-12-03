import { NextResponse } from 'next/server';

import {
  discoverTmdbWithMeta,
  getTmdbDetail,
  getTmdbTrendingWithMeta,
  hasTmdbCredentials,
  searchTmdbMulti,
  TmdbCredentials,
} from '@/lib/tmdb';

export const runtime = 'edge';

function getCredsFromRequest(request: Request): TmdbCredentials {
  return {
    accessToken: request.headers.get('x-tmdb-token'),
    apiKey: request.headers.get('x-tmdb-key'),
  };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const action = searchParams.get('action') || 'status';
  const creds = getCredsFromRequest(request);

  if (action === 'status') {
    return NextResponse.json({
      configured: hasTmdbCredentials(creds),
    });
  }

  if (!hasTmdbCredentials(creds)) {
    return NextResponse.json(
      {
        code: 200,
        configured: false,
        list: [],
        message: '未配置 TMDB 密钥，已自动回退到豆瓣引擎',
      },
      { status: 200 }
    );
  }

  try {
    if (action === 'trending') {
      const mediaType =
        (searchParams.get('mediaType') as 'all' | 'movie' | 'tv') || 'all';
      const page = Number.parseInt(searchParams.get('page') || '1', 10) || 1;
      const result = await getTmdbTrendingWithMeta(mediaType, page, creds);
      return NextResponse.json(
        {
          code: 200,
          configured: true,
          list: result.list,
          page: result.page,
          totalPages: result.totalPages,
        },
        {
          headers: {
            'Cache-Control':
              'public, s-maxage=1800, stale-while-revalidate=3600',
          },
        }
      );
    }

    if (action === 'discover') {
      const type = searchParams.get('type') === 'tv' ? 'tv' : 'movie';
      const page = Number.parseInt(searchParams.get('page') || '1', 10) || 1;
      const result = await discoverTmdbWithMeta(
        {
          type,
          page,
          sort: searchParams.get('sort') || 'U',
          genres: searchParams.get('genres') || '',
          countries: searchParams.get('countries') || '',
          year_range: searchParams.get('year_range') || '',
          min_rating: searchParams.get('min_rating') || '',
        },
        creds
      );
      return NextResponse.json(
        {
          code: 200,
          configured: true,
          list: result.list,
          page: result.page,
          totalPages: result.totalPages,
        },
        {
          headers: {
            'Cache-Control':
              'public, s-maxage=1800, stale-while-revalidate=3600',
          },
        }
      );
    }

    if (action === 'search') {
      const query = searchParams.get('q') || '';
      const page = Number.parseInt(searchParams.get('page') || '1', 10) || 1;
      const list = await searchTmdbMulti(query, page, creds);
      return NextResponse.json(
        { code: 200, configured: true, list },
        {
          headers: {
            'Cache-Control':
              'public, s-maxage=900, stale-while-revalidate=1800',
          },
        }
      );
    }

    if (action === 'detail') {
      const id = searchParams.get('id');
      const type = searchParams.get('type') === 'tv' ? 'tv' : 'movie';
      if (!id) {
        return NextResponse.json({ error: '缺少 id 参数' }, { status: 400 });
      }
      const detail = await getTmdbDetail(type, id, creds);
      return NextResponse.json(
        { code: 200, configured: true, detail },
        {
          headers: {
            'Cache-Control':
              'public, s-maxage=3600, stale-while-revalidate=7200',
          },
        }
      );
    }

    return NextResponse.json({ error: '未知 action 参数' }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      {
        code: 500,
        configured: true,
        error: (error as Error).message,
        list: [],
      },
      { status: 500 }
    );
  }
}

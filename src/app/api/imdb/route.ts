import { NextResponse } from 'next/server';

import { getImdbRating, ImdbRatingResult } from '@/lib/imdb';
import { TmdbCredentials } from '@/lib/tmdb';

export const runtime = 'edge';

function getTmdbCreds(request: Request): TmdbCredentials {
  return {
    accessToken: request.headers.get('x-tmdb-token'),
    apiKey: request.headers.get('x-tmdb-key'),
  };
}

// 支持 GET /api/imdb?title=...&year=...
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const title = searchParams.get('title');
  const year = searchParams.get('year') || undefined;
  const imdbID = searchParams.get('imdb_id') || undefined;

  if (!title && !imdbID) {
    return NextResponse.json({ error: 'Missing title' }, { status: 400 });
  }

  try {
    const result = await getImdbRating(title || '', year, imdbID);
    return NextResponse.json(
      {
        code: 200,
        data: result,
      },
      {
        headers: {
          'Cache-Control':
            result.imdbRating === '暂无评分'
              ? 'no-store'
              : 'public, max-age=86400',
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      {
        code: 500,
        error: (err as Error).message,
        data: { imdbRating: '暂无评分' },
      },
      { status: 500 }
    );
  }
}

interface ImdbRequestItem {
  title?: string;
  original_title?: string;
  year?: string;
  imdb_id?: string;
  tmdb_id?: number;
  media_type?: 'movie' | 'tv';
}

// 支持 POST /api/imdb 批量查询。客户端会分成小批（每批 6 条）并发以控制边缘子请求数量。
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const items: ImdbRequestItem[] = body.items || [];
    const tmdbCreds = getTmdbCreds(request);
    const omdbApiKey = request.headers.get('x-omdb-key') || undefined;

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ code: 200, ratings: {} });
    }

    const limitedItems = items.slice(0, 8);
    const results: Record<string, ImdbRatingResult> = {};

    await Promise.allSettled(
      limitedItems.map(async (item) => {
        const displayTitle = item.title?.trim();
        if (!displayTitle || displayTitle.length > 200) return;

        const searchTitle = item.original_title?.trim() || displayTitle;
        const info = await getImdbRating(searchTitle, item.year, item.imdb_id, {
          tmdbID: item.tmdb_id,
          mediaType: item.media_type,
          fallbackTitle: displayTitle,
          tmdbCreds,
          omdbApiKey,
        });
        const key = `${displayTitle}_${item.year || ''}`.toLowerCase();
        results[key] = info;
        results[displayTitle] = info;
      })
    );

    return NextResponse.json(
      {
        code: 200,
        ratings: results,
      },
      {
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { code: 500, error: (err as Error).message, ratings: {} },
      { status: 500 }
    );
  }
}

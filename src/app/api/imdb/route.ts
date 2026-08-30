import { NextResponse } from 'next/server';

import { getImdbRating } from '@/lib/imdb';

export const runtime = 'edge';

// 支持 GET /api/imdb?title=...&year=...
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const title = searchParams.get('title');
  const year = searchParams.get('year') || undefined;

  if (!title) {
    return NextResponse.json({ error: 'Missing title' }, { status: 400 });
  }

  try {
    const result = await getImdbRating(title, year);
    return NextResponse.json(
      {
        code: 200,
        data: result,
      },
      {
        headers: {
          'Cache-Control': 'public, max-age=86400', // 24小时浏览器与CDN缓存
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

// 支持 POST /api/imdb 批量查询，分批并发防止堵塞
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const items: Array<{ title: string; year?: string }> = body.items || [];

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ code: 200, ratings: {} });
    }

    // 限制单次最多查询 50 条
    const limitedItems = items.slice(0, 50);

    // 控制并发度（每次最多并发 6 个请求）
    const results: Record<string, { imdbRating: string; imdbID?: string }> = {};
    const chunkSize = 6;

    for (let i = 0; i < limitedItems.length; i += chunkSize) {
      const chunk = limitedItems.slice(i, i + chunkSize);
      await Promise.allSettled(
        chunk.map(async (item) => {
          if (!item.title) return;
          const key = `${item.title}_${item.year || ''}`.toLowerCase();
          const info = await getImdbRating(item.title, item.year);
          results[key] = info;
          results[item.title] = info;
        })
      );
    }

    return NextResponse.json(
      {
        code: 200,
        ratings: results,
      },
      {
        headers: {
          'Cache-Control': 'public, max-age=86400',
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { code: 500, error: (err as Error).message, ratings: {} },
      { status: 500 }
    );
  }
}

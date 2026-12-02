import { NextResponse } from 'next/server';

import { getAvailableApiSites, getCacheTime } from '@/lib/config';
import { searchFromApi } from '@/lib/downstream';

export const runtime = 'edge';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get('q')?.trim();
  const sourceKey = searchParams.get('source')?.trim();
  const maxPagesParam = Number.parseInt(
    searchParams.get('maxPages') || '1',
    10
  );
  const maxPages = Number.isFinite(maxPagesParam)
    ? Math.min(Math.max(maxPagesParam, 1), 3)
    : 1;

  if (!query || !sourceKey) {
    return NextResponse.json({ results: [] }, { status: 400 });
  }

  try {
    const apiSites = await getAvailableApiSites();
    const apiSite = apiSites.find((site) => site.key === sourceKey);

    if (!apiSite) {
      return NextResponse.json({ results: [] }, { status: 404 });
    }

    const results = await searchFromApi(apiSite, query, {
      maxPages,
      timeoutMs: 5500,
    });
    const cacheTime = await getCacheTime();

    return NextResponse.json(
      { results },
      {
        headers: {
          'Cache-Control': `public, max-age=${Math.min(cacheTime, 1800)}`,
        },
      }
    );
  } catch {
    return NextResponse.json({ results: [] }, { status: 200 });
  }
}

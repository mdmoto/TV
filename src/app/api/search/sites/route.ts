import { NextResponse } from 'next/server';

import { getAvailableApiSites, getCacheTime } from '@/lib/config';

export const runtime = 'edge';

export async function GET() {
  try {
    const apiSites = await getAvailableApiSites();
    const cacheTime = await getCacheTime();

    return NextResponse.json(
      {
        sites: apiSites.map((site) => ({
          key: site.key,
          name: site.name,
        })),
      },
      {
        headers: {
          'Cache-Control': `public, max-age=${Math.min(cacheTime, 1800)}`,
        },
      }
    );
  } catch {
    return NextResponse.json({ sites: [] }, { status: 500 });
  }
}

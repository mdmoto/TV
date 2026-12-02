/* eslint-disable @typescript-eslint/no-explicit-any */

import { ExternalProviderConfig, SearchResult } from './types';

const PROVIDERS_STORAGE_KEY = 'externalProviders';

export function getExternalProviders(): ExternalProviderConfig[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PROVIDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveExternalProviders(
  providers: ExternalProviderConfig[]
): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(PROVIDERS_STORAGE_KEY, JSON.stringify(providers));
}

export interface ExternalCloudLink {
  providerName: string;
  title: string;
  url: string;
  password?: string;
  driveType?: string;
}

/**
 * 预留扩展接口：向用户配置的网盘搜索 API (如 PanSou) 或自定义 JSON 接口查询结果
 */
export async function queryExternalProviders(
  query: string,
  signal?: AbortSignal
): Promise<{
  mediaResults: SearchResult[];
  cloudLinks: ExternalCloudLink[];
}> {
  const providers = getExternalProviders().filter(
    (p) => p.enabled && p.endpoint
  );
  if (providers.length === 0 || !query.trim()) {
    return { mediaResults: [], cloudLinks: [] };
  }

  const mediaResults: SearchResult[] = [];
  const cloudLinks: ExternalCloudLink[] = [];

  await Promise.allSettled(
    providers.map(async (provider) => {
      const targetUrl = provider.endpoint.includes('{query}')
        ? provider.endpoint.replace('{query}', encodeURIComponent(query.trim()))
        : `${provider.endpoint}${
            provider.endpoint.includes('?') ? '&' : '?'
          }kw=${encodeURIComponent(query.trim())}`;

      const res = await fetch(targetUrl, { signal });
      if (!res.ok) return;
      const data = await res.json();

      if (provider.type === 'pansou') {
        // 兼容常见 PanSou / 网盘聚合 JSON 结构
        const merged =
          data?.data?.merged_by_type || data?.merged_by_type || data?.data;
        if (merged && typeof merged === 'object') {
          Object.entries(merged).forEach(([driveType, items]) => {
            if (!Array.isArray(items)) return;
            items.slice(0, 6).forEach((item: any) => {
              if (item?.url) {
                cloudLinks.push({
                  providerName: provider.name,
                  title: item.note || item.title || query,
                  url: item.url,
                  password: item.password,
                  driveType,
                });
              }
            });
          });
        }
      } else if (provider.type === 'custom_json') {
        const list = Array.isArray(data) ? data : data?.results || data?.list;
        if (Array.isArray(list)) {
          list.forEach((item: any, idx: number) => {
            if (item?.title && Array.isArray(item?.episodes)) {
              mediaResults.push({
                id: String(item.id || `${provider.id}-${idx}`),
                title: String(item.title),
                poster: String(item.poster || ''),
                episodes: item.episodes,
                source: provider.id,
                source_name: provider.name,
                year: String(item.year || ''),
                desc: item.desc ? String(item.desc) : undefined,
              });
            }
          });
        }
      }
    })
  );

  return { mediaResults, cloudLinks };
}

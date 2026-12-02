import { SearchResult } from './types';

export interface SearchSiteInfo {
  key: string;
  name: string;
}

export interface StreamSearchProgress {
  completed: number;
  total: number;
  currentSite?: string;
}

export interface StreamSearchOptions {
  queries: string[];
  concurrency?: number;
  maxPages?: number;
  signal?: AbortSignal;
  onProgress?: (progress: StreamSearchProgress) => void;
  onBatch?: (batchResults: SearchResult[], allResults: SearchResult[]) => void;
}

/**
 * Cloudflare 友好型前端并发流式搜源调度器：
 * 1. 先拉取可用站清单
 * 2. 以可控并发度（默认 5）逐站请求 /api/search/site
 * 3. 每返回一站立即回调，彻底消除单次长超时与 50 子请求限制
 */
export async function streamSearchSources(
  options: StreamSearchOptions
): Promise<SearchResult[]> {
  const {
    queries,
    concurrency = 5,
    maxPages = 1,
    signal,
    onProgress,
    onBatch,
  } = options;

  const cleanQueries = Array.from(
    new Set(queries.map((q) => q.trim()).filter(Boolean))
  );
  if (cleanQueries.length === 0) return [];

  const sitesRes = await fetch('/api/search/sites', { signal });
  if (!sitesRes.ok) {
    throw new Error('获取播放源列表失败');
  }
  const { sites = [] }: { sites: SearchSiteInfo[] } = await sitesRes.json();
  if (sites.length === 0) return [];

  // 生成任务列表：主标题优先全站探针，若有英文原名/别名则并发补查前 8 个主力站
  interface Task {
    site: SearchSiteInfo;
    query: string;
  }
  const tasks: Task[] = [];
  cleanQueries.forEach((q, qIdx) => {
    const targetSites = qIdx === 0 ? sites : sites.slice(0, 8);
    targetSites.forEach((site) => tasks.push({ site, query: q }));
  });

  const total = tasks.length;
  let completed = 0;
  let cursor = 0;

  const dedupMap = new Map<string, SearchResult>();

  const mergeBatch = (incoming: SearchResult[]): SearchResult[] => {
    const added: SearchResult[] = [];
    for (const item of incoming) {
      const key = `${item.source}::${item.id}`;
      if (!dedupMap.has(key)) {
        dedupMap.set(key, item);
        added.push(item);
      }
    }
    return added;
  };

  const worker = async () => {
    while (cursor < tasks.length) {
      if (signal?.aborted) break;
      const currentIdx = cursor;
      cursor += 1;
      const task = tasks[currentIdx];

      try {
        const res = await fetch(
          `/api/search/site?source=${encodeURIComponent(
            task.site.key
          )}&q=${encodeURIComponent(task.query)}&maxPages=${maxPages}`,
          { signal }
        );
        if (res.ok) {
          const data = await res.json();
          const list: SearchResult[] = Array.isArray(data.results)
            ? data.results
            : [];
          if (list.length > 0) {
            const added = mergeBatch(list);
            if (added.length > 0) {
              onBatch?.(added, Array.from(dedupMap.values()));
            }
          }
        }
      } catch {
        // 单站失败不影响其他站点继续探测
      } finally {
        completed += 1;
        onProgress?.({
          completed,
          total,
          currentSite: task.site.name,
        });
      }
    }
  };

  const workerCount = Math.min(concurrency, tasks.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return Array.from(dedupMap.values());
}

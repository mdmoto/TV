/* eslint-disable react-hooks/exhaustive-deps, @typescript-eslint/no-explicit-any */
'use client';

import { Cloud, Search, Sparkles, X } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';

import {
  addSearchHistory,
  clearSearchHistory,
  deleteSearchHistory,
  getSearchHistory,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import { applyImdbRatings, fetchImdbRatingsClient } from '@/lib/imdb.client';
import { ExternalCloudLink, queryExternalProviders } from '@/lib/providers';
import { StreamSearchProgress, streamSearchSources } from '@/lib/search.client';
import { searchTmdbClient } from '@/lib/tmdb.client';
import { DoubanItem, SearchResult } from '@/lib/types';

import PageLayout from '@/components/PageLayout';
import VideoCard from '@/components/VideoCard';

function SearchPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [searchHistory, setSearchHistory] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamProgress, setStreamProgress] =
    useState<StreamSearchProgress | null>(null);
  const [showResults, setShowResults] = useState(false);

  const [tmdbResults, setTmdbResults] = useState<DoubanItem[]>([]);
  const [tmdbLoading, setTmdbLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [cloudLinks, setCloudLinks] = useState<ExternalCloudLink[]>([]);

  const abortControllerRef = useRef<AbortController | null>(null);

  const getDefaultAggregate = () => {
    if (typeof window !== 'undefined') {
      const userSetting = localStorage.getItem('defaultAggregateSearch');
      if (userSetting !== null) {
        return JSON.parse(userSetting);
      }
    }
    return true;
  };

  const [viewMode, setViewMode] = useState<'agg' | 'all'>(() =>
    getDefaultAggregate() ? 'agg' : 'all'
  );

  const aggregatedResults = useMemo(() => {
    const map = new Map<string, SearchResult[]>();
    searchResults.forEach((item) => {
      const key = `${item.title.replaceAll(' ', '')}-${
        item.year || 'unknown'
      }-${item.episodes.length === 1 ? 'movie' : 'tv'}`;
      const arr = map.get(key) || [];
      arr.push(item);
      map.set(key, arr);
    });
    return Array.from(map.entries()).sort((a, b) => {
      const cleanQuery = searchQuery.trim().replaceAll(' ', '').toLowerCase();
      const aExact = a[1][0].title
        .replaceAll(' ', '')
        .toLowerCase()
        .includes(cleanQuery);
      const bExact = b[1][0].title
        .replaceAll(' ', '')
        .toLowerCase()
        .includes(cleanQuery);
      if (aExact && !bExact) return -1;
      if (!aExact && bExact) return 1;

      const aYear = a[1][0].year;
      const bYear = b[1][0].year;
      if (aYear === bYear) return a[0].localeCompare(b[0]);
      if (aYear === 'unknown') return 1;
      if (bYear === 'unknown') return -1;
      return aYear > bYear ? -1 : 1;
    });
  }, [searchResults, searchQuery]);

  useEffect(() => {
    !searchParams.get('q') && document.getElementById('searchInput')?.focus();
    getSearchHistory().then(setSearchHistory);
    const unsubscribe = subscribeToDataUpdates(
      'searchHistoryUpdated',
      (newHistory: string[]) => setSearchHistory(newHistory)
    );
    return () => {
      unsubscribe();
      abortControllerRef.current?.abort();
    };
  }, []);

  const executeStreamingSearch = async (rawQuery: string) => {
    const query = rawQuery.trim();
    if (!query) return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setShowResults(true);
    setTmdbLoading(true);
    setIsStreaming(true);
    setTmdbResults([]);
    setSearchResults([]);
    setCloudLinks([]);
    setStreamProgress(null);

    // 1. 并行启动 TMDB 影视档案精准检索（支持中英文/演员/导演）
    searchTmdbClient(query, 1, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const list = res.list.slice(0, 12);
        setTmdbResults(list);
        if (list.length > 0) {
          fetchImdbRatingsClient(
            list,
            (ratings) =>
              setTmdbResults((curr) => applyImdbRatings(curr, ratings)),
            controller.signal
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setTmdbLoading(false);
      });

    // 2. 并行启动扩展网盘/自定义源查询
    queryExternalProviders(query, controller.signal)
      .then(({ mediaResults, cloudLinks: links }) => {
        if (controller.signal.aborted) return;
        if (links.length > 0) setCloudLinks(links);
        if (mediaResults.length > 0) {
          setSearchResults((prev) => [...prev, ...mediaResults]);
        }
      })
      .catch(() => null);

    // 3. 启动 Cloudflare 友好型流式并发探测（每完成一站立刻上屏）
    try {
      await streamSearchSources({
        queries: [query],
        concurrency: 5,
        maxPages: 1,
        signal: controller.signal,
        onProgress: (prog) => {
          if (!controller.signal.aborted) setStreamProgress(prog);
        },
        onBatch: (_, allResults) => {
          if (controller.signal.aborted) return;
          const sorted = [...allResults].sort((a, b) => {
            const aExact = a.title === query;
            const bExact = b.title === query;
            if (aExact && !bExact) return -1;
            if (!aExact && bExact) return 1;
            if (a.year === b.year) return a.title.localeCompare(b.title);
            if (a.year === 'unknown') return 1;
            if (b.year === 'unknown') return -1;
            return Number.parseInt(a.year, 10) > Number.parseInt(b.year, 10)
              ? -1
              : 1;
          });
          setSearchResults(sorted);
        },
      });
    } finally {
      if (!controller.signal.aborted) {
        setIsStreaming(false);
      }
    }
  };

  useEffect(() => {
    const query = searchParams.get('q');
    if (query) {
      setSearchQuery(query);
      executeStreamingSearch(query);
      addSearchHistory(query);
    } else {
      setShowResults(false);
    }
  }, [searchParams]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim().replace(/\s+/g, ' ');
    if (!trimmed) return;
    setSearchQuery(trimmed);
    router.push(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  return (
    <PageLayout activePath='/search'>
      <div className='max-w-[1440px] mx-auto px-4 sm:px-8 py-4 sm:py-6'>
        {/* Apple 风格搜索框 */}
        <div className='mb-8 max-w-2xl mx-auto'>
          <form onSubmit={handleSearch}>
            <div className='relative flex items-center'>
              <Search className='absolute left-4 h-5 w-5 text-gray-400 pointer-events-none' />
              <input
                id='searchInput'
                type='text'
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder='输入电影、剧集、英文原名、导演或演员...'
                className='w-full h-12 sm:h-13 rounded-full apple-glass pl-12 pr-24 text-sm sm:text-base text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500/60 shadow-sm'
              />
              {searchQuery && (
                <button
                  type='button'
                  onClick={() => setSearchQuery('')}
                  className='absolute right-16 p-1.5 rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-white'
                >
                  <X className='w-4 h-4' />
                </button>
              )}
              <button
                type='submit'
                className='absolute right-1.5 px-4 py-2 rounded-full bg-gray-900 text-white dark:bg-white dark:text-black text-xs font-semibold hover:opacity-90 transition-opacity'
              >
                搜索
              </button>
            </div>
          </form>
        </div>

        {showResults ? (
          <div className='space-y-10'>
            {/* 1. TMDB 影视实体精准匹配 */}
            {(tmdbLoading || tmdbResults.length > 0) && (
              <section>
                <div className='flex items-center gap-2 mb-4'>
                  <Sparkles className='w-4 h-4 text-blue-500' />
                  <h2 className='text-lg font-semibold text-gray-900 dark:text-white'>
                    影视档案精准匹配
                  </h2>
                  {tmdbLoading && (
                    <span className='text-xs text-gray-500 dark:text-gray-400'>
                      正在匹配中英文片名...
                    </span>
                  )}
                </div>

                {tmdbResults.length > 0 && (
                  <div className='grid grid-cols-3 sm:grid-cols-[repeat(auto-fill,_minmax(10rem,_1fr))] gap-4 sm:gap-5'>
                    {tmdbResults.map((item) => (
                      <div key={item.id} className='w-full'>
                        <VideoCard
                          from='douban'
                          title={item.title}
                          original_title={item.original_title}
                          poster={item.poster}
                          douban_id={item.id}
                          tmdb_id={item.tmdb_id}
                          media_type={item.media_type}
                          year={item.year}
                          rate={item.rate}
                          imdb_rate={item.imdb_rate}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* 2. 扩展网盘资源 */}
            {cloudLinks.length > 0 && (
              <section className='p-4 rounded-2xl apple-glass space-y-3'>
                <div className='flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white'>
                  <Cloud className='w-4 h-4 text-blue-500' />
                  <span>外部网盘扩展源匹配 ({cloudLinks.length})</span>
                </div>
                <div className='grid grid-cols-1 md:grid-cols-2 gap-2.5'>
                  {cloudLinks.map((link, i) => (
                    <a
                      key={i}
                      href={link.url}
                      target='_blank'
                      rel='noopener noreferrer'
                      className='flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-black/[0.04] hover:bg-black/[0.08] dark:bg-white/[0.06] dark:hover:bg-white/[0.12] transition-colors'
                    >
                      <div className='min-w-0'>
                        <p className='text-xs font-medium text-gray-900 dark:text-white truncate'>
                          {link.title}
                        </p>
                        <p className='text-[11px] text-gray-500 dark:text-gray-400 mt-0.5'>
                          {link.providerName}
                          {link.driveType ? ` · ${link.driveType}` : ''}
                          {link.password ? ` · 提取码: ${link.password}` : ''}
                        </p>
                      </div>
                      <span className='text-[11px] text-blue-500 flex-shrink-0 font-medium'>
                        打开 ↗
                      </span>
                    </a>
                  ))}
                </div>
              </section>
            )}

            {/* 3. 全网源站流式并发结果 */}
            <section>
              <div className='mb-5 flex flex-wrap items-center justify-between gap-3'>
                <div className='flex items-center gap-3'>
                  <h2 className='text-lg font-semibold text-gray-900 dark:text-white'>
                    可播源站聚合
                  </h2>
                  {isStreaming && streamProgress ? (
                    <span className='inline-flex items-center gap-1.5 px-3 py-1 rounded-full apple-glass text-xs text-gray-600 dark:text-gray-300'>
                      <span className='w-2 h-2 rounded-full bg-blue-500 animate-pulse' />
                      探测中 {streamProgress.completed}/{streamProgress.total}
                      {streamProgress.currentSite
                        ? ` · ${streamProgress.currentSite}`
                        : ''}
                    </span>
                  ) : (
                    <span className='text-xs text-gray-500 dark:text-gray-400'>
                      共命中 {searchResults.length} 条片源
                    </span>
                  )}
                </div>

                <label className='flex items-center gap-2 cursor-pointer select-none'>
                  <span className='text-xs font-medium text-gray-600 dark:text-gray-300'>
                    聚合同名结果
                  </span>
                  <div className='relative'>
                    <input
                      type='checkbox'
                      className='sr-only peer'
                      checked={viewMode === 'agg'}
                      onChange={() =>
                        setViewMode(viewMode === 'agg' ? 'all' : 'agg')
                      }
                    />
                    <div className='w-9 h-5 bg-gray-300 rounded-full peer-checked:bg-blue-500 transition-colors dark:bg-white/20'></div>
                    <div className='absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full transition-transform peer-checked:translate-x-4 shadow'></div>
                  </div>
                </label>
              </div>

              <div className='grid grid-cols-3 sm:grid-cols-[repeat(auto-fill,_minmax(10.5rem,_1fr))] gap-4 sm:gap-6'>
                {viewMode === 'agg'
                  ? aggregatedResults.map(([mapKey, group]) => (
                      <div key={mapKey} className='w-full'>
                        <VideoCard
                          from='search'
                          items={group}
                          query={searchQuery.trim()}
                        />
                      </div>
                    ))
                  : searchResults.map((item) => (
                      <div key={`${item.source}-${item.id}`} className='w-full'>
                        <VideoCard
                          id={item.id}
                          title={item.title}
                          poster={item.poster}
                          episodes={item.episodes.length}
                          source={item.source}
                          source_name={item.source_name}
                          year={item.year}
                          query={searchQuery.trim()}
                          from='search'
                        />
                      </div>
                    ))}
              </div>

              {!isStreaming && searchResults.length === 0 && (
                <div className='text-center py-14 text-sm text-gray-500 dark:text-gray-400'>
                  源站暂无直连命中结果，推荐点击上方「影视档案精准匹配」卡片使用多语种标题深层搜源
                </div>
              )}
            </section>
          </div>
        ) : (
          searchHistory.length > 0 && (
            <section className='max-w-2xl mx-auto mt-6'>
              <div className='flex items-center justify-between mb-3'>
                <h2 className='text-sm font-semibold text-gray-800 dark:text-gray-200'>
                  搜索历史
                </h2>
                <button
                  onClick={() => clearSearchHistory()}
                  className='text-xs text-gray-500 hover:text-red-500 transition-colors'
                >
                  清空全部
                </button>
              </div>
              <div className='flex flex-wrap gap-2'>
                {searchHistory.map((item) => (
                  <div
                    key={item}
                    className='group relative inline-flex items-center'
                  >
                    <button
                      onClick={() => {
                        setSearchQuery(item);
                        router.push(`/search?q=${encodeURIComponent(item)}`);
                      }}
                      className='px-4 py-1.5 pr-7 rounded-full apple-glass text-xs font-medium text-gray-700 dark:text-gray-200 hover:scale-[1.03] transition-transform'
                    >
                      {item}
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteSearchHistory(item);
                      }}
                      className='absolute right-2 text-gray-400 hover:text-red-500 opacity-70 group-hover:opacity-100'
                      aria-label='删除'
                    >
                      <X className='w-3 h-3' />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )
        )}
      </div>
    </PageLayout>
  );
}

export default function SearchPage() {
  return (
    <Suspense>
      <SearchPageClient />
    </Suspense>
  );
}

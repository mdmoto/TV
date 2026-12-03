'use client';

import { Film, Filter, Globe, RotateCcw, Sparkles, Tv } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';

import { getDoubanData } from '@/lib/douban.client';
import { applyImdbRatings, fetchImdbRatingsClient } from '@/lib/imdb.client';
import { fetchTmdbDiscoverClient } from '@/lib/tmdb.client';
import { DoubanItem } from '@/lib/types';

import DoubanCardSkeleton from '@/components/DoubanCardSkeleton';
import PageLayout from '@/components/PageLayout';
import VideoCard from '@/components/VideoCard';

const SORT_OPTIONS = [
  { label: '近期热门', value: 'U' },
  { label: '最新上映', value: 'R' },
  { label: '豆瓣 / TMDB 高分', value: 'S_DOUBAN' },
  { label: 'IMDb 高分', value: 'S_IMDB' },
  { label: '最多人看', value: 'T' },
];

const GENRE_OPTIONS = [
  '全部',
  '剧情',
  '喜剧',
  '动作',
  '爱情',
  '科幻',
  '动画',
  '悬疑',
  '惊悚',
  '恐怖',
  '犯罪',
  '冒险',
  '奇幻',
  '战争',
  '纪录片',
  '历史',
];

const REGION_OPTIONS = [
  '全部',
  '华语',
  '中国大陆',
  '中国香港',
  '中国台湾',
  '美国',
  '日本',
  '韩国',
  '英国',
  '法国',
  '德国',
  '意大利',
  '印度',
  '泰国',
];

const YEAR_OPTIONS = [
  { label: '全部', value: '' },
  { label: '2026', value: '2026,2026' },
  { label: '2025', value: '2025,2025' },
  { label: '2024', value: '2024,2024' },
  { label: '2023', value: '2023,2023' },
  { label: '2022', value: '2022,2022' },
  { label: '2021', value: '2021,2021' },
  { label: '2020', value: '2020,2020' },
  { label: '2010年代', value: '2010,2019' },
  { label: '2000年代', value: '2000,2009' },
  { label: '90年代', value: '1990,1999' },
  { label: '80年代', value: '1980,1989' },
  { label: '更早', value: '1900,1979' },
];

const MIN_RATING_OPTIONS = [
  { label: '不限评分', value: '' },
  { label: '7.0分+', value: '7' },
  { label: '8.0分+', value: '8' },
  { label: '8.5分+', value: '8.5' },
];

const DOUBAN_QUICK_TAGS = [
  { label: '热门', type: 'movie', tag: '热门' },
  { label: '美剧', type: 'tv', tag: '美剧' },
  { label: '韩剧', type: 'tv', tag: '韩剧' },
  { label: '日剧', type: 'tv', tag: '日剧' },
  { label: '日漫', type: 'tv', tag: '日本动画' },
  { label: '综艺', type: 'tv', tag: '综艺' },
];

function getImdbScore(item: DoubanItem): number {
  if (!item.imdb_rate || item.imdb_rate === '暂无评分') return 0;
  return Number.parseFloat(item.imdb_rate) || 0;
}

function getDoubanScore(item: DoubanItem): number {
  if (!item.rate || item.rate === '暂无评分') return 0;
  return Number.parseFloat(item.rate) || 0;
}

function sortDoubanItems(items: DoubanItem[], sort: string): DoubanItem[] {
  if (sort === 'S_IMDB') {
    return [...items].sort((a, b) => getImdbScore(b) - getImdbScore(a));
  }
  if (sort === 'S_DOUBAN') {
    return [...items].sort((a, b) => getDoubanScore(b) - getDoubanScore(a));
  }
  return items;
}

function DoubanPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [items, setItems] = useState<DoubanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [filterExpanded, setFilterExpanded] = useState(true);
  const loadingRef = useRef<HTMLDivElement>(null);

  // 分页与并发锁引用（彻底避免 Abort 与闭包导致转圈卡死）
  const requestSeqRef = useRef(0);
  const currentPageRef = useRef(0);
  const hasMoreRef = useRef(true);
  const isLoadingMoreRef = useRef(false);
  const loadingStateRef = useRef(true);
  const itemsRef = useRef<DoubanItem[]>([]);
  const abortControllerRef = useRef<AbortController | null>(null);

  // 数据引擎：tmdb（默认优先）或 douban
  const [engine, setEngine] = useState<'tmdb' | 'douban'>('tmdb');
  const [tmdbAvailable, setTmdbAvailable] = useState<boolean>(true);

  const type = (searchParams.get('type') === 'tv' ? 'tv' : 'movie') as
    | 'movie'
    | 'tv';
  const tag = searchParams.get('tag') || '热门';
  const isTop250 = tag === 'top250';

  // 精细筛选状态
  const [selectedSort, setSelectedSort] = useState(
    searchParams.get('sort') || 'U'
  );
  const [selectedGenre, setSelectedGenre] = useState('全部');
  const [selectedRegion, setSelectedRegion] = useState('全部');
  const [selectedYear, setSelectedYear] = useState('');
  const [selectedMinRating, setSelectedMinRating] = useState('');

  // 路由切换时同步引擎默认选择
  useEffect(() => {
    if (isTop250 || (tag !== '热门' && tag !== '')) {
      setEngine('douban');
    } else if (tag === '热门' && tmdbAvailable) {
      setEngine('tmdb');
    }
  }, [isTop250, tag, tmdbAvailable]);

  const handleResetFilters = () => {
    setSelectedSort('U');
    setSelectedGenre('全部');
    setSelectedRegion('全部');
    setSelectedYear('');
    setSelectedMinRating('');
  };

  const hasActiveFilters =
    selectedSort !== 'U' ||
    selectedGenre !== '全部' ||
    selectedRegion !== '全部' ||
    selectedYear !== '' ||
    selectedMinRating !== '';

  const activeFiltersRef = useRef({
    sort: selectedSort,
    minRating: selectedMinRating,
  });
  activeFiltersRef.current = {
    sort: selectedSort,
    minRating: selectedMinRating,
  };

  const loadPage = useCallback(
    async (
      page: number,
      isInitial: boolean,
      seq: number,
      signal: AbortSignal
    ) => {
      try {
        if (isInitial) {
          loadingStateRef.current = true;
          setLoading(true);
          setError(null);
        } else {
          isLoadingMoreRef.current = true;
          setIsLoadingMore(true);
        }

        const genresParam = selectedGenre === '全部' ? '' : selectedGenre;
        const regionParam = selectedRegion === '全部' ? '' : selectedRegion;
        let fetchedList: DoubanItem[] = [];
        let more = false;
        let usedEngine = isTop250 ? 'douban' : engine;

        if (!isTop250 && engine === 'tmdb') {
          const tmdbRes = await fetchTmdbDiscoverClient(
            {
              type,
              page: page + 1,
              sort: selectedSort,
              genres: genresParam,
              countries: regionParam,
              year_range: selectedYear,
              min_rating: selectedMinRating,
            },
            signal
          );

          if (seq !== requestSeqRef.current) return;

          if (tmdbRes.configured) {
            setTmdbAvailable(true);
            fetchedList = tmdbRes.list;
            const totalPages = tmdbRes.totalPages || 1;
            more = page + 1 < totalPages && fetchedList.length > 0;
          } else {
            setTmdbAvailable(false);
            setEngine('douban');
            usedEngine = 'douban';
          }
        }

        if (usedEngine === 'douban') {
          const doubanRes = await getDoubanData({
            type,
            tag,
            pageSize: 25,
            pageStart: page * 25,
            sort: selectedSort,
            genres: genresParam,
            countries: regionParam,
            year_range: selectedYear,
          });

          if (seq !== requestSeqRef.current) return;

          if (doubanRes.code === 200) {
            const rawCount = doubanRes.list.length;
            fetchedList = doubanRes.list;
            if (selectedMinRating) {
              const minNum = Number.parseFloat(selectedMinRating);
              fetchedList = fetchedList.filter(
                (i) => getDoubanScore(i) >= minNum
              );
            }
            more = !isTop250 ? rawCount >= 15 : rawCount >= 20;
          } else {
            throw new Error(doubanRes.message || '获取片库数据失败');
          }
        }

        if (seq !== requestSeqRef.current) return;

        const applySorting = (list: DoubanItem[]) =>
          sortDoubanItems(list, activeFiltersRef.current.sort);

        if (isInitial) {
          const initialList = applySorting(fetchedList);
          itemsRef.current = initialList;
          setItems(initialList);
          currentPageRef.current = 0;
          hasMoreRef.current = more;
          setHasMore(more);
        } else {
          const existingIds = new Set(itemsRef.current.map((item) => item.id));
          const uniqueNew = fetchedList.filter(
            (item) => !existingIds.has(item.id)
          );
          const merged = [...itemsRef.current, ...applySorting(uniqueNew)];
          itemsRef.current = merged;
          setItems(merged);
          currentPageRef.current = page;
          // 只要接口还有下一页且本页有返回数据，继续允许加载（即使偶发单页重复也允许继续向后翻）
          const nextHasMore = fetchedList.length > 0 ? more : false;
          hasMoreRef.current = nextHasMore;
          setHasMore(nextHasMore);
        }

        // 后台非阻塞补充 IMDb 真实评分
        if (fetchedList.length > 0) {
          fetchImdbRatingsClient(
            fetchedList,
            (ratings) => {
              if (seq !== requestSeqRef.current) return;
              setItems((current) => {
                const enriched = applyImdbRatings(current, ratings);
                // 仅在首屏阶段根据 IMDb 评分自动重排，防止下拉瀑布流后画面跳动
                const next =
                  currentPageRef.current === 0
                    ? applySorting(enriched)
                    : enriched;
                itemsRef.current = next;
                return next;
              });
            },
            signal
          );
        }
      } catch (err) {
        if (seq === requestSeqRef.current && !signal.aborted) {
          if (isInitial) {
            setError(err instanceof Error ? err.message : '获取片库数据失败');
          } else {
            // 翻页单次失败时允许用户手动点击重试，不再死锁转圈
            hasMoreRef.current = true;
            setHasMore(true);
          }
        }
      } finally {
        if (seq === requestSeqRef.current) {
          if (isInitial) {
            loadingStateRef.current = false;
            setLoading(false);
          } else {
            isLoadingMoreRef.current = false;
            setIsLoadingMore(false);
          }
        }
      }
    },
    [
      type,
      tag,
      isTop250,
      engine,
      selectedSort,
      selectedGenre,
      selectedRegion,
      selectedYear,
      selectedMinRating,
    ]
  );

  // 条件变化时重置并请求首页
  useEffect(() => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    requestSeqRef.current += 1;
    const mySeq = requestSeqRef.current;

    currentPageRef.current = 0;
    hasMoreRef.current = true;
    isLoadingMoreRef.current = false;
    loadingStateRef.current = true;
    itemsRef.current = [];

    setItems([]);
    setHasMore(true);
    setIsLoadingMore(false);
    setError(null);

    loadPage(0, true, mySeq, controller.signal);

    return () => {
      controller.abort();
    };
  }, [loadPage]);

  const triggerLoadMore = useCallback(() => {
    if (
      loadingStateRef.current ||
      isLoadingMoreRef.current ||
      !hasMoreRef.current
    ) {
      return;
    }
    const controller = abortControllerRef.current;
    if (!controller || controller.signal.aborted) return;

    const nextPage = currentPageRef.current + 1;
    loadPage(nextPage, false, requestSeqRef.current, controller.signal);
  }, [loadPage]);

  // 瀑布流触底监听（IntersectionObserver + 滚动兜底双保险）
  useEffect(() => {
    if (loading || !hasMore) return;

    const sentinel = loadingRef.current;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          triggerLoadMore();
        }
      },
      { rootMargin: '400px 0px', threshold: 0 }
    );

    if (sentinel) {
      observer.observe(sentinel);
    }

    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const scrollBottom = window.innerHeight + window.scrollY;
        const docHeight = document.documentElement.scrollHeight;
        if (scrollBottom >= docHeight - 500) {
          triggerLoadMore();
        }
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [loading, hasMore, items.length, triggerLoadMore]);

  const switchMediaType = (nextType: 'movie' | 'tv') => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('type', nextType);
    params.set('tag', '热门');
    params.set('title', nextType === 'movie' ? '探索电影' : '探索剧集');
    router.push(`/douban?${params.toString()}`);
  };

  const skeletonData = Array.from({ length: 20 }, (_, idx) => idx);

  return (
    <PageLayout activePath='/douban'>
      <div className='max-w-[1440px] mx-auto px-4 sm:px-8 py-4 sm:py-6'>
        {/* 头部标题与引擎/频道切换 */}
        <div className='flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6'>
          <div>
            <h1 className='text-2xl sm:text-3xl font-bold tracking-tight text-gray-900 dark:text-white'>
              {isTop250
                ? '经典高分榜 Top 250'
                : type === 'movie'
                ? '探索电影片库'
                : '探索剧集片库'}
            </h1>
            <p className='text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-1'>
              按年代、国家/地区、类型与 IMDb / 豆瓣评分自由组合检索
            </p>
          </div>

          {!isTop250 && (
            <div className='flex flex-wrap items-center gap-2'>
              {/* 电影 / 剧集切换 */}
              <div className='inline-flex p-1 rounded-full apple-glass'>
                <button
                  onClick={() => switchMediaType('movie')}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-all ${
                    type === 'movie'
                      ? 'bg-gray-900 text-white dark:bg-white dark:text-black shadow-sm'
                      : 'text-gray-600 dark:text-gray-300'
                  }`}
                >
                  <Film className='w-3.5 h-3.5' />
                  <span>电影</span>
                </button>
                <button
                  onClick={() => switchMediaType('tv')}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-all ${
                    type === 'tv'
                      ? 'bg-gray-900 text-white dark:bg-white dark:text-black shadow-sm'
                      : 'text-gray-600 dark:text-gray-300'
                  }`}
                >
                  <Tv className='w-3.5 h-3.5' />
                  <span>剧集</span>
                </button>
              </div>

              {/* 数据引擎切换 */}
              {tmdbAvailable && (
                <div className='inline-flex p-1 rounded-full apple-glass'>
                  <button
                    onClick={() => setEngine('tmdb')}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                      engine === 'tmdb'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-gray-600 dark:text-gray-300'
                    }`}
                  >
                    <Globe className='w-3.5 h-3.5' />
                    <span>TMDB 全球库</span>
                  </button>
                  <button
                    onClick={() => setEngine('douban')}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                      engine === 'douban'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-gray-600 dark:text-gray-300'
                    }`}
                  >
                    <Sparkles className='w-3.5 h-3.5' />
                    <span>豆瓣片单</span>
                  </button>
                </div>
              )}

              <button
                onClick={() => setFilterExpanded(!filterExpanded)}
                className='inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full apple-glass text-xs font-medium text-gray-700 dark:text-gray-200 hover:opacity-80'
              >
                <Filter className='w-3.5 h-3.5' />
                <span>{filterExpanded ? '收起筛选' : '展开筛选'}</span>
              </button>
            </div>
          )}
        </div>

        {/* 豆瓣专属快捷频道 */}
        {!isTop250 && engine === 'douban' && (
          <div className='mb-4 flex flex-wrap items-center gap-2'>
            <span className='text-xs text-gray-500 dark:text-gray-400 mr-1'>
              豆瓣专题:
            </span>
            {DOUBAN_QUICK_TAGS.map((qt) => {
              const active = type === qt.type && tag === qt.tag;
              return (
                <button
                  key={qt.label}
                  onClick={() =>
                    router.push(
                      `/douban?type=${qt.type}&tag=${encodeURIComponent(
                        qt.tag
                      )}&title=${encodeURIComponent(qt.label)}`
                    )
                  }
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                    active
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'apple-glass text-gray-600 dark:text-gray-300 hover:bg-black/5 dark:hover:bg-white/10'
                  }`}
                >
                  {qt.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Apple 磨砂玻璃精细筛选矩阵 */}
        {!isTop250 && filterExpanded && (
          <div className='mb-8 p-4 sm:p-5 rounded-2xl apple-glass space-y-3.5 shadow-sm'>
            <div className='flex items-center justify-between'>
              <div className='flex items-center gap-2 text-xs sm:text-sm font-semibold text-gray-800 dark:text-gray-200'>
                <Filter className='w-4 h-4 text-blue-500' />
                <span>多维精细筛片</span>
              </div>
              {hasActiveFilters && (
                <button
                  onClick={handleResetFilters}
                  className='inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline'
                >
                  <RotateCcw className='w-3.5 h-3.5' />
                  <span>重置筛选</span>
                </button>
              )}
            </div>

            {/* 排序 */}
            <div className='flex items-start gap-3'>
              <span className='text-xs font-medium text-gray-500 dark:text-gray-400 w-12 flex-shrink-0 pt-1.5'>
                排序
              </span>
              <div className='flex flex-wrap gap-1.5'>
                {SORT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => setSelectedSort(opt.value)}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                      selectedSort === opt.value
                        ? 'bg-gray-900 text-white dark:bg-white dark:text-black shadow-sm'
                        : 'text-gray-600 dark:text-gray-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.1]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 类型 */}
            <div className='flex items-start gap-3'>
              <span className='text-xs font-medium text-gray-500 dark:text-gray-400 w-12 flex-shrink-0 pt-1.5'>
                类型
              </span>
              <div className='flex flex-wrap gap-1.5'>
                {GENRE_OPTIONS.map((genre) => (
                  <button
                    key={genre}
                    onClick={() => setSelectedGenre(genre)}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                      selectedGenre === genre
                        ? 'bg-gray-900 text-white dark:bg-white dark:text-black shadow-sm'
                        : 'text-gray-600 dark:text-gray-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.1]'
                    }`}
                  >
                    {genre}
                  </button>
                ))}
              </div>
            </div>

            {/* 国家/地区 */}
            <div className='flex items-start gap-3'>
              <span className='text-xs font-medium text-gray-500 dark:text-gray-400 w-12 flex-shrink-0 pt-1.5'>
                地区
              </span>
              <div className='flex flex-wrap gap-1.5'>
                {REGION_OPTIONS.map((region) => (
                  <button
                    key={region}
                    onClick={() => setSelectedRegion(region)}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                      selectedRegion === region
                        ? 'bg-gray-900 text-white dark:bg-white dark:text-black shadow-sm'
                        : 'text-gray-600 dark:text-gray-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.1]'
                    }`}
                  >
                    {region}
                  </button>
                ))}
              </div>
            </div>

            {/* 年代 */}
            <div className='flex items-start gap-3'>
              <span className='text-xs font-medium text-gray-500 dark:text-gray-400 w-12 flex-shrink-0 pt-1.5'>
                年代
              </span>
              <div className='flex flex-wrap gap-1.5'>
                {YEAR_OPTIONS.map((opt) => (
                  <button
                    key={opt.label}
                    onClick={() => setSelectedYear(opt.value)}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                      selectedYear === opt.value
                        ? 'bg-gray-900 text-white dark:bg-white dark:text-black shadow-sm'
                        : 'text-gray-600 dark:text-gray-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.1]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 最低评分 */}
            <div className='flex items-start gap-3'>
              <span className='text-xs font-medium text-gray-500 dark:text-gray-400 w-12 flex-shrink-0 pt-1.5'>
                评分
              </span>
              <div className='flex flex-wrap gap-1.5'>
                {MIN_RATING_OPTIONS.map((opt) => (
                  <button
                    key={opt.label}
                    onClick={() => setSelectedMinRating(opt.value)}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                      selectedMinRating === opt.value
                        ? 'bg-gray-900 text-white dark:bg-white dark:text-black shadow-sm'
                        : 'text-gray-600 dark:text-gray-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.1]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 内容网格 */}
        {error ? (
          <div className='flex flex-col items-center justify-center py-20 gap-3'>
            <p className='text-sm text-red-500'>{error}</p>
            <button
              onClick={() => window.location.reload()}
              className='px-4 py-2 rounded-full apple-glass text-xs font-medium'
            >
              重新加载
            </button>
          </div>
        ) : (
          <>
            <div className='grid grid-cols-3 sm:grid-cols-[repeat(auto-fill,_minmax(10.5rem,_1fr))] gap-4 sm:gap-6'>
              {loading
                ? skeletonData.map((idx) => <DoubanCardSkeleton key={idx} />)
                : items.map((item, idx) => (
                    <div key={`${item.id}-${idx}`} className='w-full'>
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

            {!loading && items.length === 0 && (
              <div className='text-center py-20 text-sm text-gray-500 dark:text-gray-400'>
                没有找到符合当前筛选条件的影片，尝试放宽年代或评分条件
              </div>
            )}

            {!loading && items.length > 0 && (
              <div ref={loadingRef} className='flex justify-center py-10'>
                {isLoadingMore ? (
                  <div className='flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400'>
                    <div className='w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin' />
                    <span>正在加载更多影片...</span>
                  </div>
                ) : hasMore ? (
                  <button
                    onClick={triggerLoadMore}
                    className='px-5 py-2 rounded-full apple-glass text-xs font-medium text-gray-600 dark:text-gray-300 hover:opacity-80 transition-opacity'
                  >
                    加载更多影片
                  </button>
                ) : (
                  <span className='text-xs text-gray-400 dark:text-gray-500'>
                    已展示全部符合条件的内容
                  </span>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </PageLayout>
  );
}

export default function DoubanPage() {
  return (
    <Suspense>
      <DoubanPageClient />
    </Suspense>
  );
}

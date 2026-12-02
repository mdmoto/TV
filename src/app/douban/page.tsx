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
  const [currentPage, setCurrentPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [filterExpanded, setFilterExpanded] = useState(true);
  const loadingRef = useRef<HTMLDivElement>(null);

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

  // 若进入豆瓣特定榜单（Top250、美剧、韩剧、日剧、综艺等），默认切到豆瓣引擎
  useEffect(() => {
    if (isTop250 || (tag !== '热门' && tag !== '')) {
      setEngine('douban');
    }
  }, [isTop250, tag]);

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

  const fetchList = useCallback(
    async (page: number, isInitial: boolean, signal: AbortSignal) => {
      try {
        if (isInitial) {
          setLoading(true);
          setError(null);
        } else {
          setIsLoadingMore(true);
        }

        const genresParam = selectedGenre === '全部' ? '' : selectedGenre;
        const regionParam = selectedRegion === '全部' ? '' : selectedRegion;
        let fetchedList: DoubanItem[] = [];
        let more = false;

        // 当非 Top250 且用户选择 TMDB 引擎时，走 TMDB Discover 高级筛选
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

          if (tmdbRes.configured) {
            setTmdbAvailable(true);
            fetchedList = tmdbRes.list;
            more = fetchedList.length >= 18;
          } else {
            // 未配置 TMDB Key，自动切换为豆瓣双接口
            setTmdbAvailable(false);
            setEngine('douban');
          }
        }

        // 若使用豆瓣引擎或上面未拿到数据且未配置 TMDB
        if (
          isTop250 ||
          engine === 'douban' ||
          (!tmdbAvailable && fetchedList.length === 0)
        ) {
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

          if (doubanRes.code === 200) {
            fetchedList = doubanRes.list;
            if (selectedMinRating) {
              const minNum = Number.parseFloat(selectedMinRating);
              fetchedList = fetchedList.filter(
                (i) => getDoubanScore(i) >= minNum
              );
            }
            more = doubanRes.list.length === 25;
          } else {
            throw new Error(doubanRes.message || '获取片库数据失败');
          }
        }

        const applySorting = (list: DoubanItem[]) =>
          sortDoubanItems(list, activeFiltersRef.current.sort);

        if (isInitial) {
          setItems(applySorting(fetchedList));
        } else {
          setItems((prev) => applySorting([...prev, ...fetchedList]));
        }
        setHasMore(more);

        // 后台非阻塞补充 IMDb 真实评分
        if (fetchedList.length > 0) {
          fetchImdbRatingsClient(
            fetchedList,
            (ratings) => {
              setItems((current) =>
                applySorting(applyImdbRatings(current, ratings))
              );
            },
            signal
          );
        }
      } catch (err) {
        if (!signal.aborted) {
          setError(err instanceof Error ? err.message : '获取片库数据失败');
        }
      } finally {
        if (!signal.aborted) {
          if (isInitial) {
            setLoading(false);
          } else {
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
      tmdbAvailable,
      selectedSort,
      selectedGenre,
      selectedRegion,
      selectedYear,
      selectedMinRating,
    ]
  );

  // 条件变化时重置并请求首页
  useEffect(() => {
    const controller = new AbortController();
    setItems([]);
    setCurrentPage(0);
    setHasMore(true);
    setError(null);
    fetchList(0, true, controller.signal);
    return () => controller.abort();
  }, [fetchList]);

  // 滚动加载下一页
  useEffect(() => {
    if (currentPage === 0) return;
    const controller = new AbortController();
    fetchList(currentPage, false, controller.signal);
    return () => controller.abort();
  }, [currentPage, fetchList]);

  // IntersectionObserver
  useEffect(() => {
    if (!hasMore || isLoadingMore || loading || !loadingRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !isLoadingMore) {
          setCurrentPage((prev) => prev + 1);
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(loadingRef.current);
    return () => observer.disconnect();
  }, [hasMore, isLoadingMore, loading]);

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

            {hasMore && !loading && (
              <div ref={loadingRef} className='flex justify-center py-10'>
                {isLoadingMore && (
                  <div className='flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400'>
                    <div className='w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin' />
                    <span>正在加载更多影片...</span>
                  </div>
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

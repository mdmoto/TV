'use client';

import { Filter, RotateCcw } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';

import { getDoubanData } from '@/lib/douban.client';
import { fetchImdbRatingsClient } from '@/lib/imdb';
import { DoubanItem } from '@/lib/types';

import DoubanCardSkeleton from '@/components/DoubanCardSkeleton';
import PageLayout from '@/components/PageLayout';
import VideoCard from '@/components/VideoCard';

const SORT_OPTIONS = [
  { label: '近期热门', value: 'U' },
  { label: '最新上映', value: 'R' },
  { label: '豆瓣高分', value: 'S_DOUBAN' },
  { label: 'IMDb高分', value: 'S_IMDB' },
  { label: '标记最多', value: 'T' },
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
  { label: '更早', value: '1900,1989' },
];

function DoubanPageClient() {
  const searchParams = useSearchParams();
  const [doubanData, setDoubanData] = useState<DoubanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const loadingRef = useRef<HTMLDivElement>(null);

  // 筛选状态
  const [selectedSort, setSelectedSort] = useState('U');
  const [selectedGenre, setSelectedGenre] = useState('全部');
  const [selectedRegion, setSelectedRegion] = useState('全部');
  const [selectedYear, setSelectedYear] = useState('');

  const type = searchParams.get('type') || 'movie';
  const tag = searchParams.get('tag') || '热门';

  const isTop250 = tag === 'top250';
  const showFilter = !isTop250;

  // 重置筛选
  const handleResetFilters = () => {
    setSelectedSort('U');
    setSelectedGenre('全部');
    setSelectedRegion('全部');
    setSelectedYear('');
  };

  const hasActiveFilters =
    selectedSort !== 'U' ||
    selectedGenre !== '全部' ||
    selectedRegion !== '全部' ||
    selectedYear !== '';

  // 生成骨架屏数据
  const skeletonData = Array.from({ length: 25 }, (_, index) => index);

  const fetchData = useCallback(
    async (page: number, isInitial = false) => {
      try {
        if (isInitial) {
          setLoading(true);
          setError(null);
        } else {
          setIsLoadingMore(true);
        }

        const genresParam = selectedGenre === '全部' ? '' : selectedGenre;
        const regionParam = selectedRegion === '全部' ? '' : selectedRegion;

        const data = await getDoubanData({
          type: type as 'tv' | 'movie',
          tag,
          pageSize: 25,
          pageStart: page * 25,
          sort: selectedSort,
          genres: genresParam,
          countries: regionParam,
          year_range: selectedYear,
        });

        if (data.code === 200) {
          const rawList = data.list;
          if (isInitial) {
            setDoubanData(rawList);
          } else {
            setDoubanData((prev) => [...prev, ...rawList]);
          }
          setHasMore(rawList.length === 25);

          // 客户端后台静默补充 IMDb 评分，不阻断主列表渲染
          fetchImdbRatingsClient(rawList).then((ratings) => {
            if (!ratings || Object.keys(ratings).length === 0) return;
            setDoubanData((current) => {
              const updated = current.map((item) => {
                const info = ratings[item.title] || ratings[`${item.title}_`];
                if (info && info.imdbRating && info.imdbRating !== '暂无评分') {
                  return {
                    ...item,
                    imdb_rate: info.imdbRating,
                    imdb_id: info.imdbID,
                  };
                }
                return item;
              });

              if (selectedSort === 'S_IMDB') {
                return [...updated].sort((a, b) => {
                  const scoreA =
                    a.imdb_rate && a.imdb_rate !== '暂无评分'
                      ? parseFloat(a.imdb_rate)
                      : 0;
                  const scoreB =
                    b.imdb_rate && b.imdb_rate !== '暂无评分'
                      ? parseFloat(b.imdb_rate)
                      : 0;
                  return scoreB - scoreA;
                });
              }

              return updated;
            });
          });
        } else {
          throw new Error(data.message || '获取数据失败');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : '获取豆瓣数据失败');
      } finally {
        if (isInitial) {
          setLoading(false);
        } else {
          setIsLoadingMore(false);
        }
      }
    },
    [type, tag, selectedSort, selectedGenre, selectedRegion, selectedYear]
  );

  // 当筛选条件或路由改变时重置并重新拉取
  useEffect(() => {
    if (!type || !tag) {
      setError('缺少必要参数: type 或 tag');
      setLoading(false);
      return;
    }

    setDoubanData([]);
    setCurrentPage(0);
    setHasMore(true);
    setError(null);

    fetchData(0, true);
  }, [
    type,
    tag,
    selectedSort,
    selectedGenre,
    selectedRegion,
    selectedYear,
    fetchData,
  ]);

  // 处理滚动加载更多
  useEffect(() => {
    if (currentPage > 0) {
      fetchData(currentPage, false);
    }
  }, [currentPage, fetchData]);

  // 设置滚动监听
  useEffect(() => {
    if (!hasMore || isLoadingMore || loading) {
      return;
    }

    if (!loadingRef.current) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !isLoadingMore) {
          setCurrentPage((prev) => prev + 1);
        }
      },
      { threshold: 0.1 }
    );

    observer.observe(loadingRef.current);
    observerRef.current = observer;

    return () => {
      if (observerRef.current) {
        observerRef.current.disconnect();
      }
    };
  }, [hasMore, isLoadingMore, loading]);

  const getPageTitle = () => {
    const titleParam = searchParams.get('title');
    if (titleParam) {
      return titleParam;
    }

    if (!type || !tag) return '豆瓣内容';

    const typeText = type === 'movie' ? '电影' : '电视剧';
    const tagText = tag === 'top250' ? 'Top250' : tag;

    return `${typeText} - ${tagText}`;
  };

  const getActivePath = () => {
    const params = new URLSearchParams();
    if (type) params.set('type', type);
    if (tag) params.set('tag', tag);
    const titleParam = searchParams.get('title');
    if (titleParam) params.set('title', titleParam);

    const queryString = params.toString();
    return `/douban${queryString ? `?${queryString}` : ''}`;
  };

  return (
    <PageLayout activePath={getActivePath()}>
      <div className='px-4 sm:px-10 py-4 sm:py-8 overflow-visible'>
        {/* 页面标题 */}
        <div className='mb-6 flex flex-col md:flex-row md:items-end justify-between gap-4'>
          <div>
            <h1 className='text-3xl font-bold text-gray-800 mb-2 dark:text-gray-200'>
              {getPageTitle()}
            </h1>
            <p className='text-gray-600 dark:text-gray-400'>
              来自豆瓣的精选内容 · 热门与多维筛选
            </p>
          </div>

          {showFilter && hasActiveFilters && (
            <button
              onClick={handleResetFilters}
              className='inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-500 dark:text-red-400 bg-red-50 dark:bg-red-950/40 rounded-full border border-red-200 dark:border-red-900/50 hover:bg-red-100 dark:hover:bg-red-900/60 transition-colors w-fit'
            >
              <RotateCcw className='w-3.5 h-3.5' />
              清空全部筛选
            </button>
          )}
        </div>

        {/* 筛选面板 */}
        {showFilter && (
          <div className='mb-8 p-4 sm:p-5 rounded-2xl bg-white/70 dark:bg-gray-900/70 backdrop-blur-md border border-gray-200/80 dark:border-gray-800/80 shadow-sm space-y-3.5'>
            {/* 排序筛选 */}
            <div className='flex items-start text-sm'>
              <span className='text-gray-500 dark:text-gray-400 font-medium w-14 shrink-0 pt-1 flex items-center gap-1'>
                <Filter className='w-3.5 h-3.5' /> 排序
              </span>
              <div className='flex flex-wrap gap-1.5'>
                {SORT_OPTIONS.map((item) => (
                  <button
                    key={item.value}
                    onClick={() => setSelectedSort(item.value)}
                    className={`px-3 py-1 text-xs rounded-lg font-medium transition-all ${
                      selectedSort === item.value
                        ? 'bg-green-600 text-white shadow-sm shadow-green-600/30'
                        : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 类型筛选 */}
            <div className='flex items-start text-sm'>
              <span className='text-gray-500 dark:text-gray-400 font-medium w-14 shrink-0 pt-1'>
                类型
              </span>
              <div className='flex flex-wrap gap-1.5'>
                {GENRE_OPTIONS.map((genre) => (
                  <button
                    key={genre}
                    onClick={() => setSelectedGenre(genre)}
                    className={`px-3 py-1 text-xs rounded-lg font-medium transition-all ${
                      selectedGenre === genre
                        ? 'bg-green-600 text-white shadow-sm shadow-green-600/30'
                        : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                    }`}
                  >
                    {genre}
                  </button>
                ))}
              </div>
            </div>

            {/* 地区筛选 */}
            <div className='flex items-start text-sm'>
              <span className='text-gray-500 dark:text-gray-400 font-medium w-14 shrink-0 pt-1'>
                地区
              </span>
              <div className='flex flex-wrap gap-1.5'>
                {REGION_OPTIONS.map((region) => (
                  <button
                    key={region}
                    onClick={() => setSelectedRegion(region)}
                    className={`px-3 py-1 text-xs rounded-lg font-medium transition-all ${
                      selectedRegion === region
                        ? 'bg-green-600 text-white shadow-sm shadow-green-600/30'
                        : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                    }`}
                  >
                    {region}
                  </button>
                ))}
              </div>
            </div>

            {/* 年份筛选 */}
            <div className='flex items-start text-sm'>
              <span className='text-gray-500 dark:text-gray-400 font-medium w-14 shrink-0 pt-1'>
                年代
              </span>
              <div className='flex flex-wrap gap-1.5'>
                {YEAR_OPTIONS.map((yearItem) => (
                  <button
                    key={yearItem.label}
                    onClick={() => setSelectedYear(yearItem.value)}
                    className={`px-3 py-1 text-xs rounded-lg font-medium transition-all ${
                      selectedYear === yearItem.value
                        ? 'bg-green-600 text-white shadow-sm shadow-green-600/30'
                        : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                    }`}
                  >
                    {yearItem.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 内容展示区域 */}
        <div className='max-w-[95%] mx-auto mt-4 overflow-visible'>
          {error ? (
            <div className='flex justify-center items-center h-40'>
              <div className='text-red-500 text-center'>
                <div className='text-lg font-semibold mb-2'>加载失败</div>
                <div className='text-sm'>{error}</div>
              </div>
            </div>
          ) : (
            <>
              {/* 内容网格 */}
              <div className='grid grid-cols-3 gap-x-2 gap-y-12 px-0 sm:px-2 sm:grid-cols-[repeat(auto-fit,minmax(160px,1fr))] sm:gap-x-8 sm:gap-y-20'>
                {loading
                  ? skeletonData.map((index) => (
                      <DoubanCardSkeleton key={index} />
                    ))
                  : doubanData.map((item, index) => (
                      <div key={`${item.id}-${index}`} className='w-full'>
                        <VideoCard
                          from='douban'
                          title={item.title}
                          poster={item.poster}
                          douban_id={item.id}
                          rate={item.rate}
                          imdb_rate={item.imdb_rate}
                        />
                      </div>
                    ))}
              </div>

              {/* 加载更多指示器 */}
              {hasMore && !loading && (
                <div
                  ref={(el) => {
                    if (el && el.offsetParent !== null) {
                      (
                        loadingRef as React.MutableRefObject<HTMLDivElement | null>
                      ).current = el;
                    }
                  }}
                  className='flex justify-center mt-12 py-8'
                >
                  {isLoadingMore && (
                    <div className='flex items-center gap-2'>
                      <div className='animate-spin rounded-full h-6 w-6 border-b-2 border-green-500'></div>
                      <span className='text-gray-600 dark:text-gray-400 text-sm'>
                        正在加载更多...
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* 没有更多数据提示 */}
              {!hasMore && doubanData.length > 0 && (
                <div className='text-center text-gray-500 py-8 text-sm'>
                  已加载全部内容
                </div>
              )}

              {/* 空状态 */}
              {!loading && doubanData.length === 0 && !error && (
                <div className='text-center text-gray-500 py-16 text-base'>
                  暂无匹配的影视内容，请尝试调整筛选条件
                </div>
              )}
            </>
          )}
        </div>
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

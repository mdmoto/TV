/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps, no-console */

'use client';

import { ChevronRight, Compass } from 'lucide-react';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';

import {
  clearAllFavorites,
  getAllFavorites,
  getAllPlayRecords,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import { getDoubanData } from '@/lib/douban.client';
import { applyImdbRatings, fetchImdbRatingsClient } from '@/lib/imdb.client';
import {
  fetchTmdbDiscoverClient,
  fetchTmdbTrendingClient,
} from '@/lib/tmdb.client';
import { DoubanItem } from '@/lib/types';

import CapsuleSwitch from '@/components/CapsuleSwitch';
import ContinueWatching from '@/components/ContinueWatching';
import HeroBanner from '@/components/HeroBanner';
import PageLayout from '@/components/PageLayout';
import ScrollableRow from '@/components/ScrollableRow';
import { useSite } from '@/components/SiteProvider';
import VideoCard from '@/components/VideoCard';

function HomeClient() {
  const [activeTab, setActiveTab] = useState<'home' | 'favorites'>('home');
  const [heroItems, setHeroItems] = useState<DoubanItem[]>([]);
  const [hotMovies, setHotMovies] = useState<DoubanItem[]>([]);
  const [hotTvShows, setHotTvShows] = useState<DoubanItem[]>([]);
  const [topRatedMovies, setTopRatedMovies] = useState<DoubanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const { announcement } = useSite();

  const [showAnnouncement, setShowAnnouncement] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && announcement) {
      const hasSeenAnnouncement = localStorage.getItem('hasSeenAnnouncement');
      if (hasSeenAnnouncement !== announcement) {
        setShowAnnouncement(true);
      } else {
        setShowAnnouncement(Boolean(!hasSeenAnnouncement && announcement));
      }
    }
  }, [announcement]);

  type FavoriteItem = {
    id: string;
    source: string;
    title: string;
    poster: string;
    episodes: number;
    source_name: string;
    currentEpisode?: number;
    search_title?: string;
  };

  const [favoriteItems, setFavoriteItems] = useState<FavoriteItem[]>([]);

  useEffect(() => {
    const controller = new AbortController();

    const loadHomeFeeds = async () => {
      try {
        setLoading(true);

        // 优先尝试 TMDB 引擎获取高画质巨幕剧照与榜单
        const [trendingRes, tmdbMoviesRes, tmdbTvRes, tmdbTopRes] =
          await Promise.allSettled([
            fetchTmdbTrendingClient('all', 1, controller.signal),
            fetchTmdbDiscoverClient(
              { type: 'movie', sort: 'U', page: 1 },
              controller.signal
            ),
            fetchTmdbDiscoverClient(
              { type: 'tv', sort: 'U', page: 1 },
              controller.signal
            ),
            fetchTmdbDiscoverClient(
              { type: 'movie', sort: 'S_IMDB', min_rating: '7.5', page: 1 },
              controller.signal
            ),
          ]);

        const tmdbConfigured =
          trendingRes.status === 'fulfilled' && trendingRes.value.configured;

        if (tmdbConfigured && trendingRes.value.list.length > 0) {
          const heroList = trendingRes.value.list.filter((i) => i.backdrop);
          const moviesList =
            tmdbMoviesRes.status === 'fulfilled' &&
            tmdbMoviesRes.value.list.length > 0
              ? tmdbMoviesRes.value.list
              : trendingRes.value.list.filter((i) => i.media_type === 'movie');
          const tvList =
            tmdbTvRes.status === 'fulfilled' && tmdbTvRes.value.list.length > 0
              ? tmdbTvRes.value.list
              : trendingRes.value.list.filter((i) => i.media_type === 'tv');
          const topList =
            tmdbTopRes.status === 'fulfilled' ? tmdbTopRes.value.list : [];

          setHeroItems(heroList.length > 0 ? heroList : moviesList);
          setHotMovies(moviesList);
          setHotTvShows(tvList);
          setTopRatedMovies(topList);

          // 异步后台补充 IMDb 评分
          if (heroList.length > 0) {
            fetchImdbRatingsClient(
              heroList.slice(0, 6),
              (ratings) =>
                setHeroItems((curr) => applyImdbRatings(curr, ratings)),
              controller.signal
            );
          }
          if (moviesList.length > 0) {
            fetchImdbRatingsClient(
              moviesList,
              (ratings) =>
                setHotMovies((curr) => applyImdbRatings(curr, ratings)),
              controller.signal
            );
          }
          if (tvList.length > 0) {
            fetchImdbRatingsClient(
              tvList,
              (ratings) =>
                setHotTvShows((curr) => applyImdbRatings(curr, ratings)),
              controller.signal
            );
          }
          if (topList.length > 0) {
            fetchImdbRatingsClient(
              topList,
              (ratings) =>
                setTopRatedMovies((curr) => applyImdbRatings(curr, ratings)),
              controller.signal
            );
          }
          return;
        }

        // 无 TMDB Key 或请求未配置时，平滑回退到豆瓣双接口引擎
        const [moviesResult, tvShowsResult, topResult] =
          await Promise.allSettled([
            getDoubanData({ type: 'movie', tag: '热门' }),
            getDoubanData({ type: 'tv', tag: '热门' }),
            getDoubanData({ type: 'movie', tag: '热门', sort: 'S_DOUBAN' }),
          ]);

        if (
          moviesResult.status === 'fulfilled' &&
          moviesResult.value.code === 200
        ) {
          const moviesData = moviesResult.value;
          setHeroItems(moviesData.list.slice(0, 6));
          setHotMovies(moviesData.list);
          fetchImdbRatingsClient(
            moviesData.list,
            (ratings) => {
              setHotMovies((current) => applyImdbRatings(current, ratings));
              setHeroItems((current) => applyImdbRatings(current, ratings));
            },
            controller.signal
          );
        }

        if (
          tvShowsResult.status === 'fulfilled' &&
          tvShowsResult.value.code === 200
        ) {
          const tvShowsData = tvShowsResult.value;
          setHotTvShows(tvShowsData.list);
          fetchImdbRatingsClient(
            tvShowsData.list,
            (ratings) =>
              setHotTvShows((current) => applyImdbRatings(current, ratings)),
            controller.signal
          );
        }

        if (topResult.status === 'fulfilled' && topResult.value.code === 200) {
          setTopRatedMovies(topResult.value.list);
          fetchImdbRatingsClient(
            topResult.value.list,
            (ratings) =>
              setTopRatedMovies((current) =>
                applyImdbRatings(current, ratings)
              ),
            controller.signal
          );
        }
      } catch (error) {
        console.error('获取片库数据失败:', error);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    loadHomeFeeds();
    return () => controller.abort();
  }, []);

  const updateFavoriteItems = async (allFavorites: Record<string, any>) => {
    const allPlayRecords = await getAllPlayRecords();

    const sorted = Object.entries(allFavorites)
      .sort(([, a], [, b]) => b.save_time - a.save_time)
      .map(([key, fav]) => {
        const plusIndex = key.indexOf('+');
        const source = key.slice(0, plusIndex);
        const id = key.slice(plusIndex + 1);

        const playRecord = allPlayRecords[key];
        const currentEpisode = playRecord?.index;

        return {
          id,
          source,
          title: fav.title,
          year: fav.year,
          poster: fav.cover,
          episodes: fav.total_episodes,
          source_name: fav.source_name,
          currentEpisode,
          search_title: fav?.search_title,
        } as FavoriteItem;
      });
    setFavoriteItems(sorted);
  };

  useEffect(() => {
    if (activeTab !== 'favorites') return;

    const loadFavorites = async () => {
      const allFavorites = await getAllFavorites();
      await updateFavoriteItems(allFavorites);
    };

    loadFavorites();

    const unsubscribe = subscribeToDataUpdates(
      'favoritesUpdated',
      (newFavorites: Record<string, any>) => {
        updateFavoriteItems(newFavorites);
      }
    );

    return unsubscribe;
  }, [activeTab]);

  const handleCloseAnnouncement = (text: string) => {
    setShowAnnouncement(false);
    localStorage.setItem('hasSeenAnnouncement', text);
  };

  const renderSkeletonRow = () =>
    Array.from({ length: 8 }).map((_, index) => (
      <div key={index} className='min-w-[116px] w-28 sm:min-w-[170px] sm:w-44'>
        <div className='relative aspect-[2/3] w-full overflow-hidden rounded-2xl bg-gray-200 animate-pulse dark:bg-white/[0.06]' />
        <div className='mt-2.5 h-4 w-3/4 bg-gray-200 rounded animate-pulse dark:bg-white/[0.06]' />
      </div>
    ));

  return (
    <PageLayout activePath='/'>
      {/* 顶部 Apple TV+ 巨幕 Hero */}
      {activeTab === 'home' && (
        <HeroBanner items={heroItems} loading={loading} />
      )}

      <div
        className={`max-w-[1440px] mx-auto px-4 sm:px-10 ${
          activeTab === 'home' ? '-mt-4 relative z-20' : 'pt-20'
        }`}
      >
        {/* 顶部轻量切换栏 + 快速探索入口 */}
        <div className='mb-8 flex flex-wrap items-center justify-between gap-4'>
          <CapsuleSwitch
            options={[
              { label: '精选首页', value: 'home' },
              { label: '我的收藏', value: 'favorites' },
            ]}
            active={activeTab}
            onChange={(value) => setActiveTab(value as 'home' | 'favorites')}
          />

          <Link
            href='/douban?type=movie&tag=热门&title=探索电影'
            className='inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full apple-glass text-xs font-medium text-gray-800 dark:text-gray-200 hover:scale-[1.03] transition-transform'
          >
            <Compass className='w-3.5 h-3.5 text-blue-500' />
            <span>按年代 / 国家 / 类型筛选</span>
            <ChevronRight className='w-3.5 h-3.5' />
          </Link>
        </div>

        {activeTab === 'favorites' ? (
          <section className='mb-10'>
            <div className='mb-5 flex items-center justify-between'>
              <h2 className='text-xl font-semibold tracking-tight text-gray-900 dark:text-white'>
                我的收藏
              </h2>
              {favoriteItems.length > 0 && (
                <button
                  className='text-xs px-3 py-1.5 rounded-full apple-glass text-gray-600 hover:text-red-500 dark:text-gray-300 transition-colors'
                  onClick={async () => {
                    await clearAllFavorites();
                    setFavoriteItems([]);
                  }}
                >
                  清空收藏
                </button>
              )}
            </div>
            <div className='grid grid-cols-3 sm:grid-cols-[repeat(auto-fill,_minmax(10.5rem,_1fr))] gap-4 sm:gap-6'>
              {favoriteItems.map((item) => (
                <div key={item.id + item.source} className='w-full'>
                  <VideoCard
                    query={item.search_title}
                    {...item}
                    from='favorite'
                  />
                </div>
              ))}
              {favoriteItems.length === 0 && (
                <div className='col-span-full text-center text-gray-500 py-16 dark:text-gray-400 text-sm'>
                  暂无收藏内容，浏览影片时点击收藏即可同步到这里
                </div>
              )}
            </div>
          </section>
        ) : (
          <div className='space-y-10'>
            {/* 继续观看 */}
            <ContinueWatching />

            {/* 精选热门电影 */}
            <section>
              <div className='mb-4 flex items-center justify-between'>
                <h2 className='text-lg sm:text-xl font-semibold tracking-tight text-gray-900 dark:text-white'>
                  近期热门电影
                </h2>
                <Link
                  href='/douban?type=movie&tag=热门&title=探索电影'
                  className='flex items-center text-xs sm:text-sm text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white transition-colors'
                >
                  全部筛选
                  <ChevronRight className='w-4 h-4 ml-0.5' />
                </Link>
              </div>
              <ScrollableRow>
                {loading
                  ? renderSkeletonRow()
                  : hotMovies.map((movie, index) => (
                      <div
                        key={`${movie.id}-${index}`}
                        className='min-w-[116px] w-28 sm:min-w-[170px] sm:w-44'
                      >
                        <VideoCard
                          from='douban'
                          title={movie.title}
                          original_title={movie.original_title}
                          poster={movie.poster}
                          douban_id={movie.id}
                          tmdb_id={movie.tmdb_id}
                          media_type={movie.media_type}
                          year={movie.year}
                          rate={movie.rate}
                          imdb_rate={movie.imdb_rate}
                        />
                      </div>
                    ))}
              </ScrollableRow>
            </section>

            {/* 热门剧集 */}
            <section>
              <div className='mb-4 flex items-center justify-between'>
                <h2 className='text-lg sm:text-xl font-semibold tracking-tight text-gray-900 dark:text-white'>
                  热播精品剧集
                </h2>
                <Link
                  href='/douban?type=tv&tag=热门&title=探索剧集'
                  className='flex items-center text-xs sm:text-sm text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white transition-colors'
                >
                  全部筛选
                  <ChevronRight className='w-4 h-4 ml-0.5' />
                </Link>
              </div>
              <ScrollableRow>
                {loading
                  ? renderSkeletonRow()
                  : hotTvShows.map((show, index) => (
                      <div
                        key={`${show.id}-${index}`}
                        className='min-w-[116px] w-28 sm:min-w-[170px] sm:w-44'
                      >
                        <VideoCard
                          from='douban'
                          title={show.title}
                          original_title={show.original_title}
                          poster={show.poster}
                          douban_id={show.id}
                          tmdb_id={show.tmdb_id}
                          media_type={show.media_type}
                          year={show.year}
                          rate={show.rate}
                          imdb_rate={show.imdb_rate}
                        />
                      </div>
                    ))}
              </ScrollableRow>
            </section>

            {/* 高分口碑佳作 */}
            {topRatedMovies.length > 0 && (
              <section>
                <div className='mb-4 flex items-center justify-between'>
                  <h2 className='text-lg sm:text-xl font-semibold tracking-tight text-gray-900 dark:text-white'>
                    高分口碑佳作
                  </h2>
                  <Link
                    href='/douban?type=movie&tag=热门&sort=S_IMDB&title=高分佳作'
                    className='flex items-center text-xs sm:text-sm text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white transition-colors'
                  >
                    IMDb 高分榜
                    <ChevronRight className='w-4 h-4 ml-0.5' />
                  </Link>
                </div>
                <ScrollableRow>
                  {topRatedMovies.map((item, index) => (
                    <div
                      key={`${item.id}-${index}`}
                      className='min-w-[116px] w-28 sm:min-w-[170px] sm:w-44'
                    >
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
                </ScrollableRow>
              </section>
            )}
          </div>
        )}
      </div>

      {/* 公告弹窗 */}
      {announcement && showAnnouncement && (
        <div
          className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-md p-4'
          onClick={() => handleCloseAnnouncement(announcement)}
        >
          <div
            className='w-full max-w-md rounded-2xl apple-glass p-6 shadow-2xl'
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className='text-lg font-semibold text-gray-900 dark:text-white mb-3 text-center'>
              站点公告
            </h3>
            <p className='text-sm text-gray-600 dark:text-gray-300 leading-relaxed whitespace-pre-line mb-6'>
              {announcement}
            </p>
            <button
              onClick={() => handleCloseAnnouncement(announcement)}
              className='w-full rounded-full bg-gray-900 text-white dark:bg-white dark:text-black py-2.5 text-sm font-semibold hover:opacity-90 transition-opacity'
            >
              我知道了
            </button>
          </div>
        </div>
      )}
    </PageLayout>
  );
}

export default function Home() {
  return (
    <Suspense>
      <HomeClient />
    </Suspense>
  );
}

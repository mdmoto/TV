/* eslint-disable @typescript-eslint/no-explicit-any */

import { CheckCircle, Heart, Link, PlayCircleIcon } from 'lucide-react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import {
  deletePlayRecord,
  generateStorageKey,
  isFavorited,
  subscribeToDataUpdates,
  toggleFavorite,
} from '@/lib/db.client';
import { SearchResult } from '@/lib/types';
import { processImageUrl } from '@/lib/utils';

import { ImagePlaceholder } from '@/components/ImagePlaceholder';

interface VideoCardProps {
  id?: string;
  source?: string;
  title?: string;
  original_title?: string;
  query?: string;
  poster?: string;
  episodes?: number;
  source_name?: string;
  progress?: number;
  year?: string;
  from: 'playrecord' | 'favorite' | 'search' | 'douban';
  currentEpisode?: number;
  douban_id?: string;
  tmdb_id?: number;
  media_type?: 'movie' | 'tv';
  onDelete?: () => void;
  rate?: string;
  imdb_rate?: string;
  items?: SearchResult[];
}

export default function VideoCard({
  id,
  title = '',
  original_title,
  query = '',
  poster = '',
  episodes,
  source,
  source_name,
  progress = 0,
  year,
  from,
  currentEpisode,
  douban_id,
  tmdb_id,
  media_type,
  onDelete,
  rate,
  imdb_rate,
  items,
}: VideoCardProps) {
  const router = useRouter();
  const [favorited, setFavorited] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [imgError, setImgError] = useState(false);

  const isAggregate = from === 'search' && !!items?.length;

  const aggregateData = useMemo(() => {
    if (!isAggregate || !items) return null;
    const countMap = new Map<string | number, number>();
    const episodeCountMap = new Map<number, number>();
    items.forEach((item) => {
      if (item.douban_id && item.douban_id !== 0) {
        countMap.set(item.douban_id, (countMap.get(item.douban_id) || 0) + 1);
      }
      const len = item.episodes?.length || 0;
      if (len > 0) {
        episodeCountMap.set(len, (episodeCountMap.get(len) || 0) + 1);
      }
    });

    const getMostFrequent = <T extends string | number>(
      map: Map<T, number>
    ) => {
      let maxCount = 0;
      let result: T | undefined;
      map.forEach((cnt, key) => {
        if (cnt > maxCount) {
          maxCount = cnt;
          result = key;
        }
      });
      return result;
    };

    return {
      first: items[0],
      mostFrequentDoubanId: getMostFrequent(countMap),
      mostFrequentEpisodes: getMostFrequent(episodeCountMap) || 0,
    };
  }, [isAggregate, items]);

  const actualTitle = aggregateData?.first.title ?? title;
  const actualPoster = aggregateData?.first.poster ?? poster;
  const actualSource = aggregateData?.first.source ?? source;
  const actualId = aggregateData?.first.id ?? id;
  const actualDoubanId = String(
    aggregateData?.mostFrequentDoubanId ?? douban_id
  );
  const actualEpisodes = aggregateData?.mostFrequentEpisodes ?? episodes;
  const actualYear = aggregateData?.first.year ?? year;
  const actualQuery = query || '';
  const actualSearchType = isAggregate
    ? aggregateData?.first.episodes.length === 1
      ? 'movie'
      : 'tv'
    : '';

  useEffect(() => {
    setImgError(false);
    setIsLoading(false);
  }, [actualPoster]);

  // 获取收藏状态
  useEffect(() => {
    if (from === 'douban' || !actualSource || !actualId) return;

    const fetchFavoriteStatus = async () => {
      try {
        const fav = await isFavorited(actualSource, actualId);
        setFavorited(fav);
      } catch (err) {
        throw new Error('检查收藏状态失败');
      }
    };

    fetchFavoriteStatus();

    // 监听收藏状态更新事件
    const storageKey = generateStorageKey(actualSource, actualId);
    const unsubscribe = subscribeToDataUpdates(
      'favoritesUpdated',
      (newFavorites: Record<string, any>) => {
        // 检查当前项目是否在新的收藏列表中
        const isNowFavorited = !!newFavorites[storageKey];
        setFavorited(isNowFavorited);
      }
    );

    return unsubscribe;
  }, [from, actualSource, actualId]);

  const handleToggleFavorite = useCallback(
    async (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (from === 'douban' || !actualSource || !actualId) return;
      try {
        const newState = await toggleFavorite(actualSource, actualId, {
          title: actualTitle,
          source_name: source_name || '',
          year: actualYear || '',
          cover: actualPoster,
          total_episodes: actualEpisodes ?? 1,
          save_time: Date.now(),
        });
        setFavorited(newState);
      } catch (err) {
        throw new Error('切换收藏状态失败');
      }
    },
    [
      from,
      actualSource,
      actualId,
      actualTitle,
      source_name,
      actualYear,
      actualPoster,
      actualEpisodes,
    ]
  );

  const handleDeleteRecord = useCallback(
    async (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (from !== 'playrecord' || !actualSource || !actualId) return;
      try {
        await deletePlayRecord(actualSource, actualId);
        onDelete?.();
      } catch (err) {
        throw new Error('删除播放记录失败');
      }
    },
    [from, actualSource, actualId, onDelete]
  );

  const handleClick = useCallback(() => {
    if (from === 'douban') {
      const params = new URLSearchParams({
        title: actualTitle.trim(),
      });
      if (tmdb_id) params.set('tmdb_id', String(tmdb_id));
      if (media_type) params.set('stype', media_type);
      if (original_title) params.set('otitle', original_title);
      if (actualYear) params.set('year', actualYear);
      if (actualPoster) params.set('poster', actualPoster);
      if (rate && rate !== '暂无评分') params.set('rate', rate);
      if (imdb_rate && imdb_rate !== '暂无评分')
        params.set('imdb_rate', imdb_rate);
      router.push(`/play?${params.toString()}`);
    } else if (actualSource && actualId) {
      router.push(
        `/play?source=${actualSource}&id=${actualId}&title=${encodeURIComponent(
          actualTitle
        )}${actualYear ? `&year=${actualYear}` : ''}${
          isAggregate ? '&prefer=true' : ''
        }${
          actualQuery ? `&stitle=${encodeURIComponent(actualQuery.trim())}` : ''
        }${actualSearchType ? `&stype=${actualSearchType}` : ''}`
      );
    }
  }, [
    from,
    actualSource,
    actualId,
    router,
    actualTitle,
    actualYear,
    isAggregate,
    actualQuery,
    actualSearchType,
    tmdb_id,
    media_type,
    original_title,
    actualPoster,
    rate,
    imdb_rate,
  ]);

  const config = useMemo(() => {
    const configs = {
      playrecord: {
        showSourceName: true,
        showProgress: true,
        showPlayButton: true,
        showHeart: true,
        showCheckCircle: true,
        showDoubanLink: false,
        showRating: false,
      },
      favorite: {
        showSourceName: true,
        showProgress: false,
        showPlayButton: true,
        showHeart: true,
        showCheckCircle: false,
        showDoubanLink: false,
        showRating: false,
      },
      search: {
        showSourceName: true,
        showProgress: false,
        showPlayButton: true,
        showHeart: !isAggregate,
        showCheckCircle: false,
        showDoubanLink: !!actualDoubanId,
        showRating: false,
      },
      douban: {
        showSourceName: false,
        showProgress: false,
        showPlayButton: true,
        showHeart: false,
        showCheckCircle: false,
        showDoubanLink: true,
        showRating: !!rate,
      },
    };
    return configs[from] || configs.search;
  }, [from, isAggregate, actualDoubanId, rate]);

  const isDoubanRawId = Boolean(actualDoubanId) && /^\d+$/.test(actualDoubanId);

  return (
    <div
      className='group relative w-full rounded-2xl bg-transparent cursor-pointer transition-all duration-300 ease-out hover:scale-[1.03]'
      onClick={handleClick}
    >
      {/* 海报容器 */}
      <div className='relative aspect-[2/3] overflow-hidden rounded-2xl shadow-sm group-hover:shadow-2xl ring-1 ring-black/[0.06] dark:ring-white/[0.1] transition-shadow duration-300'>
        {/* 骨架屏 */}
        {!isLoading && <ImagePlaceholder aspectRatio='aspect-[2/3]' />}
        {/* 图片 */}
        {actualPoster && !imgError ? (
          <Image
            src={processImageUrl(actualPoster)}
            alt={actualTitle}
            fill
            className={`object-cover transition-all duration-500 group-hover:scale-105 ${
              isLoading ? 'opacity-100' : 'opacity-0'
            }`}
            referrerPolicy='no-referrer'
            onLoad={() => setIsLoading(true)}
            onError={() => {
              setIsLoading(true);
              setImgError(true);
            }}
          />
        ) : (
          <div className='absolute inset-0 flex items-center justify-center bg-gray-200 dark:bg-white/10 text-gray-500 dark:text-gray-400 text-xs text-center p-2'>
            <span>{actualTitle}</span>
          </div>
        )}

        {/* 悬浮遮罩 */}
        <div className='absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent opacity-0 transition-opacity duration-300 ease-out group-hover:opacity-100' />

        {/* 播放按钮 */}
        {config.showPlayButton && (
          <div className='absolute inset-0 flex items-center justify-center opacity-0 transition-all duration-300 ease-out group-hover:opacity-100'>
            <div className='w-12 h-12 rounded-full bg-white/25 backdrop-blur-md border border-white/40 flex items-center justify-center shadow-xl group-hover:scale-105 transition-transform'>
              <PlayCircleIcon
                size={30}
                strokeWidth={1.6}
                className='text-white fill-white/10'
              />
            </div>
          </div>
        )}

        {/* 操作按钮 */}
        {(config.showHeart || config.showCheckCircle) && (
          <div className='absolute bottom-3 right-3 flex gap-2.5 opacity-0 translate-y-2 transition-all duration-300 ease-out group-hover:opacity-100 group-hover:translate-y-0 z-10'>
            {config.showCheckCircle && (
              <CheckCircle
                onClick={handleDeleteRecord}
                size={20}
                className='text-white transition-all duration-200 hover:stroke-emerald-400 hover:scale-110'
              />
            )}
            {config.showHeart && (
              <Heart
                onClick={handleToggleFavorite}
                size={20}
                className={`transition-all duration-200 ${
                  favorited
                    ? 'fill-red-500 stroke-red-500'
                    : 'fill-transparent stroke-white hover:stroke-red-400'
                } hover:scale-110`}
              />
            )}
          </div>
        )}

        {/* 顶部双徽章统一对齐栏 */}
        <div className='absolute top-1.5 inset-x-1.5 sm:top-2 sm:inset-x-2 z-10 flex items-center justify-between gap-1 pointer-events-none'>
          {/* 左上角 IMDb 评分 */}
          {imdb_rate && imdb_rate !== '暂无评分' && imdb_rate !== 'N/A' ? (
            <span
              className='inline-flex items-center gap-0.5 h-[18px] sm:h-[22px] px-1.5 sm:px-2 rounded-md bg-[#f5c518]/95 text-black text-[10px] sm:text-[11px] font-extrabold leading-none tracking-tight tabular-nums shadow-sm'
              title={`IMDb 评分: ${imdb_rate}`}
            >
              <span>IMDb</span>
              <span>{imdb_rate}</span>
            </span>
          ) : (
            <span />
          )}

          {/* 右上角豆瓣 / TMDB 评分或集数 */}
          {actualEpisodes && actualEpisodes > 1 ? (
            <span className='inline-flex items-center h-[18px] sm:h-[22px] px-1.5 sm:px-2 rounded-md bg-black/70 backdrop-blur-md border border-white/15 text-white text-[10px] sm:text-[11px] font-semibold leading-none tabular-nums shadow-sm'>
              {currentEpisode
                ? `${currentEpisode}/${actualEpisodes}`
                : `${actualEpisodes}集`}
            </span>
          ) : config.showRating && rate && rate !== '暂无评分' ? (
            <span
              className='inline-flex items-center gap-0.5 h-[18px] sm:h-[22px] px-1.5 sm:px-2 rounded-md bg-black/70 backdrop-blur-md border border-white/15 text-white text-[10px] sm:text-[11px] font-semibold leading-none tabular-nums shadow-sm'
              title={`${tmdb_id ? 'TMDB' : '豆瓣'} 评分: ${rate}`}
            >
              <span className='text-amber-400'>★</span>
              <span>{rate}</span>
            </span>
          ) : null}
        </div>

        {/* 豆瓣链接（仅当为纯数字豆瓣ID时悬浮显示） */}
        {config.showDoubanLink && isDoubanRawId && (
          <a
            href={`https://movie.douban.com/subject/${actualDoubanId}`}
            target='_blank'
            rel='noopener noreferrer'
            onClick={(e) => e.stopPropagation()}
            className='absolute bottom-3 left-3 z-10 opacity-0 -translate-x-2 transition-all duration-300 ease-out group-hover:opacity-100 group-hover:translate-x-0'
            title='查看豆瓣详情'
          >
            <div className='bg-black/65 backdrop-blur-md border border-white/20 text-white w-7 h-7 rounded-full flex items-center justify-center shadow-md hover:bg-black/85 hover:scale-110 transition-all'>
              <Link size={14} />
            </div>
          </a>
        )}
      </div>

      {/* 进度条 */}
      {config.showProgress && progress !== undefined && (
        <div className='mt-2 h-1 w-full bg-black/10 dark:bg-white/15 rounded-full overflow-hidden'>
          <div
            className='h-full bg-gray-900 dark:bg-white transition-all duration-500 ease-out rounded-full'
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      {/* 标题与年份/来源 */}
      <div className='mt-2.5 px-0.5'>
        <div className='text-[13px] sm:text-sm font-medium truncate text-gray-900 dark:text-gray-100 transition-colors group-hover:text-blue-600 dark:group-hover:text-white'>
          {actualTitle}
        </div>
        {(actualYear && actualYear !== 'unknown') ||
        (config.showSourceName && source_name) ? (
          <div className='flex items-center gap-1.5 mt-0.5 text-[11px] text-gray-500 dark:text-gray-400 truncate'>
            {actualYear && actualYear !== 'unknown' && (
              <span>{actualYear}</span>
            )}
            {config.showSourceName && source_name && (
              <span className='inline-block border border-black/10 dark:border-white/15 rounded px-1.5 py-[1px] text-[10px]'>
                {source_name}
              </span>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

'use client';

import { ChevronLeft, ChevronRight, Info, Play } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { DoubanItem } from '@/lib/types';
import { processImageUrl } from '@/lib/utils';

interface HeroBannerProps {
  items: DoubanItem[];
  loading?: boolean;
}

export default function HeroBanner({
  items,
  loading = false,
}: HeroBannerProps) {
  const router = useRouter();
  const featured = items.slice(0, 6);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (featured.length <= 1) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % featured.length);
    }, 7000);
    return () => clearInterval(timer);
  }, [featured.length]);

  if (loading || featured.length === 0) {
    return (
      <div className='relative w-full h-[56vh] min-h-[380px] max-h-[620px] bg-gray-200 dark:bg-white/[0.04] animate-pulse overflow-hidden'>
        <div className='absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#f5f5f7] dark:from-black to-transparent' />
      </div>
    );
  }

  const current = featured[activeIndex] || featured[0];
  const heroImage = current.backdrop || current.poster;

  const navigateToPlay = (item: DoubanItem) => {
    const params = new URLSearchParams({
      title: item.title,
    });
    if (item.tmdb_id) params.set('tmdb_id', String(item.tmdb_id));
    if (item.media_type) params.set('stype', item.media_type);
    if (item.original_title) params.set('otitle', item.original_title);
    if (item.year) params.set('year', item.year);
    if (item.poster) params.set('poster', item.poster);
    if (item.rate && item.rate !== '暂无评分') params.set('rate', item.rate);
    if (item.imdb_rate && item.imdb_rate !== '暂无评分') {
      params.set('imdb_rate', item.imdb_rate);
    }
    router.push(`/play?${params.toString()}`);
  };

  return (
    <section className='relative w-full h-[62vh] min-h-[420px] max-h-[680px] overflow-hidden select-none'>
      {/* 背景剧照 */}
      {heroImage && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={heroImage}
          src={processImageUrl(heroImage)}
          alt={current.title}
          className='absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-700'
        />
      )}

      {/* Apple TV+ 风格多层渐隐遮罩 */}
      <div className='absolute inset-0 bg-gradient-to-r from-black/80 via-black/40 to-transparent' />
      <div className='absolute inset-0 bg-gradient-to-t from-[#f5f5f7] via-black/25 to-black/35 dark:from-black dark:via-black/30 dark:to-black/40' />

      {/* 左右切换箭头（桌面端悬浮显示） */}
      {featured.length > 1 && (
        <>
          <button
            onClick={() =>
              setActiveIndex(
                (prev) => (prev - 1 + featured.length) % featured.length
              )
            }
            className='hidden md:flex absolute left-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/30 hover:bg-black/60 backdrop-blur-md border border-white/15 items-center justify-center text-white/80 hover:text-white transition-all'
            aria-label='上一个精选'
          >
            <ChevronLeft className='w-5 h-5' />
          </button>
          <button
            onClick={() =>
              setActiveIndex((prev) => (prev + 1) % featured.length)
            }
            className='hidden md:flex absolute right-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/30 hover:bg-black/60 backdrop-blur-md border border-white/15 items-center justify-center text-white/80 hover:text-white transition-all'
            aria-label='下一个精选'
          >
            <ChevronRight className='w-5 h-5' />
          </button>
        </>
      )}

      {/* 主体文字与 CTA */}
      <div className='relative z-10 max-w-[1440px] mx-auto h-full px-5 sm:px-10 pb-12 sm:pb-16 flex flex-col justify-end'>
        <div className='max-w-2xl space-y-3 sm:space-y-4'>
          {/* 元信息胶囊 */}
          <div className='flex flex-wrap items-center gap-2 text-xs font-medium text-white/90'>
            <span className='px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur-md border border-white/20'>
              {current.media_type === 'tv' ? '精选剧集' : '精选电影'}
            </span>
            {current.year && (
              <span className='px-2 py-0.5 rounded-full bg-black/40 backdrop-blur-md border border-white/15'>
                {current.year}
              </span>
            )}
            {current.genres?.map((g) => (
              <span
                key={g}
                className='px-2 py-0.5 rounded-full bg-black/40 backdrop-blur-md border border-white/15'
              >
                {g}
              </span>
            ))}
            {current.imdb_rate && current.imdb_rate !== '暂无评分' && (
              <span className='px-2 py-0.5 rounded-md bg-[#f5c518] text-black font-black'>
                IMDb {current.imdb_rate}
              </span>
            )}
            {current.rate && current.rate !== '暂无评分' && (
              <span className='px-2 py-0.5 rounded-full bg-black/50 backdrop-blur-md border border-white/20 text-amber-300 font-semibold'>
                ★ {current.rate}
              </span>
            )}
          </div>

          {/* 影片大标题 */}
          <h1 className='text-3xl sm:text-5xl font-bold tracking-tight text-white drop-shadow-lg leading-tight'>
            {current.title}
          </h1>
          {current.original_title && (
            <p className='text-sm sm:text-base text-white/75 font-medium -mt-2'>
              {current.original_title}
            </p>
          )}

          {/* 剧情摘要 */}
          {current.overview && (
            <p className='text-sm sm:text-[15px] text-white/85 line-clamp-2 sm:line-clamp-3 leading-relaxed max-w-xl drop-shadow'>
              {current.overview}
            </p>
          )}

          {/* Apple 风格主操作按钮 */}
          <div className='flex flex-wrap items-center gap-3 pt-1'>
            <button
              onClick={() => navigateToPlay(current)}
              className='flex items-center gap-2 px-6 py-2.5 sm:py-3 rounded-full bg-white text-black font-semibold text-sm hover:bg-white/90 active:scale-[0.98] transition-all shadow-lg'
            >
              <Play className='w-4 h-4 fill-black' />
              <span>立即播放</span>
            </button>
            <button
              onClick={() => navigateToPlay(current)}
              className='flex items-center gap-2 px-5 py-2.5 sm:py-3 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-xl border border-white/25 text-white font-medium text-sm active:scale-[0.98] transition-all'
            >
              <Info className='w-4 h-4' />
              <span>详情与换源</span>
            </button>
          </div>
        </div>

        {/* 轮播指示器 */}
        {featured.length > 1 && (
          <div className='flex items-center gap-2 mt-6'>
            {featured.map((item, idx) => (
              <button
                key={item.id}
                onClick={() => setActiveIndex(idx)}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  idx === activeIndex
                    ? 'w-8 bg-white'
                    : 'w-2 bg-white/40 hover:bg-white/70'
                }`}
                aria-label={`切换到第 ${idx + 1} 个精选`}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

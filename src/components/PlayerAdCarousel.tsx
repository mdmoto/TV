'use client';

import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';

import { StreamSearchProgress } from '@/lib/search.client';

interface AdSlide {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  highlights: string[];
  ctaText: string;
  href: string;
  image: string;
  imagePosition?: string;
}

const AI_CENTER_ADS: AdSlide[] = [
  {
    id: 'cloud-host',
    eyebrow: 'CHIANG MAI AI CENTER · CLOUD',
    title: '远程 AI 云主机 · Claude 合规直连',
    subtitle: '1V1 独享 Mac mini / 云工位，告别封号与降智',
    highlights: ['中泰专线 <18ms', '原生商业 IP 直连', '免梯开箱即用'],
    ctaText: 'cloud.lazzor.com',
    href: 'https://cloud.lazzor.com',
    image: '/ads/cloud-host.jpg',
    imagePosition: 'object-right',
  },
  {
    id: 'global-access',
    eyebrow: 'CLEAN ASN · TOP-UP · THAI SIM',
    title: '海外代充 · 独享纯净 IP · 泰国实体号',
    subtitle: 'Claude / ChatGPT 代开 · 0 欺诈分静态 IP · 实体卡长期保号',
    highlights: ['Fraud Score 0', 'AIS / True 实体卡', '微信 / 支付宝 / USDT'],
    ctaText: 'cloud.lazzor.com',
    href: 'https://cloud.lazzor.com',
    image: '/ads/global-access.jpg',
    imagePosition: 'object-right',
  },
  {
    id: 'workspace',
    eyebrow: 'CHIANG MAI AI CENTER · WORKSPACE',
    title: '清迈独栋办公空间 · 远程在线租房',
    subtitle: '1600㎡ 五层科技大楼精装套间，1–8 人拎包入驻',
    highlights: ['฿1,500/月起', '双路 1Gbps 光纤', 'DBD 合规注册地址'],
    ctaText: 'lazzor.com/workspace',
    href: 'https://lazzor.com/workspace',
    image: '/ads/workspace.webp',
    imagePosition: 'object-right',
  },
];

interface PlayerAdCarouselProps {
  videoTitle?: string;
  loadingStage: 'searching' | 'preferring' | 'fetching' | 'ready';
  loadingMessage: string;
  streamProgress?: StreamSearchProgress | null;
}

export default function PlayerAdCarousel({
  videoTitle,
  loadingStage,
  loadingMessage,
  streamProgress,
}: PlayerAdCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % AI_CENTER_ADS.length);
    }, 3000);
    return () => clearInterval(timer);
  }, []);

  const currentAd = AI_CENTER_ADS[activeIndex];
  const progressPercent =
    loadingStage === 'searching' || loadingStage === 'fetching'
      ? streamProgress && streamProgress.total > 0
        ? Math.max(
            18,
            Math.min(
              72,
              Math.round((streamProgress.completed / streamProgress.total) * 72)
            )
          )
        : 38
      : loadingStage === 'preferring'
      ? 85
      : 100;

  return (
    <div className='relative w-full h-full bg-[#09090b] overflow-hidden select-none'>
      {/* 整卡可点击跳转至对应落地页 */}
      <a
        href={currentAd.href}
        target='_blank'
        rel='noopener noreferrer'
        className='group relative block w-full h-full'
      >
        {/* 背景视觉图 */}
        {AI_CENTER_ADS.map((ad, idx) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={ad.id}
            src={ad.image}
            alt={ad.title}
            className={`absolute inset-0 w-full h-full object-cover ${
              ad.imagePosition || 'object-center'
            } transition-opacity duration-500 ${
              idx === activeIndex ? 'opacity-100' : 'opacity-0'
            }`}
          />
        ))}

        {/* cloud.lazzor.com 风格极简深空遮罩，确保左侧文案高对比醒目 */}
        <div className='absolute inset-0 bg-gradient-to-r from-[#09090b] via-[#09090b]/85 to-[#09090b]/25' />
        <div className='absolute inset-0 bg-gradient-to-t from-[#09090b] via-transparent to-[#09090b]/35' />

        {/* 左侧核心广告文案 */}
        <div className='relative z-10 h-full flex flex-col justify-center px-5 sm:px-10 pb-12 sm:pb-14 max-w-xl'>
          <div className='inline-flex items-center gap-1.5 self-start px-2 py-0.5 rounded bg-white/10 border border-white/15 text-[9px] sm:text-[11px] font-mono tracking-wider text-neutral-200 uppercase mb-2 sm:mb-3'>
            <span className='w-1.5 h-1.5 rounded-full bg-emerald-400' />
            <span>{currentAd.eyebrow}</span>
          </div>

          <h3 className='text-lg sm:text-3xl font-bold tracking-tight text-white leading-snug'>
            {currentAd.title}
          </h3>

          <p className='mt-1 sm:mt-2 text-xs sm:text-sm text-neutral-300 line-clamp-2'>
            {currentAd.subtitle}
          </p>

          {/* 关键卖点标签 */}
          <div className='hidden sm:flex flex-wrap items-center gap-2 mt-4'>
            {currentAd.highlights.map((tag) => (
              <span
                key={tag}
                className='px-2.5 py-1 rounded-md bg-white/[0.08] border border-white/10 text-[11px] font-medium text-neutral-100'
              >
                {tag}
              </span>
            ))}
          </div>

          {/* 醒目 CTA 按钮 */}
          <div className='mt-3 sm:mt-5'>
            <span className='inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-full bg-white text-black text-[11px] sm:text-xs font-semibold shadow-lg group-hover:bg-neutral-200 transition-colors'>
              <span>{currentAd.ctaText}</span>
              <ArrowUpRight className='w-3.5 h-3.5' />
            </span>
          </div>
        </div>
      </a>

      {/* 左右轮播控制按钮 */}
      <button
        type='button'
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setActiveIndex(
            (prev) => (prev - 1 + AI_CENTER_ADS.length) % AI_CENTER_ADS.length
          );
        }}
        className='hidden sm:flex absolute left-2.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/45 hover:bg-black/75 border border-white/15 items-center justify-center text-white/80 hover:text-white transition-colors'
        aria-label='上一张广告'
      >
        <ChevronLeft className='w-4 h-4' />
      </button>
      <button
        type='button'
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setActiveIndex((prev) => (prev + 1) % AI_CENTER_ADS.length);
        }}
        className='hidden sm:flex absolute right-2.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/45 hover:bg-black/75 border border-white/15 items-center justify-center text-white/80 hover:text-white transition-colors'
        aria-label='下一张广告'
      >
        <ChevronRight className='w-4 h-4' />
      </button>

      {/* 底部：片源加载进度条 + 3图指示点 */}
      <div className='absolute inset-x-0 bottom-0 z-20 px-4 sm:px-6 py-2.5 sm:py-3 bg-black/65 backdrop-blur-md border-t border-white/10'>
        <div className='flex items-center justify-between gap-3 mb-1.5'>
          <div className='flex items-center gap-2 min-w-0'>
            <div className='w-3 h-3 rounded-full border-2 border-white border-t-transparent animate-spin flex-shrink-0' />
            <span className='text-[11px] sm:text-xs font-medium text-white truncate'>
              {videoTitle ? `${videoTitle} · ` : ''}
              {loadingMessage}
            </span>
            {streamProgress && loadingStage === 'searching' && (
              <span className='hidden sm:inline text-[11px] text-neutral-400 flex-shrink-0 font-mono'>
                ({streamProgress.completed}/{streamProgress.total})
              </span>
            )}
          </div>

          {/* 轮播小圆点 */}
          <div className='flex items-center gap-1.5 flex-shrink-0'>
            {AI_CENTER_ADS.map((ad, idx) => (
              <button
                key={ad.id}
                type='button'
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setActiveIndex(idx);
                }}
                className={`h-1.5 rounded-full transition-all ${
                  idx === activeIndex
                    ? 'w-5 bg-white'
                    : 'w-1.5 bg-white/35 hover:bg-white/60'
                }`}
                aria-label={`切换到第 ${idx + 1} 张广告`}
              />
            ))}
          </div>
        </div>

        {/* 细进度条 */}
        <div className='w-full h-1 rounded-full bg-white/15 overflow-hidden'>
          <div
            className='h-full bg-white rounded-full transition-all duration-300'
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>
    </div>
  );
}

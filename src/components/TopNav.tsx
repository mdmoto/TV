'use client';

import { Compass, Film, Home, Search, Tv } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import CommandSearch from './CommandSearch';
import { LogoutButton } from './LogoutButton';
import { SettingsButton } from './SettingsButton';
import { useSite } from './SiteProvider';
import { ThemeToggle } from './ThemeToggle';

interface TopNavProps {
  activePath?: string;
}

export default function TopNav({ activePath }: TopNavProps) {
  const { siteName } = useSite();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [searchOpen, setSearchOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const currentPath = activePath || pathname || '/';

  // 监听滚动以切换磨砂玻璃强调度
  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 12);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // 全局 Cmd+K / Ctrl+K 快捷键
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const currentType = searchParams.get('type');
  const currentTag = searchParams.get('tag');

  const navLinks = [
    {
      label: '精选',
      href: '/',
      icon: Home,
      isActive: currentPath === '/',
    },
    {
      label: '电影片库',
      href: '/douban?type=movie&tag=热门&title=探索电影',
      icon: Film,
      isActive:
        currentPath.startsWith('/douban') &&
        currentType !== 'tv' &&
        currentTag !== 'top250',
    },
    {
      label: '剧集片库',
      href: '/douban?type=tv&tag=热门&title=探索剧集',
      icon: Tv,
      isActive: currentPath.startsWith('/douban') && currentType === 'tv',
    },
    {
      label: '高分榜',
      href: '/douban?type=movie&tag=top250&title=经典高分榜',
      icon: Compass,
      isActive: currentPath.startsWith('/douban') && currentTag === 'top250',
    },
    {
      label: '全网搜索',
      href: '/search',
      icon: Search,
      isActive: currentPath.startsWith('/search'),
    },
  ];

  return (
    <>
      <header
        className={`fixed top-0 left-0 right-0 z-40 transition-all duration-300 ${
          scrolled
            ? 'bg-white/75 dark:bg-black/75 backdrop-blur-2xl border-b border-black/[0.06] dark:border-white/[0.08] shadow-sm'
            : 'bg-gradient-to-b from-black/50 via-black/20 to-transparent dark:from-black/70 dark:via-black/30 dark:to-transparent'
        }`}
      >
        <div className='max-w-[1440px] mx-auto h-14 sm:h-16 px-4 sm:px-8 flex items-center justify-between gap-4'>
          {/* 左侧品牌名 */}
          <Link
            href='/'
            className={`inline-flex items-center gap-2 text-lg sm:text-xl font-bold tracking-tight select-none transition-colors ${
              scrolled
                ? 'text-gray-900 dark:text-white'
                : currentPath === '/'
                ? 'text-white drop-shadow-sm'
                : 'text-gray-900 dark:text-white'
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src='/icon.svg'
              alt={siteName}
              width={26}
              height={26}
              className='w-6 h-6 sm:w-[26px] sm:h-[26px] rounded-md shadow-sm flex-shrink-0'
            />
            <span>{siteName}</span>
          </Link>

          {/* 中央 Apple 胶囊导航（桌面端） */}
          <nav className='hidden md:flex items-center gap-1 p-1 rounded-full apple-glass shadow-sm'>
            {navLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-all duration-200 ${
                    item.isActive
                      ? 'bg-gray-900 text-white dark:bg-white dark:text-black shadow-sm'
                      : 'text-gray-700 hover:text-gray-900 hover:bg-black/[0.05] dark:text-gray-300 dark:hover:text-white dark:hover:bg-white/[0.08]'
                  }`}
                >
                  <Icon className='w-3.5 h-3.5' />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* 右侧工具区 */}
          <div className='flex items-center gap-1.5 sm:gap-2'>
            <button
              onClick={() => setSearchOpen(true)}
              className='flex items-center gap-2 px-3 py-1.5 rounded-full apple-glass text-xs text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white transition-all'
              title='全局搜索 (⌘K)'
            >
              <Search className='w-3.5 h-3.5' />
              <span className='hidden sm:inline'>搜索影视...</span>
              <kbd className='hidden lg:inline-block px-1.5 py-0.5 text-[10px] font-medium bg-black/[0.06] dark:bg-white/[0.1] rounded'>
                ⌘K
              </kbd>
            </button>

            <SettingsButton />
            <ThemeToggle />
            <LogoutButton />
          </div>
        </div>
      </header>

      <CommandSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}

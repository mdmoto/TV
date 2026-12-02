'use client';

import { Compass, Film, Home, Search, Tv } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';

interface MobileBottomNavProps {
  activePath?: string;
}

const MobileBottomNav = ({ activePath }: MobileBottomNavProps) => {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentActive = activePath ?? pathname;
  const currentType = searchParams.get('type');
  const currentTag = searchParams.get('tag');

  const navItems = [
    {
      icon: Home,
      label: '精选',
      href: '/',
      active: currentActive === '/',
    },
    {
      icon: Film,
      label: '电影',
      href: '/douban?type=movie&tag=热门&title=探索电影',
      active:
        currentActive.startsWith('/douban') &&
        currentType !== 'tv' &&
        currentTag !== 'top250',
    },
    {
      icon: Tv,
      label: '剧集',
      href: '/douban?type=tv&tag=热门&title=探索剧集',
      active: currentActive.startsWith('/douban') && currentType === 'tv',
    },
    {
      icon: Compass,
      label: '高分',
      href: '/douban?type=movie&tag=top250&title=经典高分榜',
      active: currentActive.startsWith('/douban') && currentTag === 'top250',
    },
    {
      icon: Search,
      label: '搜索',
      href: '/search',
      active: currentActive.startsWith('/search'),
    },
  ];

  return (
    <nav
      className='md:hidden fixed left-0 right-0 bottom-0 z-30 apple-glass border-t border-black/[0.06] dark:border-white/[0.08]'
      style={{
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      <ul className='grid grid-cols-5 items-center h-14'>
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                className={`flex flex-col items-center justify-center h-full gap-0.5 text-[10px] font-medium transition-colors ${
                  item.active
                    ? 'text-gray-900 dark:text-white'
                    : 'text-gray-500 dark:text-gray-400'
                }`}
              >
                <Icon
                  className={`h-5 w-5 ${
                    item.active ? 'scale-105 stroke-[2.2]' : 'stroke-[1.8]'
                  }`}
                />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};

export default MobileBottomNav;

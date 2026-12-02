import { Suspense } from 'react';

import { BackButton } from './BackButton';
import MobileBottomNav from './MobileBottomNav';
import TopNav from './TopNav';

interface PageLayoutProps {
  children: React.ReactNode;
  activePath?: string;
}

const PageLayout = ({ children, activePath = '/' }: PageLayoutProps) => {
  const isHome = activePath === '/';
  const showBack = activePath === '/play';

  return (
    <div className='w-full min-h-screen flex flex-col'>
      <Suspense fallback={<div className='h-16' />}>
        <TopNav activePath={activePath} />
      </Suspense>

      <main
        className={`flex-1 w-full ${
          isHome ? 'pt-0' : 'pt-16 sm:pt-20'
        } pb-20 md:pb-10`}
      >
        {showBack && (
          <div className='max-w-[1440px] mx-auto px-4 sm:px-8 pt-2'>
            <BackButton />
          </div>
        )}
        {children}
      </main>

      <Suspense fallback={null}>
        <MobileBottomNav activePath={activePath} />
      </Suspense>
    </div>
  );
};

export default PageLayout;

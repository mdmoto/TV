import { ImagePlaceholder } from '@/components/ImagePlaceholder';

const DoubanCardSkeleton = () => {
  return (
    <div className='w-full'>
      <div className='relative w-full rounded-2xl bg-transparent flex flex-col'>
        {/* 图片占位符 - 骨架屏效果 */}
        <ImagePlaceholder aspectRatio='aspect-[2/3]' />

        {/* 信息层骨架（正常文档流，避免绝对定位与下一行重叠） */}
        <div className='mt-2.5 px-0.5 space-y-1.5'>
          <div className='h-4 w-3/4 bg-gray-200 dark:bg-white/[0.08] rounded animate-pulse' />
          <div className='h-3 w-1/3 bg-gray-200/80 dark:bg-white/[0.06] rounded animate-pulse' />
        </div>
      </div>
    </div>
  );
};

export default DoubanCardSkeleton;

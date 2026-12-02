'use client';

import { ArrowRight, Clock, Film, Search, Sparkles, Tv, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { addSearchHistory, getSearchHistory } from '@/lib/db.client';
import { searchTmdbClient } from '@/lib/tmdb.client';
import { DoubanItem } from '@/lib/types';
import { processImageUrl } from '@/lib/utils';

interface CommandSearchProps {
  open: boolean;
  onClose: () => void;
}

export default function CommandSearch({ open, onClose }: CommandSearchProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [mounted, setMounted] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<DoubanItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [tmdbConfigured, setTmdbConfigured] = useState(true);
  const [history, setHistory] = useState<string[]>([]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    getSearchHistory()
      .then(setHistory)
      .catch(() => setHistory([]));
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 40);
    return () => clearTimeout(timer);
  }, [open]);

  // 250ms 防抖实时 TMDB 联想检索
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);

    const timer = setTimeout(async () => {
      try {
        const res = await searchTmdbClient(trimmed, 1, controller.signal);
        setTmdbConfigured(res.configured);
        setResults(res.list.slice(0, 8));
      } catch {
        // ignore abort
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    addSearchHistory(trimmed).catch(() => null);
    onClose();
    router.push(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  const handleSelectItem = (item: DoubanItem) => {
    addSearchHistory(item.title).catch(() => null);
    onClose();
    const params = new URLSearchParams({
      title: item.title,
    });
    if (item.tmdb_id) params.set('tmdb_id', String(item.tmdb_id));
    if (item.media_type) params.set('stype', item.media_type);
    if (item.original_title) params.set('otitle', item.original_title);
    if (item.year) params.set('year', item.year);
    if (item.poster) params.set('poster', item.poster);
    if (item.rate) params.set('rate', item.rate);
    router.push(`/play?${params.toString()}`);
  };

  const handleSelectHistory = (keyword: string) => {
    setQuery(keyword);
    onClose();
    router.push(`/search?q=${encodeURIComponent(keyword)}`);
  };

  if (!mounted || !open) return null;

  const modalContent = (
    <div
      className='fixed inset-0 z-[100] flex items-start justify-center pt-[10vh] px-4 bg-black/50 backdrop-blur-md animate-fade-in'
      onClick={onClose}
    >
      <div
        className='w-full max-w-2xl apple-glass rounded-2xl shadow-2xl overflow-hidden transition-all'
        onClick={(e) => e.stopPropagation()}
      >
        {/* 搜索输入栏 */}
        <form
          onSubmit={handleSubmit}
          className='flex items-center gap-3 px-4 py-3.5 border-b border-black/[0.06] dark:border-white/[0.08]'
        >
          <Search className='w-5 h-5 text-gray-400 flex-shrink-0' />
          <input
            ref={inputRef}
            type='text'
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='搜索电影、剧集、英文原名、导演或演员...'
            className='flex-1 bg-transparent text-base text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none'
          />
          {query && (
            <button
              type='button'
              onClick={() => setQuery('')}
              className='p-1 rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-black/5 dark:hover:bg-white/10'
            >
              <X className='w-4 h-4' />
            </button>
          )}
          <kbd className='hidden sm:inline-flex items-center px-2 py-0.5 text-[11px] font-medium text-gray-400 bg-black/5 dark:bg-white/10 rounded-md'>
            ESC
          </kbd>
        </form>

        {/* 内容区 */}
        <div className='max-h-[62vh] overflow-y-auto p-3'>
          {!query.trim() ? (
            <div className='space-y-3 p-2'>
              {history.length > 0 ? (
                <div>
                  <div className='flex items-center gap-1.5 text-xs font-medium text-gray-500 dark:text-gray-400 mb-2.5'>
                    <Clock className='w-3.5 h-3.5' />
                    <span>最近搜索</span>
                  </div>
                  <div className='flex flex-wrap gap-2'>
                    {history.slice(0, 12).map((item) => (
                      <button
                        key={item}
                        onClick={() => handleSelectHistory(item)}
                        className='px-3 py-1.5 rounded-full text-xs font-medium bg-black/[0.05] hover:bg-black/[0.1] dark:bg-white/[0.08] dark:hover:bg-white/[0.15] text-gray-700 dark:text-gray-200 transition-colors'
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className='py-8 text-center text-sm text-gray-500 dark:text-gray-400'>
                  输入片名、英文名、演员或导演，即时匹配影视档案与全网源站
                </div>
              )}
            </div>
          ) : loading ? (
            <div className='py-10 flex items-center justify-center gap-2 text-sm text-gray-500 dark:text-gray-400'>
              <div className='w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin' />
              <span>正在检索全球片库...</span>
            </div>
          ) : results.length > 0 ? (
            <div className='space-y-1'>
              <div className='px-2 py-1 flex items-center justify-between text-xs text-gray-500 dark:text-gray-400'>
                <span className='flex items-center gap-1'>
                  <Sparkles className='w-3.5 h-3.5 text-blue-500' />
                  TMDB 精准实体匹配
                </span>
                <span>点击直达详情与流式抓源</span>
              </div>

              {results.map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleSelectItem(item)}
                  className='w-full flex items-center gap-3 p-2 rounded-xl hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors text-left group'
                >
                  <div className='relative w-10 h-14 rounded-lg overflow-hidden bg-gray-200 dark:bg-white/10 flex-shrink-0'>
                    {item.poster && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={processImageUrl(item.poster)}
                        alt={item.title}
                        className='w-full h-full object-cover'
                      />
                    )}
                  </div>
                  <div className='flex-1 min-w-0'>
                    <div className='flex items-center gap-2'>
                      <span className='font-semibold text-sm text-gray-900 dark:text-white truncate'>
                        {item.title}
                      </span>
                      {item.year && (
                        <span className='text-xs text-gray-500 dark:text-gray-400'>
                          {item.year}
                        </span>
                      )}
                    </div>
                    {item.original_title && (
                      <p className='text-xs text-gray-500 dark:text-gray-400 truncate mt-0.5'>
                        {item.original_title}
                      </p>
                    )}
                    <div className='flex items-center gap-2 mt-1'>
                      <span className='inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.1] text-gray-600 dark:text-gray-300'>
                        {item.media_type === 'tv' ? (
                          <Tv className='w-3 h-3' />
                        ) : (
                          <Film className='w-3 h-3' />
                        )}
                        {item.media_type === 'tv' ? '剧集' : '电影'}
                      </span>
                      {item.rate && (
                        <span className='text-[11px] font-semibold text-amber-500'>
                          ★ {item.rate}
                        </span>
                      )}
                    </div>
                  </div>
                  <ArrowRight className='w-4 h-4 text-gray-400 opacity-0 group-hover:opacity-100 transition-opacity' />
                </button>
              ))}
            </div>
          ) : (
            <div className='py-6 text-center text-sm text-gray-500 dark:text-gray-400'>
              {tmdbConfigured
                ? `未在 TMDB 匹配到 “${query}”，按回车可直接全网搜源`
                : `按回车直接全网流式搜索 “${query}”`}
            </div>
          )}

          {/* 底部全网流式搜源入口 */}
          {query.trim() && (
            <button
              onClick={handleSubmit}
              className='w-full mt-2 flex items-center justify-between px-3 py-2.5 rounded-xl bg-black/[0.04] hover:bg-black/[0.08] dark:bg-white/[0.06] dark:hover:bg-white/[0.12] text-sm font-medium text-gray-900 dark:text-white transition-colors'
            >
              <span>全网资源站流式聚合搜索 “{query.trim()}”</span>
              <span className='text-xs text-gray-500 dark:text-gray-400'>
                Enter ↵
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}

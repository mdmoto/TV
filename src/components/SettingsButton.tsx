'use client';

import { Plus, Settings, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { getExternalProviders, saveExternalProviders } from '@/lib/providers';
import { ExternalProviderConfig } from '@/lib/types';

export const SettingsButton: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [defaultAggregateSearch, setDefaultAggregateSearch] = useState(true);
  const [doubanProxyUrl, setDoubanProxyUrl] = useState('');
  const [imageProxyUrl, setImageProxyUrl] = useState('');
  const [tmdbApiKey, setTmdbApiKey] = useState('');
  const [providers, setProviders] = useState<ExternalProviderConfig[]>([]);
  const [newProviderName, setNewProviderName] = useState('');
  const [newProviderEndpoint, setNewProviderEndpoint] = useState('');
  const [newProviderType, setNewProviderType] = useState<
    'pansou' | 'custom_json'
  >('pansou');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedAggregateSearch = localStorage.getItem(
        'defaultAggregateSearch'
      );
      if (savedAggregateSearch !== null) {
        setDefaultAggregateSearch(JSON.parse(savedAggregateSearch));
      }

      setDoubanProxyUrl(localStorage.getItem('doubanProxyUrl') || '');
      setImageProxyUrl(localStorage.getItem('imageProxyUrl') || '');
      setTmdbApiKey(localStorage.getItem('tmdbApiKey') || '');
      setProviders(getExternalProviders());
    }
  }, []);

  const handleAggregateToggle = (value: boolean) => {
    setDefaultAggregateSearch(value);
    localStorage.setItem('defaultAggregateSearch', JSON.stringify(value));
  };

  const handleDoubanProxyUrlChange = (value: string) => {
    setDoubanProxyUrl(value);
    localStorage.setItem('doubanProxyUrl', value);
  };

  const handleImageProxyUrlChange = (value: string) => {
    setImageProxyUrl(value);
    localStorage.setItem('imageProxyUrl', value);
  };

  const handleTmdbKeyChange = (value: string) => {
    setTmdbApiKey(value);
    localStorage.setItem('tmdbApiKey', value.trim());
  };

  const handleAddProvider = () => {
    if (!newProviderName.trim() || !newProviderEndpoint.trim()) return;
    const next: ExternalProviderConfig[] = [
      ...providers,
      {
        id: `ext_${Date.now()}`,
        name: newProviderName.trim(),
        type: newProviderType,
        endpoint: newProviderEndpoint.trim(),
        enabled: true,
      },
    ];
    setProviders(next);
    saveExternalProviders(next);
    setNewProviderName('');
    setNewProviderEndpoint('');
  };

  const handleToggleProvider = (id: string) => {
    const next = providers.map((p) =>
      p.id === id ? { ...p, enabled: !p.enabled } : p
    );
    setProviders(next);
    saveExternalProviders(next);
  };

  const handleDeleteProvider = (id: string) => {
    const next = providers.filter((p) => p.id !== id);
    setProviders(next);
    saveExternalProviders(next);
  };

  const settingsPanel = (
    <div
      className='fixed inset-0 bg-black/50 backdrop-blur-md z-[100] flex items-center justify-center p-4 animate-fade-in'
      onClick={() => setIsOpen(false)}
    >
      <div
        className='w-full max-w-lg max-h-[85vh] overflow-y-auto apple-glass rounded-2xl shadow-2xl p-6'
        onClick={(e) => e.stopPropagation()}
      >
        <div className='flex items-center justify-between mb-6'>
          <h3 className='text-lg font-semibold text-gray-900 dark:text-white'>
            偏好设置与拓展源
          </h3>
          <button
            onClick={() => setIsOpen(false)}
            className='w-8 h-8 p-1.5 rounded-full flex items-center justify-center text-gray-500 hover:bg-black/5 dark:hover:bg-white/10 transition-colors'
            aria-label='Close'
          >
            <X className='w-full h-full' />
          </button>
        </div>

        <div className='space-y-6'>
          {/* 默认聚合搜索 */}
          <div className='flex items-center justify-between'>
            <div>
              <h4 className='text-sm font-medium text-gray-800 dark:text-gray-200'>
                默认聚合搜索结果
              </h4>
              <p className='text-xs text-gray-500 dark:text-gray-400 mt-0.5'>
                按片名和年份自动合并同源结果
              </p>
            </div>
            <label className='flex items-center cursor-pointer'>
              <div className='relative'>
                <input
                  type='checkbox'
                  className='sr-only peer'
                  checked={defaultAggregateSearch}
                  onChange={(e) => handleAggregateToggle(e.target.checked)}
                />
                <div className='w-11 h-6 bg-gray-300 rounded-full peer-checked:bg-blue-500 transition-colors dark:bg-white/20'></div>
                <div className='absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full transition-transform peer-checked:translate-x-5 shadow'></div>
              </div>
            </label>
          </div>

          {/* TMDB API Key 本地覆盖 */}
          <div className='space-y-2 pt-3 border-t border-black/[0.06] dark:border-white/[0.08]'>
            <div>
              <h4 className='text-sm font-medium text-gray-800 dark:text-gray-200'>
                TMDB API Key（可选）
              </h4>
              <p className='text-xs text-gray-500 dark:text-gray-400 mt-0.5'>
                若 Cloudflare 环境变量已配置 `TMDB_API_KEY` 则此处留空即可
              </p>
            </div>
            <input
              type='password'
              className='w-full px-3 py-2 rounded-xl text-sm bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500'
              placeholder='粘贴 TMDB API Key...'
              value={tmdbApiKey}
              onChange={(e) => handleTmdbKeyChange(e.target.value)}
            />
          </div>

          {/* 扩展数据源（网盘搜索 / 自定义 JSON） */}
          <div className='space-y-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.08]'>
            <div>
              <h4 className='text-sm font-medium text-gray-800 dark:text-gray-200'>
                外部扩展数据源（网盘 API / 自定义 JSON）
              </h4>
              <p className='text-xs text-gray-500 dark:text-gray-400 mt-0.5'>
                支持填写自建 PanSou Cloudflare Worker
                地址，播放页将同步匹配网盘资源
              </p>
            </div>

            {providers.length > 0 && (
              <div className='space-y-2'>
                {providers.map((p) => (
                  <div
                    key={p.id}
                    className='flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.06]'
                  >
                    <div className='min-w-0 flex-1'>
                      <div className='flex items-center gap-2'>
                        <span className='text-xs font-semibold text-gray-900 dark:text-white truncate'>
                          {p.name}
                        </span>
                        <span className='text-[10px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-400'>
                          {p.type === 'pansou' ? '网盘' : 'JSON'}
                        </span>
                      </div>
                      <p className='text-[11px] text-gray-500 dark:text-gray-400 truncate'>
                        {p.endpoint}
                      </p>
                    </div>
                    <div className='flex items-center gap-2'>
                      <input
                        type='checkbox'
                        checked={p.enabled}
                        onChange={() => handleToggleProvider(p.id)}
                        className='rounded text-blue-500'
                      />
                      <button
                        onClick={() => handleDeleteProvider(p.id)}
                        className='p-1 text-gray-400 hover:text-red-500 transition-colors'
                      >
                        <Trash2 className='w-3.5 h-3.5' />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className='grid grid-cols-1 sm:grid-cols-3 gap-2'>
              <input
                type='text'
                placeholder='源名称 (如: 盘搜)'
                value={newProviderName}
                onChange={(e) => setNewProviderName(e.target.value)}
                className='px-3 py-2 rounded-xl text-xs bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] text-gray-900 dark:text-white focus:outline-none'
              />
              <select
                value={newProviderType}
                onChange={(e) =>
                  setNewProviderType(e.target.value as 'pansou' | 'custom_json')
                }
                className='px-3 py-2 rounded-xl text-xs bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] text-gray-900 dark:text-white focus:outline-none'
              >
                <option value='pansou'>PanSou 网盘 API</option>
                <option value='custom_json'>自定义 JSON 源</option>
              </select>
              <button
                onClick={handleAddProvider}
                className='flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-medium bg-gray-900 text-white dark:bg-white dark:text-black hover:opacity-90 transition-opacity'
              >
                <Plus className='w-3.5 h-3.5' />
                <span>添加</span>
              </button>
            </div>
            <input
              type='text'
              placeholder='接口 URL（支持 {query} 占位符）'
              value={newProviderEndpoint}
              onChange={(e) => setNewProviderEndpoint(e.target.value)}
              className='w-full px-3 py-2 rounded-xl text-xs bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] text-gray-900 dark:text-white focus:outline-none'
            />
          </div>

          {/* 豆瓣 & 图片代理 */}
          <div className='space-y-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.08]'>
            <h4 className='text-sm font-medium text-gray-800 dark:text-gray-200'>
              代理配置（通常保持留空即可）
            </h4>
            <input
              type='text'
              className='w-full px-3 py-2 rounded-xl text-xs bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] text-gray-900 dark:text-white focus:outline-none'
              placeholder='豆瓣数据代理 URL（可选）'
              value={doubanProxyUrl}
              onChange={(e) => handleDoubanProxyUrlChange(e.target.value)}
            />
            <input
              type='text'
              className='w-full px-3 py-2 rounded-xl text-xs bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] text-gray-900 dark:text-white focus:outline-none'
              placeholder='自定义图片代理 URL（留空使用内置 /api/image-proxy）'
              value={imageProxyUrl}
              onChange={(e) => handleImageProxyUrlChange(e.target.value)}
            />
          </div>
        </div>

        <div className='mt-6 pt-4 border-t border-black/[0.06] dark:border-white/[0.08]'>
          <p className='text-[11px] text-gray-500 dark:text-gray-400 text-center'>
            所有设置均安全存储在本地浏览器中
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className='w-9 h-9 p-2 rounded-full flex items-center justify-center apple-glass text-gray-700 dark:text-gray-200 hover:scale-105 transition-transform'
        aria-label='Settings'
      >
        <Settings className='w-full h-full' />
      </button>

      {isOpen && mounted && createPortal(settingsPanel, document.body)}
    </>
  );
};

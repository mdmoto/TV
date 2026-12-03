/* eslint-disable @typescript-eslint/ban-ts-comment, @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps, no-console, @next/next/no-img-element */

'use client';

import Artplayer from 'artplayer';
import Hls from 'hls.js';
import { Check, Cloud, Copy, ExternalLink, Heart } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

import {
  deletePlayRecord,
  generateStorageKey,
  getAllPlayRecords,
  isFavorited,
  savePlayRecord,
  subscribeToDataUpdates,
  toggleFavorite,
} from '@/lib/db.client';
import { EXTERNAL_PLAYERS } from '@/lib/externalPlayers';
import { fetchImdbRatingsClient } from '@/lib/imdb.client';
import { ExternalCloudLink, queryExternalProviders } from '@/lib/providers';
import { StreamSearchProgress, streamSearchSources } from '@/lib/search.client';
import { fetchTmdbDetailClient, searchTmdbClient } from '@/lib/tmdb.client';
import { SearchResult, TmdbDetail } from '@/lib/types';
import { getVideoResolutionFromM3u8, processImageUrl } from '@/lib/utils';

import EpisodeSelector from '@/components/EpisodeSelector';
import PageLayout from '@/components/PageLayout';
import VideoCard from '@/components/VideoCard';

// 扩展 HTMLVideoElement 类型以支持 hls 属性
declare global {
  interface HTMLVideoElement {
    hls?: any;
  }
}

function PlayPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // -----------------------------------------------------------------------------
  // 状态变量（State）
  // -----------------------------------------------------------------------------
  const [loading, setLoading] = useState(true);
  const [loadingStage, setLoadingStage] = useState<
    'searching' | 'preferring' | 'fetching' | 'ready'
  >('searching');
  const [loadingMessage, setLoadingMessage] = useState('正在搜索播放源...');
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<SearchResult | null>(null);

  // 收藏状态
  const [favorited, setFavorited] = useState(false);

  // 去广告开关（从 localStorage 继承，默认 true）
  const [blockAdEnabled, setBlockAdEnabled] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const v = localStorage.getItem('enable_blockad');
      if (v !== null) return v === 'true';
    }
    return true;
  });
  const blockAdEnabledRef = useRef(blockAdEnabled);
  useEffect(() => {
    blockAdEnabledRef.current = blockAdEnabled;
  }, [blockAdEnabled]);

  // 视频基本信息
  const [videoTitle, setVideoTitle] = useState(searchParams.get('title') || '');
  const [videoYear, setVideoYear] = useState(searchParams.get('year') || '');
  const [videoCover, setVideoCover] = useState('');
  // 当前源和ID
  const [currentSource, setCurrentSource] = useState(
    searchParams.get('source') || ''
  );
  const [currentId, setCurrentId] = useState(searchParams.get('id') || '');

  // 搜索所需信息
  const [searchTitle] = useState(searchParams.get('stitle') || '');
  const [searchType] = useState(searchParams.get('stype') || '');
  const [originalTitle] = useState(searchParams.get('otitle') || '');
  const [tmdbIdParam] = useState(searchParams.get('tmdb_id') || '');
  const [initialPoster] = useState(searchParams.get('poster') || '');
  const [initialRate] = useState(searchParams.get('rate') || '');
  const [initialImdbRate] = useState(searchParams.get('imdb_rate') || '');

  // TMDB 电影级档案与外部扩展源
  const [tmdbDetail, setTmdbDetail] = useState<TmdbDetail | null>(null);
  const [resolvedImdbRate, setResolvedImdbRate] = useState(initialImdbRate);
  const [cloudLinks, setCloudLinks] = useState<ExternalCloudLink[]>([]);
  const [streamProgress, setStreamProgress] =
    useState<StreamSearchProgress | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // 是否需要优选
  const [needPrefer, setNeedPrefer] = useState(
    searchParams.get('prefer') === 'true'
  );
  const needPreferRef = useRef(needPrefer);
  useEffect(() => {
    needPreferRef.current = needPrefer;
  }, [needPrefer]);
  // 集数相关
  const [currentEpisodeIndex, setCurrentEpisodeIndex] = useState(0);

  const currentSourceRef = useRef(currentSource);
  const currentIdRef = useRef(currentId);
  const videoTitleRef = useRef(videoTitle);
  const videoYearRef = useRef(videoYear);
  const detailRef = useRef<SearchResult | null>(detail);
  const currentEpisodeIndexRef = useRef(currentEpisodeIndex);

  // 同步最新值到 refs
  useEffect(() => {
    currentSourceRef.current = currentSource;
    currentIdRef.current = currentId;
    detailRef.current = detail;
    currentEpisodeIndexRef.current = currentEpisodeIndex;
    videoTitleRef.current = videoTitle;
    videoYearRef.current = videoYear;
  }, [
    currentSource,
    currentId,
    detail,
    currentEpisodeIndex,
    videoTitle,
    videoYear,
  ]);

  // 视频播放地址
  const [videoUrl, setVideoUrl] = useState('');

  // 总集数
  const totalEpisodes = detail?.episodes?.length || 0;

  // 用于记录是否需要在播放器 ready 后跳转到指定进度
  const resumeTimeRef = useRef<number | null>(null);
  // 上次使用的音量，默认 0.7
  const lastVolumeRef = useRef<number>(0.7);

  // 换源相关状态
  const [availableSources, setAvailableSources] = useState<SearchResult[]>([]);
  const [sourceSearchLoading, setSourceSearchLoading] = useState(false);
  const [sourceSearchError, setSourceSearchError] = useState<string | null>(
    null
  );

  // 保存优选时的测速结果，避免EpisodeSelector重复测速
  const [precomputedVideoInfo, setPrecomputedVideoInfo] = useState<
    Map<string, { quality: string; loadSpeed: string; pingTime: number }>
  >(new Map());

  // 折叠状态（仅在 lg 及以上屏幕有效）
  const [isEpisodeSelectorCollapsed, setIsEpisodeSelectorCollapsed] =
    useState(false);

  // 换源加载状态
  const [isVideoLoading, setIsVideoLoading] = useState(true);
  const [videoLoadingStage, setVideoLoadingStage] = useState<
    'initing' | 'sourceChanging'
  >('initing');

  // 播放进度保存相关
  const saveIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const lastSaveTimeRef = useRef<number>(0);

  const artPlayerRef = useRef<any>(null);
  const artRef = useRef<HTMLDivElement | null>(null);

  // -----------------------------------------------------------------------------
  // 工具函数（Utils）
  // -----------------------------------------------------------------------------

  // 播放源优选函数
  const preferBestSource = async (
    sources: SearchResult[]
  ): Promise<SearchResult> => {
    if (sources.length === 1) return sources[0];

    // 将播放源均分为两批，并发测速各批，避免一次性过多请求
    const batchSize = Math.ceil(sources.length / 2);
    const allResults: Array<{
      source: SearchResult;
      testResult: { quality: string; loadSpeed: string; pingTime: number };
    } | null> = [];

    for (let start = 0; start < sources.length; start += batchSize) {
      const batchSources = sources.slice(start, start + batchSize);
      const batchResults = await Promise.all(
        batchSources.map(async (source) => {
          try {
            // 检查是否有第一集的播放地址
            if (!source.episodes || source.episodes.length === 0) {
              console.warn(`播放源 ${source.source_name} 没有可用的播放地址`);
              return null;
            }

            const episodeUrl =
              source.episodes.length > 1
                ? source.episodes[1]
                : source.episodes[0];
            const testResult = await getVideoResolutionFromM3u8(episodeUrl);

            return {
              source,
              testResult,
            };
          } catch (error) {
            return null;
          }
        })
      );
      allResults.push(...batchResults);
    }

    // 等待所有测速完成，包含成功和失败的结果
    // 保存所有测速结果到 precomputedVideoInfo，供 EpisodeSelector 使用（包含错误结果）
    const newVideoInfoMap = new Map<
      string,
      {
        quality: string;
        loadSpeed: string;
        pingTime: number;
        hasError?: boolean;
      }
    >();
    allResults.forEach((result, index) => {
      const source = sources[index];
      const sourceKey = `${source.source}-${source.id}`;

      if (result) {
        // 成功的结果
        newVideoInfoMap.set(sourceKey, result.testResult);
      }
    });

    // 过滤出成功的结果用于优选计算
    const successfulResults = allResults.filter(Boolean) as Array<{
      source: SearchResult;
      testResult: { quality: string; loadSpeed: string; pingTime: number };
    }>;

    setPrecomputedVideoInfo(newVideoInfoMap);

    if (successfulResults.length === 0) {
      console.warn('所有播放源测速都失败，使用第一个播放源');
      return sources[0];
    }

    // 找出所有有效速度的最大值，用于线性映射
    const validSpeeds = successfulResults
      .map((result) => {
        const speedStr = result.testResult.loadSpeed;
        if (speedStr === '未知' || speedStr === '测量中...') return 0;

        const match = speedStr.match(/^([\d.]+)\s*(KB\/s|MB\/s)$/);
        if (!match) return 0;

        const value = parseFloat(match[1]);
        const unit = match[2];
        return unit === 'MB/s' ? value * 1024 : value; // 统一转换为 KB/s
      })
      .filter((speed) => speed > 0);

    const maxSpeed = validSpeeds.length > 0 ? Math.max(...validSpeeds) : 1024; // 默认1MB/s作为基准

    // 找出所有有效延迟的最小值和最大值，用于线性映射
    const validPings = successfulResults
      .map((result) => result.testResult.pingTime)
      .filter((ping) => ping > 0);

    const minPing = validPings.length > 0 ? Math.min(...validPings) : 50;
    const maxPing = validPings.length > 0 ? Math.max(...validPings) : 1000;

    // 计算每个结果的评分
    const resultsWithScore = successfulResults.map((result) => ({
      ...result,
      score: calculateSourceScore(
        result.testResult,
        maxSpeed,
        minPing,
        maxPing
      ),
    }));

    // 按综合评分排序，选择最佳播放源
    resultsWithScore.sort((a, b) => b.score - a.score);

    console.log('播放源评分排序结果:');
    resultsWithScore.forEach((result, index) => {
      console.log(
        `${index + 1}. ${
          result.source.source_name
        } - 评分: ${result.score.toFixed(2)} (${result.testResult.quality}, ${
          result.testResult.loadSpeed
        }, ${result.testResult.pingTime}ms)`
      );
    });

    return resultsWithScore[0].source;
  };

  // 计算播放源综合评分
  const calculateSourceScore = (
    testResult: {
      quality: string;
      loadSpeed: string;
      pingTime: number;
    },
    maxSpeed: number,
    minPing: number,
    maxPing: number
  ): number => {
    let score = 0;

    // 分辨率评分 (40% 权重)
    const qualityScore = (() => {
      switch (testResult.quality) {
        case '4K':
          return 100;
        case '2K':
          return 85;
        case '1080p':
          return 75;
        case '720p':
          return 60;
        case '480p':
          return 40;
        case 'SD':
          return 20;
        default:
          return 0;
      }
    })();
    score += qualityScore * 0.4;

    // 下载速度评分 (40% 权重) - 基于最大速度线性映射
    const speedScore = (() => {
      const speedStr = testResult.loadSpeed;
      if (speedStr === '未知' || speedStr === '测量中...') return 30;

      // 解析速度值
      const match = speedStr.match(/^([\d.]+)\s*(KB\/s|MB\/s)$/);
      if (!match) return 30;

      const value = parseFloat(match[1]);
      const unit = match[2];
      const speedKBps = unit === 'MB/s' ? value * 1024 : value;

      // 基于最大速度线性映射，最高100分
      const speedRatio = speedKBps / maxSpeed;
      return Math.min(100, Math.max(0, speedRatio * 100));
    })();
    score += speedScore * 0.4;

    // 网络延迟评分 (20% 权重) - 基于延迟范围线性映射
    const pingScore = (() => {
      const ping = testResult.pingTime;
      if (ping <= 0) return 0; // 无效延迟给默认分

      // 如果所有延迟都相同，给满分
      if (maxPing === minPing) return 100;

      // 线性映射：最低延迟=100分，最高延迟=0分
      const pingRatio = (maxPing - ping) / (maxPing - minPing);
      return Math.min(100, Math.max(0, pingRatio * 100));
    })();
    score += pingScore * 0.2;

    return Math.round(score * 100) / 100; // 保留两位小数
  };

  // 更新视频地址
  const updateVideoUrl = (
    detailData: SearchResult | null,
    episodeIndex: number
  ) => {
    if (
      !detailData ||
      !detailData.episodes ||
      episodeIndex >= detailData.episodes.length
    ) {
      setVideoUrl('');
      return;
    }
    const newUrl = detailData?.episodes[episodeIndex] || '';
    if (newUrl !== videoUrl) {
      setVideoUrl(newUrl);
    }
  };

  const ensureVideoSource = (video: HTMLVideoElement | null, url: string) => {
    if (!video || !url) return;
    const sources = Array.from(video.getElementsByTagName('source'));
    const existed = sources.some((s) => s.src === url);
    if (!existed) {
      // 移除旧的 source，保持唯一
      sources.forEach((s) => s.remove());
      const sourceEl = document.createElement('source');
      sourceEl.src = url;
      video.appendChild(sourceEl);
    }

    // 始终允许远程播放（AirPlay / Cast）
    video.disableRemotePlayback = false;
    // 如果曾经有禁用属性，移除之
    if (video.hasAttribute('disableRemotePlayback')) {
      video.removeAttribute('disableRemotePlayback');
    }
  };

  // 去广告相关函数
  function filterAdsFromM3U8(m3u8Content: string): string {
    if (!m3u8Content) return '';

    // 按行分割M3U8内容
    const lines = m3u8Content.split('\n');
    const filteredLines = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // 只过滤#EXT-X-DISCONTINUITY标识
      if (!line.includes('#EXT-X-DISCONTINUITY')) {
        filteredLines.push(line);
      }
    }

    return filteredLines.join('\n');
  }

  class CustomHlsJsLoader extends Hls.DefaultConfig.loader {
    constructor(config: any) {
      super(config);
      const load = this.load.bind(this);
      this.load = function (context: any, config: any, callbacks: any) {
        // 拦截manifest和level请求
        if (
          (context as any).type === 'manifest' ||
          (context as any).type === 'level'
        ) {
          const onSuccess = callbacks.onSuccess;
          callbacks.onSuccess = function (
            response: any,
            stats: any,
            context: any
          ) {
            // 如果是m3u8文件，处理内容以移除广告分段
            if (response.data && typeof response.data === 'string') {
              // 过滤掉广告段 - 实现更精确的广告过滤逻辑
              response.data = filterAdsFromM3U8(response.data);
            }
            return onSuccess(response, stats, context, null);
          };
        }
        // 执行原始load方法
        load(context, config, callbacks);
      };
    }
  }

  // 当集数索引变化时自动更新视频地址
  useEffect(() => {
    updateVideoUrl(detail, currentEpisodeIndex);
  }, [detail, currentEpisodeIndex]);

  // 进入页面时并行拉取 TMDB 电影档案 + Cloudflare 流式并发探源
  useEffect(() => {
    const controller = new AbortController();

    const normalizeTitle = (str: string) =>
      str.replace(/[\s·：:，,。.\-!?！？()（）]/g, '').toLowerCase();

    const loadTmdbMetadata = async () => {
      try {
        let targetId = tmdbIdParam;
        let targetType: 'movie' | 'tv' = searchType === 'tv' ? 'tv' : 'movie';

        if (!targetId && videoTitleRef.current) {
          const searchRes = await searchTmdbClient(
            videoTitleRef.current,
            1,
            controller.signal
          );
          if (searchRes.configured && searchRes.list.length > 0) {
            const firstMatch =
              searchRes.list.find(
                (i) => !videoYearRef.current || i.year === videoYearRef.current
              ) || searchRes.list[0];
            if (firstMatch.tmdb_id) {
              targetId = String(firstMatch.tmdb_id);
              targetType = firstMatch.media_type || targetType;
            }
          }
        }

        if (targetId) {
          const detailRes = await fetchTmdbDetailClient(
            targetType,
            targetId,
            controller.signal
          );
          if (detailRes.configured && detailRes.detail) {
            const tmdbInfo = detailRes.detail;
            setTmdbDetail(tmdbInfo);
            if (!videoCover && tmdbInfo.poster) {
              setVideoCover(tmdbInfo.poster);
            }
            if (!resolvedImdbRate && tmdbInfo.imdb_id) {
              fetchImdbRatingsClient(
                [
                  {
                    id: String(tmdbInfo.id),
                    title: tmdbInfo.title,
                    original_title: tmdbInfo.original_title,
                    poster: tmdbInfo.poster,
                    rate: String(tmdbInfo.vote_average || ''),
                    year: tmdbInfo.year,
                    imdb_id: tmdbInfo.imdb_id,
                  },
                ],
                (ratings) => {
                  const info =
                    ratings[tmdbInfo.title] || Object.values(ratings)[0];
                  if (info?.imdbRating && info.imdbRating !== '暂无评分') {
                    setResolvedImdbRate(info.imdbRating);
                  }
                },
                controller.signal
              );
            }
          }
        }
      } catch {
        // TMDB 增强信息失败不影响播放
      }
    };

    const fetchSourcesData = async (
      primaryQuery: string
    ): Promise<SearchResult[]> => {
      try {
        setSourceSearchLoading(true);

        // 查询扩展网盘源（如果已配置）
        queryExternalProviders(primaryQuery, controller.signal)
          .then(({ cloudLinks: links, mediaResults }) => {
            if (controller.signal.aborted) return;
            if (links.length > 0) setCloudLinks(links);
            if (mediaResults.length > 0) {
              setAvailableSources((prev) => [...prev, ...mediaResults]);
            }
          })
          .catch(() => null);

        const queries = [primaryQuery, originalTitle].filter(Boolean);
        const rawResults = await streamSearchSources({
          queries,
          concurrency: 5,
          maxPages: 1,
          signal: controller.signal,
          onProgress: (prog) => {
            if (!controller.signal.aborted) setStreamProgress(prog);
          },
        });

        const normPrimary = normalizeTitle(
          videoTitleRef.current || primaryQuery
        );
        const normOrig = originalTitle ? normalizeTitle(originalTitle) : '';

        // 优先精确匹配片名+年份+类型
        let results = rawResults.filter((result: SearchResult) => {
          const normResult = normalizeTitle(result.title);
          const titleMatch =
            normResult === normPrimary || (normOrig && normResult === normOrig);
          const yearMatch = videoYearRef.current
            ? result.year === 'unknown' ||
              !result.year ||
              result.year.toLowerCase() === videoYearRef.current.toLowerCase()
            : true;
          const typeMatch = searchType
            ? (searchType === 'tv' && result.episodes.length > 1) ||
              (searchType === 'movie' && result.episodes.length >= 1)
            : true;
          return (
            titleMatch && yearMatch && typeMatch && result.episodes.length > 0
          );
        });

        // 若严格匹配为空，放宽到包含核心片名的可播结果
        if (results.length === 0) {
          results = rawResults.filter((result: SearchResult) => {
            const normResult = normalizeTitle(result.title);
            return (
              result.episodes.length > 0 &&
              (normResult.includes(normPrimary) ||
                normPrimary.includes(normResult))
            );
          });
        }

        if (results.length !== 0) {
          setAvailableSources(results);
          return results;
        }

        // 未获取到任何内容，fallback 使用 source + id
        if (!currentSource || !currentId) {
          return [];
        }

        const detailResponse = await fetch(
          `/api/detail?source=${currentSource}&id=${currentId}`,
          { signal: controller.signal }
        );
        if (!detailResponse.ok) {
          throw new Error('获取视频详情失败');
        }
        const detailData = (await detailResponse.json()) as SearchResult;
        results.push(detailData);
        setAvailableSources(results);
        return results;
      } catch (err) {
        if (!controller.signal.aborted) {
          setSourceSearchError(err instanceof Error ? err.message : '搜索失败');
          setAvailableSources([]);
        }
        return [];
      } finally {
        if (!controller.signal.aborted) {
          setSourceSearchLoading(false);
        }
      }
    };

    const initAll = async () => {
      if (!currentSource && !currentId && !videoTitle && !searchTitle) {
        setError('缺少必要参数');
        setLoading(false);
        return;
      }
      setLoading(true);
      setLoadingStage(currentSource && currentId ? 'fetching' : 'searching');
      setLoadingMessage(
        currentSource && currentId
          ? '正在获取影片详情与播放源...'
          : '正在并发探测全网可用播放源...'
      );

      // 并行启动 TMDB 档案加载
      loadTmdbMetadata();

      const sourcesInfo = await fetchSourcesData(searchTitle || videoTitle);
      if (controller.signal.aborted) return;

      if (sourcesInfo.length === 0) {
        setError('暂无可用直连播放源，请尝试手动搜索其他关键词或查看下方档案');
        setLoading(false);
        return;
      }

      let needLoadSource = currentSource;
      let needLoadId = currentId;
      if ((!currentSource && !currentId) || needPreferRef.current) {
        setLoadingStage('preferring');
        setLoadingMessage('正在对命中源进行测速优选...');

        const preferredSource = await preferBestSource(sourcesInfo);
        setNeedPrefer(false);
        setCurrentSource(preferredSource.source);
        setCurrentId(preferredSource.id);
        setVideoYear(preferredSource.year);
        needLoadSource = preferredSource.source;
        needLoadId = preferredSource.id;
      }

      const detailData =
        sourcesInfo.find(
          (source) =>
            source.source === needLoadSource &&
            source.id.toString() === needLoadId.toString()
        ) || sourcesInfo[0];

      if (!detailData) {
        setError('未找到匹配播放源');
        setLoading(false);
        return;
      }
      setVideoTitle(detailData.title || videoTitleRef.current);
      setVideoYear(detailData.year);
      setVideoCover(detailData.poster || initialPoster);
      setDetail(detailData);
      if (currentEpisodeIndex >= detailData.episodes.length) {
        setCurrentEpisodeIndex(0);
      }

      // 规范 URL 参数
      const newUrl = new URL(window.location.href);
      newUrl.searchParams.set('source', detailData.source);
      newUrl.searchParams.set('id', detailData.id);
      if (detailData.year) newUrl.searchParams.set('year', detailData.year);
      newUrl.searchParams.set('title', detailData.title);
      newUrl.searchParams.delete('prefer');
      window.history.replaceState({}, '', newUrl.toString());

      setLoadingStage('ready');
      setLoadingMessage('准备就绪，即将开播...');

      setTimeout(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }, 400);
    };

    initAll();
    return () => controller.abort();
  }, []);

  // 播放记录处理
  useEffect(() => {
    // 仅在初次挂载时检查播放记录
    const initFromHistory = async () => {
      if (!currentSource || !currentId) return;

      try {
        const allRecords = await getAllPlayRecords();
        const key = generateStorageKey(currentSource, currentId);
        const record = allRecords[key];

        if (record) {
          const targetIndex = record.index - 1;
          const targetTime = record.play_time;

          // 更新当前选集索引
          if (targetIndex !== currentEpisodeIndex) {
            setCurrentEpisodeIndex(targetIndex);
          }

          // 保存待恢复的播放进度，待播放器就绪后跳转
          resumeTimeRef.current = targetTime;
        }
      } catch (err) {
        console.error('读取播放记录失败:', err);
      }
    };

    initFromHistory();
  }, []);

  // 处理换源
  const handleSourceChange = async (
    newSource: string,
    newId: string,
    newTitle: string
  ) => {
    try {
      // 显示换源加载状态
      setVideoLoadingStage('sourceChanging');
      setIsVideoLoading(true);

      // 记录当前播放进度（仅在同一集数切换时恢复）
      const currentPlayTime = artPlayerRef.current?.currentTime || 0;
      console.log('换源前当前播放时间:', currentPlayTime);

      // 清除前一个历史记录
      if (currentSourceRef.current && currentIdRef.current) {
        try {
          await deletePlayRecord(
            currentSourceRef.current,
            currentIdRef.current
          );
          console.log('已清除前一个播放记录');
        } catch (err) {
          console.error('清除播放记录失败:', err);
        }
      }

      const newDetail = availableSources.find(
        (source) => source.source === newSource && source.id === newId
      );
      if (!newDetail) {
        setError('未找到匹配结果');
        return;
      }

      // 尝试跳转到当前正在播放的集数
      let targetIndex = currentEpisodeIndex;

      // 如果当前集数超出新源的范围，则跳转到第一集
      if (!newDetail.episodes || targetIndex >= newDetail.episodes.length) {
        targetIndex = 0;
      }

      // 如果仍然是同一集数且播放进度有效，则在播放器就绪后恢复到原始进度
      if (targetIndex !== currentEpisodeIndex) {
        resumeTimeRef.current = 0;
      } else if (
        (!resumeTimeRef.current || resumeTimeRef.current === 0) &&
        currentPlayTime > 1
      ) {
        resumeTimeRef.current = currentPlayTime;
      }

      // 更新URL参数（不刷新页面）
      const newUrl = new URL(window.location.href);
      newUrl.searchParams.set('source', newSource);
      newUrl.searchParams.set('id', newId);
      newUrl.searchParams.set('year', newDetail.year);
      window.history.replaceState({}, '', newUrl.toString());

      setVideoTitle(newDetail.title || newTitle);
      setVideoYear(newDetail.year);
      setVideoCover(newDetail.poster);
      setCurrentSource(newSource);
      setCurrentId(newId);
      setDetail(newDetail);
      setCurrentEpisodeIndex(targetIndex);
    } catch (err) {
      // 隐藏换源加载状态
      setIsVideoLoading(false);
      setError(err instanceof Error ? err.message : '换源失败');
    }
  };

  useEffect(() => {
    document.addEventListener('keydown', handleKeyboardShortcuts);
    return () => {
      document.removeEventListener('keydown', handleKeyboardShortcuts);
    };
  }, []);

  // ---------------------------------------------------------------------------
  // 集数切换
  // ---------------------------------------------------------------------------
  // 处理集数切换
  const handleEpisodeChange = (episodeNumber: number) => {
    if (episodeNumber >= 0 && episodeNumber < totalEpisodes) {
      // 在更换集数前保存当前播放进度
      if (artPlayerRef.current && artPlayerRef.current.paused) {
        saveCurrentPlayProgress();
      }
      setCurrentEpisodeIndex(episodeNumber);
    }
  };

  const handlePreviousEpisode = () => {
    const d = detailRef.current;
    const idx = currentEpisodeIndexRef.current;
    if (d && d.episodes && idx > 0) {
      if (artPlayerRef.current && !artPlayerRef.current.paused) {
        saveCurrentPlayProgress();
      }
      setCurrentEpisodeIndex(idx - 1);
    }
  };

  const handleNextEpisode = () => {
    const d = detailRef.current;
    const idx = currentEpisodeIndexRef.current;
    if (d && d.episodes && idx < d.episodes.length - 1) {
      if (artPlayerRef.current && !artPlayerRef.current.paused) {
        saveCurrentPlayProgress();
      }
      setCurrentEpisodeIndex(idx + 1);
    }
  };

  // ---------------------------------------------------------------------------
  // 键盘快捷键
  // ---------------------------------------------------------------------------
  // 处理全局快捷键
  const handleKeyboardShortcuts = (e: KeyboardEvent) => {
    // 忽略输入框中的按键事件
    if (
      (e.target as HTMLElement).tagName === 'INPUT' ||
      (e.target as HTMLElement).tagName === 'TEXTAREA'
    )
      return;

    // Alt + 左箭头 = 上一集
    if (e.altKey && e.key === 'ArrowLeft') {
      if (detailRef.current && currentEpisodeIndexRef.current > 0) {
        handlePreviousEpisode();
        e.preventDefault();
      }
    }

    // Alt + 右箭头 = 下一集
    if (e.altKey && e.key === 'ArrowRight') {
      const d = detailRef.current;
      const idx = currentEpisodeIndexRef.current;
      if (d && idx < d.episodes.length - 1) {
        handleNextEpisode();
        e.preventDefault();
      }
    }

    // 左箭头 = 快退
    if (!e.altKey && e.key === 'ArrowLeft') {
      if (artPlayerRef.current && artPlayerRef.current.currentTime > 5) {
        artPlayerRef.current.currentTime -= 10;
        e.preventDefault();
      }
    }

    // 右箭头 = 快进
    if (!e.altKey && e.key === 'ArrowRight') {
      if (
        artPlayerRef.current &&
        artPlayerRef.current.currentTime < artPlayerRef.current.duration - 5
      ) {
        artPlayerRef.current.currentTime += 10;
        e.preventDefault();
      }
    }

    // 上箭头 = 音量+
    if (e.key === 'ArrowUp') {
      if (artPlayerRef.current && artPlayerRef.current.volume < 1) {
        artPlayerRef.current.volume =
          Math.round((artPlayerRef.current.volume + 0.1) * 10) / 10;
        artPlayerRef.current.notice.show = `音量: ${Math.round(
          artPlayerRef.current.volume * 100
        )}`;
        e.preventDefault();
      }
    }

    // 下箭头 = 音量-
    if (e.key === 'ArrowDown') {
      if (artPlayerRef.current && artPlayerRef.current.volume > 0) {
        artPlayerRef.current.volume =
          Math.round((artPlayerRef.current.volume - 0.1) * 10) / 10;
        artPlayerRef.current.notice.show = `音量: ${Math.round(
          artPlayerRef.current.volume * 100
        )}`;
        e.preventDefault();
      }
    }

    // 空格 = 播放/暂停
    if (e.key === ' ') {
      if (artPlayerRef.current) {
        artPlayerRef.current.toggle();
        e.preventDefault();
      }
    }

    // f 键 = 切换全屏
    if (e.key === 'f' || e.key === 'F') {
      if (artPlayerRef.current) {
        artPlayerRef.current.fullscreen = !artPlayerRef.current.fullscreen;
        e.preventDefault();
      }
    }
  };

  // ---------------------------------------------------------------------------
  // 播放记录相关
  // ---------------------------------------------------------------------------
  // 保存播放进度
  const saveCurrentPlayProgress = async () => {
    if (
      !artPlayerRef.current ||
      !currentSourceRef.current ||
      !currentIdRef.current ||
      !videoTitleRef.current ||
      !detailRef.current?.source_name
    ) {
      return;
    }

    const player = artPlayerRef.current;
    const currentTime = player.currentTime || 0;
    const duration = player.duration || 0;

    // 如果播放时间太短（少于5秒）或者视频时长无效，不保存
    if (currentTime < 1 || !duration) {
      return;
    }

    try {
      await savePlayRecord(currentSourceRef.current, currentIdRef.current, {
        title: videoTitleRef.current,
        source_name: detailRef.current?.source_name || '',
        year: detailRef.current?.year,
        cover: detailRef.current?.poster || '',
        index: currentEpisodeIndexRef.current + 1, // 转换为1基索引
        total_episodes: detailRef.current?.episodes.length || 1,
        play_time: Math.floor(currentTime),
        total_time: Math.floor(duration),
        save_time: Date.now(),
        search_title: searchTitle,
      });

      lastSaveTimeRef.current = Date.now();
      console.log('播放进度已保存:', {
        title: videoTitleRef.current,
        episode: currentEpisodeIndexRef.current + 1,
        year: detailRef.current?.year,
        progress: `${Math.floor(currentTime)}/${Math.floor(duration)}`,
      });
    } catch (err) {
      console.error('保存播放进度失败:', err);
    }
  };

  useEffect(() => {
    // 页面即将卸载时保存播放进度
    const handleBeforeUnload = () => {
      saveCurrentPlayProgress();
    };

    // 页面可见性变化时保存播放进度
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        saveCurrentPlayProgress();
      }
    };

    // 添加事件监听器
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      // 清理事件监听器
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [currentEpisodeIndex, detail, artPlayerRef.current]);

  // 清理定时器
  useEffect(() => {
    return () => {
      if (saveIntervalRef.current) {
        clearInterval(saveIntervalRef.current);
      }
    };
  }, []);

  // ---------------------------------------------------------------------------
  // 收藏相关
  // ---------------------------------------------------------------------------
  // 每当 source 或 id 变化时检查收藏状态
  useEffect(() => {
    if (!currentSource || !currentId) return;
    (async () => {
      try {
        const fav = await isFavorited(currentSource, currentId);
        setFavorited(fav);
      } catch (err) {
        console.error('检查收藏状态失败:', err);
      }
    })();
  }, [currentSource, currentId]);

  // 监听收藏数据更新事件
  useEffect(() => {
    if (!currentSource || !currentId) return;

    const unsubscribe = subscribeToDataUpdates(
      'favoritesUpdated',
      (favorites: Record<string, any>) => {
        const key = generateStorageKey(currentSource, currentId);
        const isFav = !!favorites[key];
        setFavorited(isFav);
      }
    );

    return unsubscribe;
  }, [currentSource, currentId]);

  // 切换收藏
  const handleToggleFavorite = async () => {
    if (
      !videoTitleRef.current ||
      !detailRef.current ||
      !currentSourceRef.current ||
      !currentIdRef.current
    )
      return;

    try {
      const newState = await toggleFavorite(
        currentSourceRef.current,
        currentIdRef.current,
        {
          title: videoTitleRef.current,
          source_name: detailRef.current?.source_name || '',
          year: detailRef.current?.year,
          cover: detailRef.current?.poster || '',
          total_episodes: detailRef.current?.episodes.length || 1,
          save_time: Date.now(),
          search_title: searchTitle,
        }
      );
      setFavorited(newState);
    } catch (err) {
      console.error('切换收藏失败:', err);
    }
  };

  useEffect(() => {
    if (
      !Artplayer ||
      !Hls ||
      !videoUrl ||
      loading ||
      currentEpisodeIndex === null ||
      !artRef.current
    ) {
      return;
    }

    // 确保选集索引有效
    if (
      !detail ||
      !detail.episodes ||
      currentEpisodeIndex >= detail.episodes.length ||
      currentEpisodeIndex < 0
    ) {
      setError(`选集索引无效，当前共 ${totalEpisodes} 集`);
      return;
    }

    if (!videoUrl) {
      setError('视频地址无效');
      return;
    }
    console.log(videoUrl);

    // 检测是否为WebKit浏览器
    const isWebkit =
      typeof window !== 'undefined' &&
      typeof (window as any).webkitConvertPointFromNodeToPage === 'function';

    // 非WebKit浏览器且播放器已存在，使用switch方法切换
    if (!isWebkit && artPlayerRef.current) {
      artPlayerRef.current.switch = videoUrl;
      artPlayerRef.current.title = `${videoTitle} - 第${
        currentEpisodeIndex + 1
      }集`;
      artPlayerRef.current.poster = videoCover;
      if (artPlayerRef.current?.video) {
        ensureVideoSource(
          artPlayerRef.current.video as HTMLVideoElement,
          videoUrl
        );
      }
      return;
    }

    // WebKit浏览器或首次创建：销毁之前的播放器实例并创建新的
    if (artPlayerRef.current) {
      if (artPlayerRef.current.video && artPlayerRef.current.video.hls) {
        artPlayerRef.current.video.hls.destroy();
      }
      // 销毁播放器实例
      artPlayerRef.current.destroy();
      artPlayerRef.current = null;
    }

    try {
      // 创建新的播放器实例
      Artplayer.PLAYBACK_RATE = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
      Artplayer.USE_RAF = true;

      artPlayerRef.current = new Artplayer({
        container: artRef.current,
        url: videoUrl,
        poster: videoCover,
        volume: 0.7,
        isLive: false,
        muted: false,
        autoplay: true,
        pip: true,
        autoSize: false,
        autoMini: false,
        screenshot: false,
        setting: true,
        loop: false,
        flip: false,
        playbackRate: true,
        aspectRatio: false,
        fullscreen: true,
        fullscreenWeb: true,
        subtitleOffset: false,
        miniProgressBar: false,
        mutex: true,
        playsInline: true,
        autoPlayback: false,
        airplay: true,
        theme: '#22c55e',
        lang: 'zh-cn',
        hotkey: false,
        fastForward: true,
        autoOrientation: true,
        lock: true,
        moreVideoAttr: {
          crossOrigin: 'anonymous',
        },
        // HLS 支持配置
        customType: {
          m3u8: function (video: HTMLVideoElement, url: string) {
            if (!Hls) {
              console.error('HLS.js 未加载');
              return;
            }

            if (video.hls) {
              video.hls.destroy();
            }
            const hls = new Hls({
              debug: false, // 关闭日志
              enableWorker: true, // WebWorker 解码，降低主线程压力
              lowLatencyMode: true, // 开启低延迟 LL-HLS

              /* 缓冲/内存相关 */
              maxBufferLength: 30, // 前向缓冲最大 30s，过大容易导致高延迟
              backBufferLength: 30, // 仅保留 30s 已播放内容，避免内存占用
              maxBufferSize: 60 * 1000 * 1000, // 约 60MB，超出后触发清理

              /* 自定义loader */
              loader: blockAdEnabledRef.current
                ? CustomHlsJsLoader
                : Hls.DefaultConfig.loader,
            });

            hls.loadSource(url);
            hls.attachMedia(video);
            video.hls = hls;

            ensureVideoSource(video, url);

            hls.on(Hls.Events.ERROR, function (event: any, data: any) {
              console.error('HLS Error:', event, data);
              if (data.fatal) {
                switch (data.type) {
                  case Hls.ErrorTypes.NETWORK_ERROR:
                    console.log('网络错误，尝试恢复...');
                    hls.startLoad();
                    break;
                  case Hls.ErrorTypes.MEDIA_ERROR:
                    console.log('媒体错误，尝试恢复...');
                    hls.recoverMediaError();
                    break;
                  default:
                    console.log('无法恢复的错误');
                    hls.destroy();
                    break;
                }
              }
            });
          },
        },
        icons: {
          loading:
            '<img src="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI1MCIgaGVpZ2h0PSI1MCIgdmlld0JveD0iMCAwIDUwIDUwIj48cGF0aCBkPSJNMjUuMjUxIDYuNDYxYy0xMC4zMTggMC0xOC42ODMgOC4zNjUtMTguNjgzIDE4LjY4M2g0LjA2OGMwLTguMDcgNi41NDUtMTQuNjE1IDE0LjYxNS0xNC42MTVWNi40NjF6IiBmaWxsPSIjMDA5Njg4Ij48YW5pbWF0ZVRyYW5zZm9ybSBhdHRyaWJ1dGVOYW1lPSJ0cmFuc2Zvcm0iIGF0dHJpYnV0ZVR5cGU9IlhNTCIgZHVyPSIxcyIgZnJvbT0iMCAyNSAyNSIgcmVwZWF0Q291bnQ9ImluZGVmaW5pdGUiIHRvPSIzNjAgMjUgMjUiIHR5cGU9InJvdGF0ZSIvPjwvcGF0aD48L3N2Zz4=">',
        },
        settings: [
          {
            html: blockAdEnabled ? '关闭去广告' : '开启去广告',
            icon: '<text x="50%" y="50%" font-size="20" font-weight="bold" text-anchor="middle" dominant-baseline="middle" fill="#ffffff">AD</text>',
            tooltip: blockAdEnabled ? '当前开启' : '当前关闭',
            onClick() {
              const newVal = !blockAdEnabled;
              try {
                localStorage.setItem('enable_blockad', String(newVal));
                if (artPlayerRef.current) {
                  resumeTimeRef.current = artPlayerRef.current.currentTime;
                  if (
                    artPlayerRef.current.video &&
                    artPlayerRef.current.video.hls
                  ) {
                    artPlayerRef.current.video.hls.destroy();
                  }
                  artPlayerRef.current.destroy();
                  artPlayerRef.current = null;
                }
                setBlockAdEnabled(newVal);
              } catch (_) {
                // ignore
              }
              return newVal ? '当前开启' : '当前关闭';
            },
          },
        ],
        // 控制栏配置
        controls: [
          {
            position: 'left',
            index: 13,
            html: '<i class="art-icon flex"><svg width="22" height="22" viewBox="0 0 22 22" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" fill="currentColor"/></svg></i>',
            tooltip: '播放下一集',
            click: function () {
              handleNextEpisode();
            },
          },
        ],
      });

      // 监听播放器事件
      artPlayerRef.current.on('ready', () => {
        setError(null);
      });

      artPlayerRef.current.on('video:volumechange', () => {
        lastVolumeRef.current = artPlayerRef.current.volume;
      });

      // 监听视频可播放事件，这时恢复播放进度更可靠
      artPlayerRef.current.on('video:canplay', () => {
        // 若存在需要恢复的播放进度，则跳转
        if (resumeTimeRef.current && resumeTimeRef.current > 0) {
          try {
            const duration = artPlayerRef.current.duration || 0;
            let target = resumeTimeRef.current;
            if (duration && target >= duration - 2) {
              target = Math.max(0, duration - 5);
            }
            artPlayerRef.current.currentTime = target;
            console.log('成功恢复播放进度到:', resumeTimeRef.current);
          } catch (err) {
            console.warn('恢复播放进度失败:', err);
          }
        }
        resumeTimeRef.current = null;

        setTimeout(() => {
          if (
            Math.abs(artPlayerRef.current.volume - lastVolumeRef.current) > 0.01
          ) {
            artPlayerRef.current.volume = lastVolumeRef.current;
          }
          artPlayerRef.current.notice.show = '';
        }, 0);

        // 隐藏换源加载状态
        setIsVideoLoading(false);
      });

      artPlayerRef.current.on('error', (err: any) => {
        console.error('播放器错误:', err);
        if (artPlayerRef.current.currentTime > 0) {
          return;
        }
      });

      // 监听视频播放结束事件，自动播放下一集
      artPlayerRef.current.on('video:ended', () => {
        const d = detailRef.current;
        const idx = currentEpisodeIndexRef.current;
        if (d && d.episodes && idx < d.episodes.length - 1) {
          setTimeout(() => {
            setCurrentEpisodeIndex(idx + 1);
          }, 1000);
        }
      });

      artPlayerRef.current.on('video:timeupdate', () => {
        const now = Date.now();
        if (
          now - lastSaveTimeRef.current >
          (process.env.NEXT_PUBLIC_STORAGE_TYPE === 'd1' ? 10000 : 5000)
        ) {
          saveCurrentPlayProgress();
          lastSaveTimeRef.current = now;
        }
      });

      artPlayerRef.current.on('pause', () => {
        saveCurrentPlayProgress();
      });

      if (artPlayerRef.current?.video) {
        ensureVideoSource(
          artPlayerRef.current.video as HTMLVideoElement,
          videoUrl
        );
      }
    } catch (err) {
      console.error('创建播放器失败:', err);
      setError('播放器初始化失败');
    }
  }, [Artplayer, Hls, videoUrl, loading, blockAdEnabled]);

  // 当组件卸载时清理定时器
  useEffect(() => {
    return () => {
      if (saveIntervalRef.current) {
        clearInterval(saveIntervalRef.current);
      }
    };
  }, []);

  const handleCopyStreamUrl = async () => {
    if (!videoUrl) return;
    try {
      await navigator.clipboard.writeText(videoUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const renderTmdbArchiveSection = () => {
    const displayPoster = tmdbDetail?.poster || videoCover || initialPoster;
    const displayTitle = tmdbDetail?.title || videoTitle || '影片档案';
    const displayOriginalTitle = tmdbDetail?.original_title || originalTitle;
    const displayOverview = tmdbDetail?.overview || detail?.desc;
    const displayYear = tmdbDetail?.year || detail?.year || videoYear;
    const displayTmdbRate =
      tmdbDetail?.vote_average && tmdbDetail.vote_average > 0
        ? String(tmdbDetail.vote_average)
        : initialRate;

    if (!displayTitle && !displayPoster && !displayOverview) return null;

    return (
      <div className='space-y-8 mt-4'>
        {/* 外部网盘扩展源匹配（如果有） */}
        {cloudLinks.length > 0 && (
          <section className='p-4 sm:p-5 rounded-2xl apple-glass space-y-3'>
            <div className='flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white'>
              <Cloud className='w-4 h-4 text-blue-500' />
              <span>网盘 / 外部扩展源匹配 ({cloudLinks.length})</span>
            </div>
            <div className='grid grid-cols-1 md:grid-cols-2 gap-2.5'>
              {cloudLinks.map((link, idx) => (
                <a
                  key={idx}
                  href={link.url}
                  target='_blank'
                  rel='noopener noreferrer'
                  className='flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-black/[0.04] hover:bg-black/[0.08] dark:bg-white/[0.06] dark:hover:bg-white/[0.12] transition-colors'
                >
                  <div className='min-w-0'>
                    <p className='text-xs font-medium text-gray-900 dark:text-white truncate'>
                      {link.title}
                    </p>
                    <p className='text-[11px] text-gray-500 dark:text-gray-400 mt-0.5'>
                      {link.providerName}
                      {link.driveType ? ` · ${link.driveType}` : ''}
                      {link.password ? ` · 提取码: ${link.password}` : ''}
                    </p>
                  </div>
                  <ExternalLink className='w-3.5 h-3.5 text-blue-500 flex-shrink-0' />
                </a>
              ))}
            </div>
          </section>
        )}

        {/* 电影档案主卡片 */}
        <section className='p-5 sm:p-7 rounded-2xl apple-glass'>
          <div className='grid grid-cols-1 md:grid-cols-4 gap-6'>
            {/* 左侧竖版海报 */}
            <div className='hidden md:block md:col-span-1'>
              <div className='aspect-[2/3] rounded-2xl overflow-hidden bg-black/10 dark:bg-white/5 shadow-lg ring-1 ring-black/5 dark:ring-white/10'>
                {displayPoster ? (
                  <img
                    src={processImageUrl(displayPoster)}
                    alt={displayTitle}
                    className='w-full h-full object-cover'
                  />
                ) : (
                  <div className='w-full h-full flex items-center justify-center text-xs text-gray-400'>
                    暂无海报
                  </div>
                )}
              </div>
            </div>

            {/* 右侧详尽档案 */}
            <div className='md:col-span-3 flex flex-col gap-3'>
              <div className='flex items-start justify-between gap-4'>
                <div>
                  <h2 className='text-2xl sm:text-3xl font-bold tracking-tight text-gray-900 dark:text-white flex items-center gap-3'>
                    <span>{displayTitle}</span>
                    {detail && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleFavorite();
                        }}
                        className='hover:scale-110 transition-transform'
                        title={favorited ? '取消收藏' : '加入收藏'}
                      >
                        <FavoriteIcon filled={favorited} />
                      </button>
                    )}
                  </h2>
                  {displayOriginalTitle &&
                    displayOriginalTitle !== displayTitle && (
                      <p className='text-sm text-gray-500 dark:text-gray-400 mt-0.5'>
                        {displayOriginalTitle}
                      </p>
                    )}
                </div>
              </div>

              {/* 评分与标签行 */}
              <div className='flex flex-wrap items-center gap-2 text-xs'>
                {resolvedImdbRate && resolvedImdbRate !== '暂无评分' && (
                  <span className='px-2 py-0.5 rounded-md bg-[#f5c518] text-black font-black'>
                    IMDb {resolvedImdbRate}
                  </span>
                )}
                {displayTmdbRate && displayTmdbRate !== '暂无评分' && (
                  <span className='px-2.5 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 font-semibold'>
                    TMDB ★ {displayTmdbRate}
                  </span>
                )}
                {displayYear && (
                  <span className='px-2.5 py-0.5 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-gray-700 dark:text-gray-300'>
                    {displayYear}
                  </span>
                )}
                {tmdbDetail?.runtime && (
                  <span className='px-2.5 py-0.5 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-gray-700 dark:text-gray-300'>
                    {tmdbDetail.runtime} 分钟
                  </span>
                )}
                {tmdbDetail?.countries?.map((c) => (
                  <span
                    key={c}
                    className='px-2.5 py-0.5 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-gray-700 dark:text-gray-300'
                  >
                    {c}
                  </span>
                ))}
                {tmdbDetail?.genres?.map((g) => (
                  <span
                    key={g}
                    className='px-2.5 py-0.5 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-gray-700 dark:text-gray-300'
                  >
                    {g}
                  </span>
                ))}
                {detail?.source_name && (
                  <span className='px-2.5 py-0.5 rounded-full border border-black/15 dark:border-white/20 text-gray-600 dark:text-gray-300'>
                    当前线路: {detail.source_name}
                  </span>
                )}
              </div>

              {tmdbDetail?.tagline && (
                <p className='text-sm italic text-gray-500 dark:text-gray-400'>
                  “{tmdbDetail.tagline}”
                </p>
              )}

              {tmdbDetail?.directors && tmdbDetail.directors.length > 0 && (
                <p className='text-xs text-gray-600 dark:text-gray-300'>
                  <span className='text-gray-400 mr-2'>导演 / 主创:</span>
                  {tmdbDetail.directors.join(' / ')}
                </p>
              )}

              {displayOverview ? (
                <p className='text-sm leading-relaxed text-gray-700 dark:text-gray-300 whitespace-pre-line'>
                  {displayOverview}
                </p>
              ) : (
                <div className='space-y-2 pt-1 animate-pulse'>
                  <div className='h-3.5 w-full rounded bg-black/5 dark:bg-white/10' />
                  <div className='h-3.5 w-5/6 rounded bg-black/5 dark:bg-white/10' />
                  <div className='h-3.5 w-2/3 rounded bg-black/5 dark:bg-white/10' />
                </div>
              )}

              {/* 演职员表 */}
              {tmdbDetail?.cast && tmdbDetail.cast.length > 0 && (
                <div className='pt-3'>
                  <h3 className='text-xs font-semibold text-gray-500 dark:text-gray-400 mb-3'>
                    演职员阵容
                  </h3>
                  <div className='flex gap-3 overflow-x-auto pb-2 scrollbar-hide'>
                    {tmdbDetail.cast.map((actor) => (
                      <div
                        key={actor.id}
                        className='flex-shrink-0 w-16 sm:w-20 text-center'
                      >
                        <div className='w-14 h-14 sm:w-16 sm:h-16 mx-auto rounded-full overflow-hidden bg-black/10 dark:bg-white/10 ring-1 ring-black/5 dark:ring-white/10'>
                          {actor.profile_path ? (
                            <img
                              src={processImageUrl(actor.profile_path)}
                              alt={actor.name}
                              className='w-full h-full object-cover'
                            />
                          ) : (
                            <div className='w-full h-full flex items-center justify-center text-xs text-gray-400'>
                              {actor.name.slice(0, 1)}
                            </div>
                          )}
                        </div>
                        <p className='mt-1.5 text-[11px] font-medium text-gray-900 dark:text-gray-100 truncate'>
                          {actor.name}
                        </p>
                        {actor.character && (
                          <p className='text-[10px] text-gray-500 dark:text-gray-400 truncate'>
                            {actor.character}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 相似影片推荐 */}
        {tmdbDetail?.recommendations &&
          tmdbDetail.recommendations.length > 0 && (
            <section>
              <h3 className='text-lg font-semibold text-gray-900 dark:text-white mb-4'>
                更多相似推荐
              </h3>
              <div className='grid grid-cols-3 sm:grid-cols-[repeat(auto-fill,_minmax(9.5rem,_1fr))] gap-4'>
                {tmdbDetail.recommendations.map((rec) => (
                  <div key={rec.id} className='w-full'>
                    <VideoCard
                      from='douban'
                      title={rec.title}
                      original_title={rec.original_title}
                      poster={rec.poster}
                      douban_id={rec.id}
                      tmdb_id={rec.tmdb_id}
                      media_type={rec.media_type}
                      year={rec.year}
                      rate={rec.rate}
                    />
                  </div>
                ))}
              </div>
            </section>
          )}
      </div>
    );
  };

  return (
    <PageLayout activePath='/play'>
      {/* 顶部柔和剧照氛围光晕 */}
      {tmdbDetail?.backdrop && (
        <div className='pointer-events-none fixed inset-x-0 top-0 h-[52vh] -z-10 opacity-25 dark:opacity-30 overflow-hidden'>
          <img
            src={processImageUrl(tmdbDetail.backdrop)}
            alt=''
            className='w-full h-full object-cover blur-2xl scale-105'
          />
          <div className='absolute inset-0 bg-gradient-to-b from-transparent to-[#f5f5f7] dark:to-black' />
        </div>
      )}

      <div className='max-w-[1440px] mx-auto flex flex-col gap-4 py-4 px-4 sm:px-8'>
        {/* 第一行：影片标题 */}
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <h1 className='text-xl sm:text-2xl font-bold tracking-tight text-gray-900 dark:text-white'>
            {videoTitle || tmdbDetail?.title || '影片标题'}
            {totalEpisodes > 1 && (
              <span className='text-gray-500 dark:text-gray-400 font-medium text-base sm:text-lg'>
                {` · 第 ${currentEpisodeIndex + 1} 集`}
              </span>
            )}
          </h1>

          {/* 桌面端折叠控制 */}
          <button
            onClick={() =>
              setIsEpisodeSelectorCollapsed(!isEpisodeSelectorCollapsed)
            }
            className='hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full apple-glass text-xs font-medium text-gray-700 dark:text-gray-200 hover:opacity-85 transition-opacity'
          >
            <span>
              {isEpisodeSelectorCollapsed ? '展开选集与线路' : '影院宽屏模式'}
            </span>
          </button>
        </div>

        {/* 第二行：播放器模块（含内置探源/测速进度层）与右侧选集面板 */}
        <div
          className={`grid gap-4 lg:h-[520px] xl:h-[640px] transition-all duration-300 ${
            isEpisodeSelectorCollapsed
              ? 'grid-cols-1'
              : 'grid-cols-1 md:grid-cols-4'
          }`}
        >
          <div
            className={`h-full rounded-2xl overflow-hidden shadow-2xl ring-1 ring-black/10 dark:ring-white/10 ${
              isEpisodeSelectorCollapsed ? 'col-span-1' : 'md:col-span-3'
            }`}
          >
            <div className='relative w-full h-[260px] sm:h-[360px] lg:h-full bg-black'>
              {/* 播放器背景封面（探源/报错时作氛围底图） */}
              {(loading || error) &&
                (tmdbDetail?.backdrop || videoCover || initialPoster) && (
                  <img
                    src={processImageUrl(
                      tmdbDetail?.backdrop || videoCover || initialPoster
                    )}
                    alt=''
                    className='absolute inset-0 w-full h-full object-cover opacity-30 blur-md scale-105 pointer-events-none'
                  />
                )}

              <div ref={artRef} className='w-full h-full' />

              {/* 阶段一：正在播放器模块内探源与测速优选（图1样式直接嵌入播放器框内） */}
              {loading && (
                <div className='absolute inset-0 z-30 flex items-center justify-center p-4 bg-black/55 backdrop-blur-md'>
                  <div className='w-full max-w-sm rounded-3xl apple-glass p-6 sm:p-7 text-center shadow-2xl space-y-4'>
                    <div className='w-10 h-10 mx-auto rounded-full border-2 border-blue-500 border-t-transparent animate-spin' />
                    <div className='space-y-1'>
                      <h3 className='text-base sm:text-lg font-semibold text-gray-900 dark:text-white truncate'>
                        {videoTitle || tmdbDetail?.title || '正在准备影片'}
                      </h3>
                      <p className='text-xs sm:text-sm text-gray-600 dark:text-gray-300'>
                        {loadingMessage}
                      </p>
                      {streamProgress && loadingStage === 'searching' && (
                        <p className='text-[11px] text-blue-500 font-medium'>
                          并发探源 {streamProgress.completed}/
                          {streamProgress.total}
                          {streamProgress.currentSite
                            ? ` · ${streamProgress.currentSite}`
                            : ''}
                        </p>
                      )}
                    </div>
                    <div className='w-full bg-black/10 dark:bg-white/15 rounded-full h-1.5 overflow-hidden'>
                      <div
                        className='h-full bg-blue-500 rounded-full transition-all duration-500'
                        style={{
                          width:
                            loadingStage === 'searching' ||
                            loadingStage === 'fetching'
                              ? '40%'
                              : loadingStage === 'preferring'
                              ? '78%'
                              : '100%',
                        }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* 阶段二：未找到直连播放源时，在播放器框内温和提示，下方简介档案仍完整可看 */}
              {!loading && error && (
                <div className='absolute inset-0 z-30 flex items-center justify-center p-4 bg-black/65 backdrop-blur-md'>
                  <div className='w-full max-w-sm rounded-3xl apple-glass p-6 text-center shadow-2xl space-y-4'>
                    <div className='space-y-1.5'>
                      <h3 className='text-base font-semibold text-gray-900 dark:text-white'>
                        暂未命中自动直连源
                      </h3>
                      <p className='text-xs text-gray-600 dark:text-gray-300'>
                        {error}
                      </p>
                    </div>
                    <div className='flex flex-wrap justify-center gap-2'>
                      {videoTitle && (
                        <button
                          onClick={() =>
                            router.push(
                              `/search?q=${encodeURIComponent(videoTitle)}`
                            )
                          }
                          className='px-4 py-2 rounded-full bg-gray-900 text-white dark:bg-white dark:text-black text-xs font-semibold hover:opacity-90'
                        >
                          去流式搜索页手选
                        </button>
                      )}
                      <button
                        onClick={() => window.location.reload()}
                        className='px-4 py-2 rounded-full bg-black/10 dark:bg-white/15 text-xs font-medium text-gray-800 dark:text-gray-200'
                      >
                        重试一次
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 阶段三：视频缓冲或换源遮罩 */}
              {!loading && !error && isVideoLoading && (
                <div className='absolute inset-0 bg-black/75 backdrop-blur-md flex items-center justify-center z-30'>
                  <div className='text-center space-y-3'>
                    <div className='w-9 h-9 mx-auto rounded-full border-2 border-white border-t-transparent animate-spin' />
                    <p className='text-sm font-medium text-white'>
                      {videoLoadingStage === 'sourceChanging'
                        ? '正在切换播放线路...'
                        : '正在缓冲视频流...'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div
            className={`h-[300px] lg:h-full md:overflow-hidden ${
              isEpisodeSelectorCollapsed ? 'lg:hidden' : 'md:col-span-1'
            }`}
          >
            <EpisodeSelector
              totalEpisodes={totalEpisodes}
              value={currentEpisodeIndex + 1}
              onChange={handleEpisodeChange}
              onSourceChange={handleSourceChange}
              currentSource={currentSource}
              currentId={currentId}
              videoTitle={searchTitle || videoTitle}
              availableSources={availableSources}
              sourceSearchLoading={sourceSearchLoading}
              sourceSearchError={sourceSearchError}
              precomputedVideoInfo={precomputedVideoInfo}
            />
          </div>
        </div>

        {/* 外部播放器一键唤起栏 */}
        {videoUrl && (
          <div className='flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl apple-glass'>
            <div className='flex flex-wrap items-center gap-2'>
              <span className='text-xs font-medium text-gray-500 dark:text-gray-400 mr-1'>
                外部播放器:
              </span>
              {EXTERNAL_PLAYERS.map((player) => (
                <a
                  key={player.id}
                  href={player.buildUrl(videoUrl, videoTitle)}
                  className='inline-flex items-center gap-1 px-3 py-1 rounded-full bg-black/[0.05] hover:bg-black/[0.1] dark:bg-white/[0.08] dark:hover:bg-white/[0.15] text-xs font-medium text-gray-800 dark:text-gray-200 transition-colors'
                  title={`在 ${player.name} (${player.platform}) 中打开`}
                >
                  <span>{player.name}</span>
                </a>
              ))}
            </div>

            <button
              onClick={handleCopyStreamUrl}
              className='inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/[0.05] hover:bg-black/[0.1] dark:bg-white/[0.08] dark:hover:bg-white/[0.15] text-xs font-medium text-gray-800 dark:text-gray-200 transition-colors'
            >
              {copiedUrl ? (
                <>
                  <Check className='w-3.5 h-3.5 text-emerald-500' />
                  <span>已复制直链</span>
                </>
              ) : (
                <>
                  <Copy className='w-3.5 h-3.5' />
                  <span>复制 m3u8 直链</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* 影视详尽档案 + 演职员 + 网盘扩展源 + 相似推荐（进入页面立刻呈现） */}
        {renderTmdbArchiveSection()}
      </div>
    </PageLayout>
  );
}

// FavoriteIcon 组件
const FavoriteIcon = ({ filled }: { filled: boolean }) => {
  if (filled) {
    return (
      <svg
        className='h-7 w-7'
        viewBox='0 0 24 24'
        xmlns='http://www.w3.org/2000/svg'
      >
        <path
          d='M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z'
          fill='#ef4444' /* Tailwind red-500 */
          stroke='#ef4444'
          strokeWidth='2'
          strokeLinecap='round'
          strokeLinejoin='round'
        />
      </svg>
    );
  }
  return (
    <Heart className='h-7 w-7 stroke-[1] text-gray-600 dark:text-gray-300' />
  );
};

export default function PlayPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <PlayPageClient />
    </Suspense>
  );
}

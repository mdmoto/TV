import { AdminConfig } from './admin.types';

// 播放记录数据结构
export interface PlayRecord {
  title: string;
  source_name: string;
  cover: string;
  year: string;
  index: number; // 第几集
  total_episodes: number; // 总集数
  play_time: number; // 播放进度（秒）
  total_time: number; // 总进度（秒）
  save_time: number; // 记录保存时间（时间戳）
  search_title?: string; // 搜索时使用的标题
}

// 收藏数据结构
export interface Favorite {
  source_name: string;
  total_episodes: number; // 总集数
  title: string;
  year: string;
  cover: string;
  save_time: number; // 记录保存时间（时间戳）
  search_title?: string; // 搜索时使用的标题
}

// 存储接口
export interface IStorage {
  // 播放记录相关
  getPlayRecord(userName: string, key: string): Promise<PlayRecord | null>;
  setPlayRecord(
    userName: string,
    key: string,
    record: PlayRecord
  ): Promise<void>;
  getAllPlayRecords(userName: string): Promise<{ [key: string]: PlayRecord }>;
  deletePlayRecord(userName: string, key: string): Promise<void>;

  // 收藏相关
  getFavorite(userName: string, key: string): Promise<Favorite | null>;
  setFavorite(userName: string, key: string, favorite: Favorite): Promise<void>;
  getAllFavorites(userName: string): Promise<{ [key: string]: Favorite }>;
  deleteFavorite(userName: string, key: string): Promise<void>;

  // 用户相关
  registerUser(userName: string, password: string): Promise<void>;
  verifyUser(userName: string, password: string): Promise<boolean>;
  // 检查用户是否存在（无需密码）
  checkUserExist(userName: string): Promise<boolean>;
  // 修改用户密码
  changePassword(userName: string, newPassword: string): Promise<void>;
  // 删除用户（包括密码、搜索历史、播放记录、收藏夹）
  deleteUser(userName: string): Promise<void>;

  // 搜索历史相关
  getSearchHistory(userName: string): Promise<string[]>;
  addSearchHistory(userName: string, keyword: string): Promise<void>;
  deleteSearchHistory(userName: string, keyword?: string): Promise<void>;

  // 用户列表
  getAllUsers(): Promise<string[]>;

  // 管理员配置相关
  getAdminConfig(): Promise<AdminConfig | null>;
  setAdminConfig(config: AdminConfig): Promise<void>;
}

// 搜索结果数据结构
export interface SearchResult {
  id: string;
  title: string;
  poster: string;
  episodes: string[];
  source: string;
  source_name: string;
  class?: string;
  year: string;
  desc?: string;
  type_name?: string;
  douban_id?: number;
  imdb_rate?: string;
  imdb_id?: string;
}

// 豆瓣 / 统一卡片数据结构
export interface DoubanItem {
  id: string;
  title: string;
  original_title?: string;
  poster: string;
  backdrop?: string;
  overview?: string;
  rate: string;
  year?: string;
  imdb_rate?: string;
  imdb_id?: string;
  tmdb_id?: number;
  media_type?: 'movie' | 'tv';
  genres?: string[];
}

export interface DoubanResult {
  code: number;
  message: string;
  list: DoubanItem[];
  hasMore?: boolean;
}

// TMDB 详情与演职员数据结构
export interface TmdbCastMember {
  id: number;
  name: string;
  character?: string;
  profile_path?: string;
}

export interface TmdbSeason {
  id: number;
  season_number: number;
  name: string;
  episode_count: number;
  air_date?: string;
  poster_path?: string;
  overview?: string;
}

export interface TmdbDetail {
  id: number;
  media_type: 'movie' | 'tv';
  title: string;
  original_title: string;
  overview: string;
  poster: string;
  backdrop: string;
  release_date: string;
  year: string;
  runtime?: number;
  vote_average: number;
  vote_count: number;
  genres: string[];
  countries: string[];
  imdb_id?: string;
  imdb_rate?: string;
  tagline?: string;
  status?: string;
  number_of_seasons?: number;
  number_of_episodes?: number;
  seasons?: TmdbSeason[];
  cast: TmdbCastMember[];
  directors: string[];
  recommendations: DoubanItem[];
}

// 可插拔外部扩展源配置（例如网盘搜索 API / 自定义 JSON）
export interface ExternalProviderConfig {
  id: string;
  name: string;
  type: 'pansou' | 'custom_json';
  endpoint: string;
  enabled: boolean;
}

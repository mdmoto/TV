export interface ExternalPlayerOption {
  id: string;
  name: string;
  platform: string;
  buildUrl: (streamUrl: string, title?: string) => string;
}

export const EXTERNAL_PLAYERS: ExternalPlayerOption[] = [
  {
    id: 'iina',
    name: 'IINA',
    platform: 'macOS',
    buildUrl: (url) => `iina://weblink?url=${encodeURIComponent(url)}`,
  },
  {
    id: 'infuse',
    name: 'Infuse',
    platform: 'Apple',
    buildUrl: (url) =>
      `infuse://x-callback-url/play?url=${encodeURIComponent(url)}`,
  },
  {
    id: 'vidhub',
    name: 'VidHub',
    platform: 'Apple / Android',
    buildUrl: (url) =>
      `open-vidhub://x-callback-url/open?url=${encodeURIComponent(url)}`,
  },
  {
    id: 'potplayer',
    name: 'PotPlayer',
    platform: 'Windows',
    buildUrl: (url) => `potplayer://${url}`,
  },
  {
    id: 'outplayer',
    name: 'Outplayer',
    platform: 'iOS',
    buildUrl: (url) => `outplayer://${url}`,
  },
  {
    id: 'vlc',
    name: 'VLC',
    platform: '全平台',
    buildUrl: (url) => `vlc://${url}`,
  },
];

export const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const NOTIFIED_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_CACHED_MESSAGES = 50;

export const STORAGE_KEYS = Object.freeze({
  settings: 'veyspr.settings',
  addresses: 'veyspr.addresses',
  activeAddressId: 'veyspr.activeAddressId',
  cache: 'veyspr.messageCache',
  notified: 'veyspr.notified',
});

export const DEFAULT_SETTINGS = Object.freeze({
  theme: 'system',
  autoRefresh: false,
  refreshMinutes: 5,
  notifications: false,
  password: Object.freeze({
    length: 20,
    lowercase: true,
    uppercase: true,
    digits: true,
    symbols: true,
  }),
});

export function mergeSettings(stored = {}) {
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    password: { ...DEFAULT_SETTINGS.password, ...(stored.password || {}) },
  };
}

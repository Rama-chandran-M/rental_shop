const parseNumberEnv = (val: string | undefined, fallback: number): number => {
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
};

const API_URL_STORAGE_KEY = 'toolrent_api_base_url';
const defaultApiBaseUrl =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api';

export const serverUrlStorage = {
  get: (): string => {
    const saved = localStorage.getItem(API_URL_STORAGE_KEY)?.trim();
    return saved || defaultApiBaseUrl;
  },
  set: (url: string) => {
    const cleaned = url.trim().replace(/\/+$/, '');
    if (cleaned) {
      localStorage.setItem(API_URL_STORAGE_KEY, cleaned);
    }
  },
  reset: () => localStorage.removeItem(API_URL_STORAGE_KEY),
  getDefault: () => defaultApiBaseUrl,
};

export const env = {
  apiBaseUrl: defaultApiBaseUrl,
  shopName: import.meta.env.VITE_SHOP_NAME || 'Mechanical Tool Rentals',
  currencySymbol: import.meta.env.VITE_CURRENCY_SYMBOL || '₹',
  rentalRules: {
    baseDayHours: parseNumberEnv(import.meta.env.VITE_BASE_DAY_HOURS, 24),
    graceHours: parseNumberEnv(import.meta.env.VITE_GRACE_HOURS, 2),
    minRentalDays: parseNumberEnv(import.meta.env.VITE_MIN_RENTAL_DAYS, 1),
  },
};

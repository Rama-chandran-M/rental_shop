const parseNumberEnv = (val: string | undefined, fallback: number): number => {
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
};

export const env = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api',
  shopName: import.meta.env.VITE_SHOP_NAME || 'Mechanical Tool Rentals',
  currencySymbol: import.meta.env.VITE_CURRENCY_SYMBOL || '₹',
  rentalRules: {
    baseDayHours: parseNumberEnv(import.meta.env.VITE_BASE_DAY_HOURS, 24),
    graceHours: parseNumberEnv(import.meta.env.VITE_GRACE_HOURS, 2),
    minRentalDays: parseNumberEnv(import.meta.env.VITE_MIN_RENTAL_DAYS, 1),
  },
};

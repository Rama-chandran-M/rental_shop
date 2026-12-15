export interface AppConfig {
  port: number;
  apiPrefix: string;
  mongodbUri: string;
  corsOrigin: string;
  shopName: string;
  currencySymbol: string;
  billPrefix: string;
  seedDefaultTools: boolean;
  rental: {
    baseDayHours: number;
    graceHours: number;
    minRentalDays: number;
  };
}

const parsePositiveInt = (value: string | undefined, fallback: number): number => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const parseNonNegativeInt = (value: string | undefined, fallback: number): number => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
};

export default (): AppConfig => ({
  port: parsePositiveInt(process.env.PORT, 4000),
  apiPrefix: process.env.API_PREFIX?.trim() || 'api',
  mongodbUri: process.env.MONGODB_URI?.trim() || 'mongodb://127.0.0.1:27017/tool_rent_shop',
  corsOrigin: process.env.CORS_ORIGIN?.trim() || 'http://localhost:5173',
  shopName: process.env.SHOP_NAME?.trim() || 'Mechanical Tool Rentals',
  currencySymbol: process.env.CURRENCY_SYMBOL?.trim() || '₹',
  billPrefix: process.env.BILL_PREFIX?.trim() || 'BILL',
  seedDefaultTools: (process.env.SEED_DEFAULT_TOOLS ?? 'true').toLowerCase() === 'true',
  rental: {
    baseDayHours: parsePositiveInt(process.env.BASE_DAY_HOURS, 24),
    graceHours: parseNonNegativeInt(process.env.GRACE_HOURS, 2),
    minRentalDays: parsePositiveInt(process.env.MIN_RENTAL_DAYS, 1),
  },
});

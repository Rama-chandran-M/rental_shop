import { env } from '../config/env';

async function devRequest<T>(path: string, method: 'POST' | 'DELETE'): Promise<T> {
  const res = await fetch(`${env.apiBaseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Dev tools request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const devToolsApi = {
  clearAllData: () =>
    devRequest<{
      deletedBills: number;
      deletedTools: number;
      deletedCounters: number;
    }>('/dev-tools/clear-all', 'DELETE'),
  injectDummyBills: (count = 300) =>
    devRequest<{ insertedBills: number; toolsAvailable: number }>(
      `/dev-tools/seed-dummy-bills?count=${count}`,
      'POST',
    ),
};

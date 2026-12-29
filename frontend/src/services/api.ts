import { serverUrlStorage } from '../config/env';
import {
  AuthResponse,
  AuthUser,
  Bill,
  DashboardStats,
  IdCardType,
  PaymentMethod,
  PublicConfig,
  Tool,
} from '../types';

const TOKEN_STORAGE_KEY = 'toolrent_auth_token';

let unauthorizedHandler: (() => void) | null = null;

export const authStorage = {
  getToken: (): string | null => localStorage.getItem(TOKEN_STORAGE_KEY),
  setToken: (token: string) => localStorage.setItem(TOKEN_STORAGE_KEY, token),
  clearToken: () => localStorage.removeItem(TOKEN_STORAGE_KEY),
  setUnauthorizedHandler: (handler: (() => void) | null) => {
    unauthorizedHandler = handler;
  },
};

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token = authStorage.getToken();
  const res = await fetch(`${serverUrlStorage.get()}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/signup')) {
      authStorage.clearToken();
      unauthorizedHandler?.();
    }
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (Array.isArray(body?.message)) {
        message = body.message.join(', ');
      } else if (body?.message) {
        message = body.message;
      }
    } catch {
      // ignore json parse failure
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

export const api = {
  getConfig: () => request<PublicConfig>('/config'),

  // Auth
  signUp: (payload: {
    fullName: string;
    username: string;
    pin: string;
    confirmPin: string;
  }) =>
    request<AuthResponse>('/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { username: string; pin: string }) =>
    request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getMe: () => request<AuthUser>('/auth/me'),

  // Tools
  getTools: (params?: { search?: string; activeOnly?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.activeOnly) qs.set('activeOnly', 'true');
    const query = qs.toString();
    return request<Tool[]>(`/tools${query ? `?${query}` : ''}`);
  },
  createTool: (payload: {
    name: string;
    category?: string;
    dailyRate: number;
    description?: string;
  }) =>
    request<Tool>('/tools', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTool: (
    id: string,
    payload: Partial<{
      name: string;
      category: string;
      dailyRate: number;
      description: string;
      isActive: boolean;
    }>,
  ) =>
    request<Tool>(`/tools/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTool: (id: string) =>
    request<{ deleted: boolean }>(`/tools/${id}`, { method: 'DELETE' }),

  // Bills
  getDashboardStats: () => request<DashboardStats>('/bills/stats'),
  previewNextBillNo: (dateIso?: string) => {
    const qs = dateIso ? `?date=${encodeURIComponent(dateIso)}` : '';
    return request<{ nextBillNo: string }>(`/bills/next-bill-no${qs}`);
  },
  getBills: (params?: {
    search?: string;
    status?: string;
    createdFrom?: string;
    createdTo?: string;
    asOf?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params?.createdFrom) qs.set('createdFrom', params.createdFrom);
    if (params?.createdTo) qs.set('createdTo', params.createdTo);
    if (params?.asOf) qs.set('asOf', params.asOf);
    const query = qs.toString();
    return request<Bill[]>(`/bills${query ? `?${query}` : ''}`);
  },
  getBill: (id: string, asOf?: string) => {
    const qs = asOf ? `?asOf=${encodeURIComponent(asOf)}` : '';
    return request<Bill>(`/bills/${id}${qs}`);
  },
  createBill: (payload: {
    billNo?: string;
    customerName: string;
    customerAddress: string;
    mobileNumber: string;
    idCardType: IdCardType;
    idCardNumber?: string;
    rentedAt: string;
    items: Array<{ toolId: string; quantity: number }>;
    advanceAmount?: number;
    advancePaymentMethod?: PaymentMethod;
    notes?: string;
  }) =>
    request<Bill>('/bills', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAndReturnBill: (
    id: string,
    payload: {
      returnedAt: string;
      returns: Array<{ itemId: string; quantity: number }>;
      amountCollected: number;
      paymentMethod?: PaymentMethod;
      paymentNote?: string;
    },
  ) =>
    request<Bill>(`/bills/${id}/return`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  addPayment: (
    id: string,
    payload: {
      amount: number;
      method: PaymentMethod;
      paidAt?: string;
      note?: string;
    },
  ) =>
    request<Bill>(`/bills/${id}/payments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updatePayment: (
    billId: string,
    paymentId: string,
    payload: {
      amount?: number;
      method?: PaymentMethod;
      paidAt?: string;
      note?: string;
      returns?: Array<{ itemId: string; quantity: number }>;
    },
  ) =>
    request<Bill>(`/bills/${billId}/payments/${paymentId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deletePayment: (billId: string, paymentId: string) =>
    request<Bill>(`/bills/${billId}/payments/${paymentId}`, {
      method: 'DELETE',
    }),
};

import { Capacitor } from '@capacitor/core';
import { localApi } from './localApi';

// The Android app is phone-only: data stays on the phone and there is no
// server or sign-in. VITE_LOCAL_MODE=1 runs the website the same way (for testing).
export const IS_LOCAL = Capacitor.isNativePlatform() || import.meta.env.VITE_LOCAL_MODE === '1';

// On the web the API is on the same site ('/api'). The Android APK has no
// server of its own, so it is built with VITE_API_BASE_URL pointing at the
// deployed site, e.g. https://your-project.vercel.app
export const API_ORIGIN = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
export const API_BASE = `${API_ORIGIN}/api`;

function getToken() {
  return localStorage.getItem('penny_token') || '';
}

export async function request(endpoint, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    ...(options.headers || {})
  };

  const res = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    // If not json
  }

  if (!res.ok) {
    const errorMsg = data?.error || `Request failed with status ${res.status}`;
    const err = new Error(errorMsg);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}

const remoteApi = {
  auth: {
    login: (email, password) => request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
    register: (email, password, name) => request('/auth/register', { method: 'POST', body: JSON.stringify({ email, password, name }) }),
    getMe: () => request('/auth/me')
  },
  sms: {
    getConfig: () => request('/sms/config'),
    saveConfig: (config) => request('/sms/config', { method: 'POST', body: JSON.stringify(config) }),
    sync: (messages, options) => request('/sms/sync', { method: 'POST', body: JSON.stringify({ messages, ...(options?.reread ? { reread: true } : {}) }) }),
    demo: () => request('/sms/demo', { method: 'POST' }),
    createForwarding: (timeZone) => request('/sms/forwarding', { method: 'POST', body: JSON.stringify({ timeZone }) }),
    disableForwarding: () => request('/sms/forwarding', { method: 'DELETE' })
  },
  data: {
    delete: (sourceOnly) => request('/data/delete', { method: 'POST', body: JSON.stringify({ sourceOnly }) })
  },
  transactions: {
    list: (params = {}) => {
      const q = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') {
          q.append(k, v);
        }
      });
      const qs = q.toString() ? `?${q.toString()}` : '';
      return request(`/transactions${qs}`);
    },
    create: (txData) => request('/transactions', { method: 'POST', body: JSON.stringify(txData) }),
    update: (id, updates) => request(`/transactions/${id}`, { method: 'PUT', body: JSON.stringify(updates) }),
    delete: (id) => request(`/transactions/${id}`, { method: 'DELETE' }),
    approve: (id) => request(`/transactions/${id}/approve`, { method: 'POST' }),
    clearAll: () => request('/transactions/clear-all', { method: 'POST' })
  },
  reports: {
    get: () => request('/reports')
  },
  goals: {
    get: () => request('/budget-goals'),
    save: (goalData) => request('/budget-goals', { method: 'POST', body: JSON.stringify(goalData) })
  }
};

export const api = IS_LOCAL ? localApi : remoteApi;

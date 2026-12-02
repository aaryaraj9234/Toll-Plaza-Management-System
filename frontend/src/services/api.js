import axios from 'axios';
import { handleLocalBackendRequest } from './localBackend';

export const IS_STATIC_MODE =
  import.meta.env.VITE_STATIC_MODE !== 'false' &&
  (import.meta.env.VITE_STATIC_MODE === 'true' ||
    import.meta.env.VITE_STATIC_DEMO === 'true' ||
    import.meta.env.PROD ||
    (typeof window !== 'undefined' && window.location.hostname.endsWith('github.io')));

const baseURL = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
  baseURL,
  timeout: 15000,
  ...(IS_STATIC_MODE
    ? {
        adapter: async (config) => {
          try {
            return await handleLocalBackendRequest(config);
          } catch (err) {
            const wrapped = new Error(err.message);
            wrapped.config = config;
            wrapped.response = {
              status: err.status || 400,
              data: {
                success: false,
                error: {
                  code: err.code || 'REQUEST_ERROR',
                  message: err.message,
                  details: err.details || null,
                },
              },
            };
            throw wrapped;
          }
        },
      }
    : {}),
});

let tokenMemory = sessionStorage.getItem('tpms_token') || null;

export function setAuthToken(token) {
  tokenMemory = token;
  if (token) {
    sessionStorage.setItem('tpms_token', token);
  } else {
    sessionStorage.removeItem('tpms_token');
  }
}

export function getAuthToken() {
  return tokenMemory;
}

api.interceptors.request.use((config) => {
  if (tokenMemory) {
    config.headers.Authorization = `Bearer ${tokenMemory}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !error.config?.url?.includes('/auth/login')) {
      setAuthToken(null);
      window.dispatchEvent(new CustomEvent('tpms-unauthorized'));
    }
    const message =
      error.response?.data?.error?.message ||
      error.message ||
      'An unexpected error occurred';
    const errCode = error.response?.data?.error?.code || 'REQUEST_ERROR';
    const details = error.response?.data?.error?.details || null;
    const enriched = new Error(message);
    enriched.code = errCode;
    enriched.status = error.response?.status;
    enriched.details = details;
    return Promise.reject(enriched);
  }
);

export default api;

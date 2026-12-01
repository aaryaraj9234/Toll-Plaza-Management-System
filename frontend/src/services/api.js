import axios from 'axios';

const baseURL = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
  baseURL,
  timeout: 15000,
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

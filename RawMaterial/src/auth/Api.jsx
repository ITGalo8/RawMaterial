import axios from 'axios';
import { toText } from '../utils/toText';

const Api = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  withCredentials: true,
});

let isRefreshing = false;
let failedRequestsQueue = [];

// Request interceptor
Api.interceptors.request.use((config) => {
  const token = localStorage.getItem('accessToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Response interceptor
Api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Pages show this message as it is, and React crashes when it is an object: always make it text
    const data = error.response?.data;
    if (data && typeof data === 'object' && data.message && typeof data.message === 'object') {
      data.message = toText(data.message);
    }

    // A wrong password also gives 401: there is no session to refresh, and the login page shows the error
    const isLogin = String(originalRequest?.url || '').includes('/auth/login');

    if (error.response?.status === 401 && !isLogin && !originalRequest._retry) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          originalRequest._retry = true;
          failedRequestsQueue.push({ retry: () => resolve(Api(originalRequest)), reject });
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshToken = localStorage.getItem('refreshToken');
        if (!refreshToken) {
          throw new Error('No refresh token available');
        }

        const response = await axios.post(
          `${import.meta.env.VITE_API_URL}/auth/validateRefreshToken`,
          { refreshToken },
          { withCredentials: true }
        );

        const { accessToken, refreshToken: newRefreshToken } = response.data.data;

        localStorage.setItem('accessToken', accessToken);
        localStorage.setItem('refreshToken', newRefreshToken);

        Api.defaults.headers.Authorization = `Bearer ${accessToken}`;

        failedRequestsQueue.forEach((request) => request.retry());
        failedRequestsQueue = [];

        return Api(originalRequest);
      } catch (refreshError) {
        // Requests waiting for the new token must not hang
        failedRequestsQueue.forEach((request) => request.reject(refreshError));
        failedRequestsQueue = [];
        localStorage.removeItem('accessToken');
        localStorage.removeItem('refreshToken');
        window.location.href = '/';
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

export default Api;

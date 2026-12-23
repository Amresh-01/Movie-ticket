const API_URL = import.meta.env?.VITE_API_URL || 'http://localhost:5000/api';

export interface ApiResponse<T = any> {
  success: boolean;
  status?: number;
  data?: T;
  error?: {
    message: string;
    code: string;
    details?: any;
  };
}

export const getAuthToken = (): string | null => {
  return localStorage.getItem('token');
};

export const setAuthToken = (token: string): void => {
  localStorage.setItem('token', token);
};

export const removeAuthToken = (): void => {
  localStorage.removeItem('token');
};

export const apiRequest = async <T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> => {
  const token = getAuthToken();
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}${endpoint}`, { ...options, headers });
  } catch {
    return { success: false, error: { code: 'NETWORK_ERROR', message: 'Could not connect. Try again.' } };
  }

  const data = await response.json().catch(() => null);
  if (response.status === 401 && token && token === getAuthToken() &&
      (!endpoint.startsWith('/auth/') || endpoint === '/auth/me')) {
    removeAuthToken();
    window.dispatchEvent(new Event('session-expired'));
  }
  if (!response.ok) {
    // Also accept the previous envelope during staggered frontend/backend deploys.
    return {
      success: false, status: response.status,
      error: {
        code: data?.error?.code ?? data?.code ?? 'HTTP_ERROR',
        message: data?.error?.message ?? data?.message ?? `Request failed (${response.status}).`,
        details: data?.error?.details ?? data?.errors,
      },
    };
  }
  if (data?.success !== true || !Object.prototype.hasOwnProperty.call(data, 'data')) {
    return { success: false, status: response.status,
      error: { code: 'INVALID_RESPONSE', message: 'Unexpected server response. Try again.' } };
  }
  return { ...data, status: response.status };
};

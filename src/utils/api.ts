export interface AuthDebugMeta {
  storage: string;
  totalUsers: number;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  debug?: AuthDebugMeta;

  constructor(message: string, status: number, code?: string, debug?: AuthDebugMeta) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.debug = debug;
  }
}

export const AUTH_TOKEN_STORAGE_KEY = 'locora_session_token';

export function getStoredAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    return val && val.trim().length > 0 ? val : null;
  } catch {
    return null;
  }
}

export function saveStoredAuthToken(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota/privacy-mode errors; HttpOnly cookie remains primary
  }
}

export function clearStoredAuthToken(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Lightweight API fetch wrapper that attaches the Bearer token when available,
 * supports both JSON and multipart FormData payloads, and parses JSON error messages & codes cleanly.
 */
export async function apiRequest<T>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string | null;
    timeoutMs?: number;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'LocalBusinessMarketplace',
  };
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

  if (options.body !== undefined && !isFormData) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 15000;
  const timeoutId =
    typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      credentials: 'include',
      signal: controller.signal,
      body:
        options.body === undefined
          ? undefined
          : isFormData
            ? (options.body as FormData)
            : JSON.stringify(options.body),
    });
  } catch (err) {
    const isAbort =
      err instanceof Error && (err.name === 'AbortError' || err.message.includes('aborted'));
    if (isAbort) {
      throw new ApiError(
        'The request timed out while contacting the server. Please check your connection and try again.',
        408,
        'TIMEOUT'
      );
    }
    throw new ApiError(
      'Unable to reach the server right now. Please check your internet connection and retry.',
      0,
      'NETWORK_ERROR'
    );
  } finally {
    if (typeof window !== 'undefined') {
      window.clearTimeout(timeoutId);
    } else {
      clearTimeout(timeoutId);
    }
  }

  const rawText = await response.text().catch(() => '');
  let data: {
    error?: string;
    code?: string;
    debug?: AuthDebugMeta;
  } & T = {} as {
    error?: string;
    code?: string;
    debug?: AuthDebugMeta;
  } & T;

  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      if (!response.ok) {
        throw new ApiError(
          response.status >= 500
            ? 'The server is temporarily unavailable. Please try again in a moment.'
            : `Request failed with status ${response.status}`,
          response.status,
          response.status >= 500 ? 'STORAGE_ERROR' : undefined
        );
      }
    }
  }

  if (!response.ok) {
    throw new ApiError(
      data.error ||
        (response.status >= 500
          ? 'The server encountered an error loading your data. Please try again.'
          : `Request failed with status ${response.status}`),
      response.status,
      data.code,
      data.debug
    );
  }

  return data;
}

/**
 * Multipart/JSON request helper using XMLHttpRequest so the UI can display
 * real upload byte progress (0-100%) and recover cleanly from slow-network timeouts.
 */
export function apiRequestWithProgress<T>(
  url: string,
  options: {
    method?: string;
    body?: FormData;
    token?: string | null;
    timeoutMs?: number;
    onUploadProgress?: (percent: number) => void;
  } = {}
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(options.method ?? 'POST', url, true);
    xhr.withCredentials = true;
    xhr.timeout = options.timeoutMs ?? 30000;
    xhr.setRequestHeader('X-Requested-With', 'LocalBusinessMarketplace');
    if (options.token) {
      xhr.setRequestHeader('Authorization', `Bearer ${options.token}`);
    }

    if (xhr.upload && options.onUploadProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
          options.onUploadProgress?.(pct);
        }
      };
    }

    xhr.onload = () => {
      let data: { error?: string; code?: string; debug?: AuthDebugMeta } & T = {} as {
        error?: string;
        code?: string;
        debug?: AuthDebugMeta;
      } & T;
      try {
        data = JSON.parse(xhr.responseText || '{}');
      } catch {
        // leave empty
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        options.onUploadProgress?.(100);
        resolve(data);
      } else {
        reject(
          new ApiError(
            data.error || `Request failed with status ${xhr.status}`,
            xhr.status || 500,
            data.code,
            data.debug
          )
        );
      }
    };

    xhr.onerror = () => {
      reject(
        new ApiError(
          'Network error while saving your shop. Please check your internet connection and try again.',
          0,
          'NETWORK_ERROR'
        )
      );
    };

    xhr.ontimeout = () => {
      reject(
        new ApiError(
          'Request timed out on a slow connection. Your form details are still safe—please try again.',
          408,
          'TIMEOUT'
        )
      );
    };

    xhr.send(options.body ?? null);
  });
}

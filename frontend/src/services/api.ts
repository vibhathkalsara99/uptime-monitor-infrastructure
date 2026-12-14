import type { IMonitorsResponse, ILogsResponse, IMonitor } from '../types/monitor';

const API_BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api/monitors';

export interface ApiErrorPayload {
  status?: string;
  code?: string;
  message?: string;
  requestId?: string;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly requestId?: string;

  constructor(message: string, status: number, code = 'API_ERROR', requestId?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

export interface FetchMonitorsOptions {
  page?: number;
  limit?: number;
  signal?: AbortSignal;
}

export interface FetchMonitorLogsOptions {
  page?: number;
  limit?: number;
  signal?: AbortSignal;
}

const safeParseJson = async <T>(res: Response): Promise<T | null> => {
  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    return null;
  }
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
};

const throwApiError = async (res: Response, fallbackMessage: string): Promise<never> => {
  const payload = await safeParseJson<ApiErrorPayload>(res);
  const requestId = payload?.requestId ?? res.headers.get('x-request-id') ?? undefined;
  const code = payload?.code ?? `HTTP_${res.status}`;
  const message = payload?.message ?? `${fallbackMessage} (HTTP ${res.status})`;
  throw new ApiError(message, res.status, code, requestId);
};

export const fetchMonitors = async (
  options: FetchMonitorsOptions = {},
): Promise<IMonitorsResponse> => {
  const params = new URLSearchParams();
  if (options.page !== undefined) {
    params.set('page', String(options.page));
  }
  if (options.limit !== undefined) {
    params.set('limit', String(options.limit));
  }
  const query = params.toString();
  const url = query ? `${API_BASE_URL}?${query}` : API_BASE_URL;

  const res = await fetch(url, { signal: options.signal });
  if (!res.ok) {
    await throwApiError(res, 'Failed to fetch monitors');
  }
  const json = await safeParseJson<IMonitorsResponse>(res);
  if (!json) {
    throw new ApiError(
      'Received unexpected non-JSON response from API.',
      res.status,
      'INVALID_JSON',
    );
  }
  return json;
};

export const fetchMonitorLogs = async (
  id: string,
  limitOrOptions: number | FetchMonitorLogsOptions = 50,
): Promise<ILogsResponse> => {
  const opts: FetchMonitorLogsOptions =
    typeof limitOrOptions === 'number' ? { limit: limitOrOptions } : limitOrOptions;

  const params = new URLSearchParams();
  params.set('limit', String(opts.limit ?? 50));
  if (opts.page !== undefined) {
    params.set('page', String(opts.page));
  }

  const res = await fetch(`${API_BASE_URL}/${id}/logs?${params.toString()}`, {
    signal: opts.signal,
  });
  if (!res.ok) {
    await throwApiError(res, 'Failed to fetch monitor logs');
  }
  const json = await safeParseJson<ILogsResponse>(res);
  if (!json) {
    throw new ApiError(
      'Received unexpected non-JSON response from API.',
      res.status,
      'INVALID_JSON',
    );
  }
  return json;
};

export const createMonitor = async (data: Partial<IMonitor>): Promise<IMonitor> => {
  const res = await fetch(API_BASE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    await throwApiError(res, 'Failed to create monitor');
  }
  const json = await safeParseJson<{ status: string; data: IMonitor }>(res);
  if (!json?.data) {
    throw new ApiError('Received invalid monitor response from API.', res.status, 'INVALID_JSON');
  }
  return json.data;
};

export const updateMonitor = async (id: string, data: Partial<IMonitor>): Promise<IMonitor> => {
  const res = await fetch(`${API_BASE_URL}/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    await throwApiError(res, 'Failed to update monitor');
  }
  const json = await safeParseJson<{ status: string; data: IMonitor }>(res);
  if (!json?.data) {
    throw new ApiError('Received invalid monitor response from API.', res.status, 'INVALID_JSON');
  }
  return json.data;
};

export const deleteMonitor = async (id: string): Promise<void> => {
  const res = await fetch(`${API_BASE_URL}/${id}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    await throwApiError(res, 'Failed to delete monitor');
  }
};

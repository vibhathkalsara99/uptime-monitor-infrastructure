import type { UrlPolicyOptions } from './urlPolicy';

export const ERROR_CATEGORIES = [
  'NONE',
  'HTTP_STATUS_MISMATCH',
  'TIMEOUT',
  'DNS_ERROR',
  'CONNECTION_ERROR',
  'TLS_ERROR',
  'REDIRECT_LIMIT',
  'SSRF_BLOCKED',
  'RESPONSE_TOO_LARGE',
  'CANCELLED',
  'UNKNOWN',
] as const;

export type ErrorCategory = (typeof ERROR_CATEGORIES)[number];

export const RETRIABLE_ERROR_CATEGORIES: ReadonlySet<ErrorCategory> = new Set<ErrorCategory>([
  'TIMEOUT',
  'DNS_ERROR',
  'CONNECTION_ERROR',
]);

export interface ProbeOptions {
  readonly url: string;
  readonly expectedStatusCode: number;
  readonly timeoutMs: number;
  readonly maxRedirects?: number;
  readonly maxResponseBytes?: number;
  readonly signal?: AbortSignal;
  readonly policy?: UrlPolicyOptions;
  readonly userAgent?: string;
  readonly headers?: Readonly<Record<string, string>>;
}

export interface ProbeResult {
  readonly isUp: boolean;
  readonly statusCode?: number;
  readonly responseTimeMs: number;
  readonly startedAt: Date;
  readonly completedAt: Date;
  readonly errorCategory: ErrorCategory;
  readonly errorMessage?: string;
  readonly redirectCount: number;
  readonly finalUrl?: string;
  readonly bytesRead: number;
}

export interface MonitorCheckJob {
  readonly monitorId: string;
  readonly scheduledFor: Date;
  readonly workerId: string;
  readonly attempt: number;
}

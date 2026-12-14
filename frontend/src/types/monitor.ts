export type MonitorStatus = 'UP' | 'DOWN' | 'UNKNOWN';

export type ErrorCategory =
  | 'NONE'
  | 'HTTP_STATUS_MISMATCH'
  | 'TIMEOUT'
  | 'DNS_ERROR'
  | 'CONNECTION_ERROR'
  | 'TLS_ERROR'
  | 'REDIRECT_LIMIT'
  | 'SSRF_BLOCKED'
  | 'RESPONSE_TOO_LARGE'
  | 'CANCELLED'
  | 'UNKNOWN';

export interface IMonitor {
  _id: string;
  name: string;
  url: string;
  intervalMinutes: number;
  status: MonitorStatus;
  expectedStatusCode: number;
  timeoutMs: number;
  isActive: boolean;
  lastCheckedAt?: string;
  nextCheckAt?: string;
  failureThreshold?: number;
  recoveryThreshold?: number;
  consecutiveFailures?: number;
  consecutiveSuccesses?: number;
  lastTransitionAt?: string;
  lastErrorCategory?: ErrorCategory;
  lastResponseTimeMs?: number;
  uptimePercentage: number;
  webhookUrl?: string;
  alertEmail?: string;
  createdAt: string;
  updatedAt: string;
}

export interface IPingLog {
  _id: string;
  monitorId: string;
  statusCode?: number;
  responseTimeMs: number;
  isUp: boolean;
  errorCategory?: ErrorCategory;
  errorMessage?: string;
  startedAt?: string;
  completedAt?: string;
  redirectCount?: number;
  workerId?: string;
  timestamp: string;
}

export interface ISystemSummary {
  totalMonitors: number;
  activeMonitors: number;
  upMonitors: number;
  downMonitors: number;
  overallUptimePercentage: number;
}

export interface ISlaStats {
  totalPings: number;
  successfulPings: number;
  failedPings: number;
  slaUptimePercentage: number;
  averageResponseTimeMs: number;
}

export interface IPaginationMetadata {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface IMonitorsResponse {
  status: 'success' | 'error';
  summary: ISystemSummary;
  pagination?: IPaginationMetadata;
  data: IMonitor[];
  message?: string;
}

export interface ILogsResponse {
  status: 'success' | 'error';
  sla: ISlaStats;
  pagination?: IPaginationMetadata;
  data: IPingLog[];
  message?: string;
}

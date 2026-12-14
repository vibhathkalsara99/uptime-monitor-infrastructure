import type { Request, Response } from 'express';
import { isValidObjectId } from 'mongoose';
import { getEnvConfig } from '../config/env';
import { Monitor, PingLog } from '../models';
import { getScheduleLifecycleHook } from '../monitoring/scheduleLifecycle';
import {
  SsrfPolicyError,
  validateAndResolveTarget,
  type DnsResolver,
} from '../monitoring/urlPolicy';
import { AppError } from '../utils/appError';

interface CreateMonitorBody {
  name?: string;
  url?: string;
  intervalMinutes?: number;
  expectedStatusCode?: number;
  timeoutMs?: number;
  failureThreshold?: number;
  recoveryThreshold?: number;
  webhookUrl?: string;
  alertEmail?: string;
}

interface UpdateMonitorBody {
  name?: string;
  url?: string;
  intervalMinutes?: number;
  expectedStatusCode?: number;
  timeoutMs?: number;
  failureThreshold?: number;
  recoveryThreshold?: number;
  isActive?: boolean;
  webhookUrl?: string;
  alertEmail?: string;
}

interface PaginationMetadata {
  readonly page: number;
  readonly limit: number;
  readonly totalItems: number;
  readonly totalPages: number;
  readonly hasNextPage: boolean;
  readonly hasPreviousPage: boolean;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

let customDnsResolver: DnsResolver | undefined;

export const setMonitorTargetDnsResolver = (resolver?: DnsResolver): void => {
  customDnsResolver = resolver;
};

export const resetMonitorTargetDnsResolver = (): void => {
  customDnsResolver = undefined;
};

const parsePagination = (
  req: Request,
  defaultLimit: number,
  maxLimit: number,
): { readonly page: number; readonly limit: number; readonly skip: number } => {
  const rawPage = typeof req.query.page === 'string' ? req.query.page : '1';
  const rawLimit = typeof req.query.limit === 'string' ? req.query.limit : String(defaultLimit);

  const parsedPage = Number.parseInt(rawPage, 10);
  const parsedLimit = Number.parseInt(rawLimit, 10);

  const page = Number.isNaN(parsedPage) || parsedPage < 1 ? 1 : parsedPage;
  const limit = Number.isNaN(parsedLimit)
    ? defaultLimit
    : Math.min(Math.max(parsedLimit, 1), maxLimit);

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
};

const buildPaginationMetadata = (
  page: number,
  limit: number,
  totalItems: number,
): PaginationMetadata => {
  const totalPages = totalItems > 0 ? Math.ceil(totalItems / limit) : 0;
  return {
    page,
    limit,
    totalItems,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  };
};

const validateMonitorTargetUrl = async (rawUrl: string, fieldLabel: string): Promise<string> => {
  const config = getEnvConfig();
  try {
    const resolved = await validateAndResolveTarget(rawUrl, {
      isProduction: config.isProduction,
      allowPrivateTargets: config.ssrfAllowPrivateTargets,
      allowedPorts: config.ssrfAllowedPorts,
      ...(customDnsResolver ? { dnsResolver: customDnsResolver } : {}),
    });
    return resolved.normalizedUrl;
  } catch (err: unknown) {
    if (err instanceof SsrfPolicyError) {
      throw AppError.badRequest(`${fieldLabel}: ${err.message}`, err.reason);
    }
    throw err;
  }
};

const validateOptionalEmail = (email: string): void => {
  if (email.length > 0 && !EMAIL_PATTERN.test(email)) {
    throw AppError.badRequest('Please provide a valid alert email address.', 'VALIDATION_ERROR');
  }
};

const requireValidObjectId = (id: string | undefined): string => {
  if (!id || !isValidObjectId(id)) {
    throw AppError.badRequest('Invalid monitor ID format.', 'INVALID_ID');
  }
  return id;
};

// ─────────────────────────────────────────────────────────────
// POST /api/monitors — Create a new monitor
// ─────────────────────────────────────────────────────────────
export const createMonitor = async (req: Request, res: Response): Promise<void> => {
  const body = req.body as CreateMonitorBody;
  const name = body.name?.trim();
  const rawUrl = body.url?.trim();
  const rawWebhookUrl = body.webhookUrl?.trim();
  const alertEmail = body.alertEmail?.trim();

  if (!name || !rawUrl) {
    throw AppError.badRequest('Monitor name and URL are required.', 'VALIDATION_ERROR');
  }

  const validatedUrl = await validateMonitorTargetUrl(rawUrl, 'Target URL');
  const validatedWebhookUrl =
    rawWebhookUrl && rawWebhookUrl.length > 0
      ? await validateMonitorTargetUrl(rawWebhookUrl, 'Webhook URL')
      : undefined;

  if (alertEmail) {
    validateOptionalEmail(alertEmail);
  }

  const createPayload: Record<string, unknown> = {
    name,
    url: validatedUrl,
    intervalMinutes: body.intervalMinutes ?? 5,
    expectedStatusCode: body.expectedStatusCode ?? 200,
    timeoutMs: body.timeoutMs ?? 10000,
    failureThreshold: body.failureThreshold ?? 2,
    recoveryThreshold: body.recoveryThreshold ?? 2,
    nextCheckAt: new Date(),
  };

  if (validatedWebhookUrl) {
    createPayload.webhookUrl = validatedWebhookUrl;
  }
  if (alertEmail) {
    createPayload.alertEmail = alertEmail;
  }

  const newMonitor = await Monitor.create(createPayload);

  await getScheduleLifecycleHook().onMonitorCreated({
    monitorId: newMonitor._id.toString(),
    intervalMinutes: newMonitor.intervalMinutes,
    isActive: newMonitor.isActive,
  });

  res.status(201).json({
    status: 'success',
    data: newMonitor,
  });
};

// ─────────────────────────────────────────────────────────────
// GET /api/monitors — List monitors (paginated) + global summary
// ─────────────────────────────────────────────────────────────
export const getMonitors = async (req: Request, res: Response): Promise<void> => {
  const { page, limit, skip } = parsePagination(req, 50, 200);

  const [allSummaryDocs, monitors] = await Promise.all([
    Monitor.find({}, { status: 1, isActive: 1, uptimePercentage: 1 }).lean(),
    Monitor.find().sort({ createdAt: -1 }).skip(skip).limit(limit),
  ]);

  const totalMonitors = allSummaryDocs.length;
  const upMonitors = allSummaryDocs.filter((m) => m.status === 'UP').length;
  const downMonitors = allSummaryDocs.filter((m) => m.status === 'DOWN').length;
  const activeMonitors = allSummaryDocs.filter((m) => m.isActive).length;

  const overallUptimePercentage =
    totalMonitors > 0
      ? Number.parseFloat(
          (
            allSummaryDocs.reduce((acc, m) => acc + (m.uptimePercentage ?? 100), 0) / totalMonitors
          ).toFixed(2),
        )
      : 100;

  res.status(200).json({
    status: 'success',
    summary: {
      totalMonitors,
      activeMonitors,
      upMonitors,
      downMonitors,
      overallUptimePercentage,
    },
    pagination: buildPaginationMetadata(page, limit, totalMonitors),
    data: monitors,
  });
};

// ─────────────────────────────────────────────────────────────
// GET /api/monitors/:id — Get a single monitor by ID
// ─────────────────────────────────────────────────────────────
export const getMonitorById = async (req: Request, res: Response): Promise<void> => {
  const id = requireValidObjectId(req.params.id);
  const monitor = await Monitor.findById(id);

  if (!monitor) {
    throw AppError.notFound('Monitor not found.');
  }

  res.status(200).json({
    status: 'success',
    data: monitor,
  });
};

// ─────────────────────────────────────────────────────────────
// GET /api/monitors/:id/logs — Fetch paginated ping logs & SLA stats
// ─────────────────────────────────────────────────────────────
export const getMonitorLogs = async (req: Request, res: Response): Promise<void> => {
  const id = requireValidObjectId(req.params.id);
  const { page, limit, skip } = parsePagination(req, 50, 500);

  const monitor = await Monitor.findById(id);
  if (!monitor) {
    throw AppError.notFound('Monitor not found.');
  }

  const [totalItems, logs] = await Promise.all([
    PingLog.countDocuments({ monitorId: id }),
    PingLog.find({ monitorId: id }).sort({ timestamp: -1 }).skip(skip).limit(limit),
  ]);

  const totalPings = logs.length;
  const successfulPings = logs.filter((l) => l.isUp).length;
  const slaUptimePercentage =
    totalPings > 0 ? Number.parseFloat(((successfulPings / totalPings) * 100).toFixed(2)) : 100;
  const averageResponseTimeMs =
    totalPings > 0
      ? Math.round(logs.reduce((acc, l) => acc + l.responseTimeMs, 0) / totalPings)
      : 0;

  res.status(200).json({
    status: 'success',
    sla: {
      totalPings,
      successfulPings,
      failedPings: totalPings - successfulPings,
      slaUptimePercentage,
      averageResponseTimeMs,
    },
    pagination: buildPaginationMetadata(page, limit, totalItems),
    data: logs,
  });
};

// ─────────────────────────────────────────────────────────────
// PUT /api/monitors/:id — Update monitor configuration
// ─────────────────────────────────────────────────────────────
export const updateMonitor = async (req: Request, res: Response): Promise<void> => {
  const id = requireValidObjectId(req.params.id);
  const body = req.body as UpdateMonitorBody;

  const monitor = await Monitor.findById(id);
  if (!monitor) {
    throw AppError.notFound('Monitor not found.');
  }

  const wasActive = monitor.isActive;
  const previousInterval = monitor.intervalMinutes;

  if (body.name !== undefined) {
    monitor.name = body.name.trim();
  }
  if (body.url !== undefined) {
    monitor.url = await validateMonitorTargetUrl(body.url.trim(), 'Target URL');
  }
  if (body.intervalMinutes !== undefined) {
    monitor.intervalMinutes = body.intervalMinutes;
  }
  if (body.expectedStatusCode !== undefined) {
    monitor.expectedStatusCode = body.expectedStatusCode;
  }
  if (body.timeoutMs !== undefined) {
    monitor.timeoutMs = body.timeoutMs;
  }
  if (body.failureThreshold !== undefined) {
    monitor.failureThreshold = body.failureThreshold;
  }
  if (body.recoveryThreshold !== undefined) {
    monitor.recoveryThreshold = body.recoveryThreshold;
  }
  if (body.isActive !== undefined) {
    monitor.isActive = body.isActive;
  }
  if (body.webhookUrl !== undefined) {
    const trimmedHook = body.webhookUrl.trim();
    monitor.webhookUrl =
      trimmedHook.length > 0 ? await validateMonitorTargetUrl(trimmedHook, 'Webhook URL') : '';
  }
  if (body.alertEmail !== undefined) {
    const trimmedEmail = body.alertEmail.trim();
    validateOptionalEmail(trimmedEmail);
    monitor.alertEmail = trimmedEmail;
  }

  // Schedule promptly when resumed or interval is changed
  if ((!wasActive && monitor.isActive) || monitor.intervalMinutes !== previousInterval) {
    monitor.nextCheckAt = new Date();
    monitor.set('leaseOwner', undefined);
    monitor.set('leaseExpiresAt', undefined);
  }

  await monitor.save();

  await getScheduleLifecycleHook().onMonitorUpdated({
    monitorId: monitor._id.toString(),
    intervalMinutes: monitor.intervalMinutes,
    isActive: monitor.isActive,
  });

  res.status(200).json({
    status: 'success',
    data: monitor,
  });
};

// ─────────────────────────────────────────────────────────────
// DELETE /api/monitors/:id — Delete monitor & clear its ping logs
// ─────────────────────────────────────────────────────────────
export const deleteMonitor = async (req: Request, res: Response): Promise<void> => {
  const id = requireValidObjectId(req.params.id);
  const monitor = await Monitor.findByIdAndDelete(id);

  if (!monitor) {
    throw AppError.notFound('Monitor not found.');
  }

  // Cascade delete associated ping logs and clean up external schedules
  await PingLog.deleteMany({ monitorId: id });
  await getScheduleLifecycleHook().onMonitorDeleted(id);

  res.status(200).json({
    status: 'success',
    message: `Monitor '${monitor.name}' and all associated logs deleted successfully.`,
  });
};

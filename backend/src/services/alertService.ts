import http from 'node:http';
import https from 'node:https';
import type { LookupFunction } from 'node:net';
import { getEnvConfig } from '../config/env';
import type { IMonitorDocument } from '../models';
import {
  sanitizeUrlForLogs,
  validateAndResolveTarget,
  type ResolvedTarget,
  type UrlPolicyOptions,
} from '../monitoring/urlPolicy';
import { logger, type Logger } from '../utils/logger';

export type AlertType = 'DOWN' | 'RECOVERY';

export interface IAlertPayload {
  monitorId: string;
  monitorName: string;
  url: string;
  alertType: AlertType;
  previousStatus: string;
  currentStatus: string;
  statusCode?: number;
  errorCategory?: string;
  errorMessage?: string;
  timestamp: Date;
}

export interface DispatchAlertOptions {
  readonly policy?: UrlPolicyOptions;
  readonly logger?: Logger;
  readonly timeoutMs?: number;
  readonly errorCategory?: string;
}

const DEFAULT_WEBHOOK_TIMEOUT_MS = 5000;

const createPinnedWebhookLookup = (target: ResolvedTarget): LookupFunction => {
  return (_hostname, options, callback): void => {
    if (options.all) {
      callback(null, [{ address: target.resolvedAddress, family: target.family }]);
      return;
    }
    callback(null, target.resolvedAddress, target.family);
  };
};

const postPinnedWebhook = (
  target: ResolvedTarget,
  body: string,
  timeoutMs: number,
): Promise<number> => {
  return new Promise<number>((resolve, reject) => {
    const transport = target.protocol === 'https:' ? https : http;
    const isDefaultPort =
      (target.protocol === 'https:' && target.port === 443) ||
      (target.protocol === 'http:' && target.port === 80);
    const hostHeader = isDefaultPort ? target.hostname : `${target.hostname}:${target.port}`;
    const bodyBuffer = Buffer.from(body, 'utf8');

    const req = transport.request(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port,
        path: target.pathWithQuery,
        method: 'POST',
        agent: false,
        lookup: createPinnedWebhookLookup(target),
        headers: {
          Host: hostHeader,
          'Content-Type': 'application/json',
          'Content-Length': String(bodyBuffer.byteLength),
          'User-Agent': 'NexPulse-AlertDispatcher/2.0',
          Connection: 'close',
        },
        ...(target.protocol === 'https:' ? { servername: target.hostname } : {}),
      },
      (res: http.IncomingMessage) => {
        const statusCode = res.statusCode ?? 0;
        res.destroy();
        resolve(statusCode);
      },
    );

    const timer = setTimeout(() => {
      req.destroy(new Error(`Webhook request timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    req.on('error', (err: Error) => {
      clearTimeout(timer);
      reject(err);
    });

    req.on('close', () => {
      clearTimeout(timer);
    });

    req.write(bodyBuffer);
    req.end();
  });
};

/**
 * Dispatches outage or recovery alerts via SSRF-validated Webhook POST,
 * structured logs, and simulated email notification hook.
 */
export const dispatchAlert = async (
  monitor: IMonitorDocument,
  alertType: AlertType,
  previousStatus: string,
  statusCode?: number,
  errorMessage?: string,
  options: DispatchAlertOptions = {},
): Promise<void> => {
  const alertLogger = options.logger ?? logger;
  const sanitizedMonitorUrl = sanitizeUrlForLogs(monitor.url);

  const payload: IAlertPayload = {
    monitorId: monitor._id.toString(),
    monitorName: monitor.name,
    url: sanitizedMonitorUrl,
    alertType,
    previousStatus,
    currentStatus: monitor.status,
    timestamp: new Date(),
  };

  if (statusCode !== undefined) {
    payload.statusCode = statusCode;
  }
  if (options.errorCategory !== undefined) {
    payload.errorCategory = options.errorCategory;
  }
  if (errorMessage !== undefined) {
    payload.errorMessage = errorMessage;
  }

  alertLogger.warn('Monitor alert transition triggered', {
    monitorId: payload.monitorId,
    monitorName: monitor.name,
    url: sanitizedMonitorUrl,
    alertType,
    previousStatus,
    currentStatus: monitor.status,
    statusCode,
    errorCategory: options.errorCategory,
    errorMessage,
  });

  // 1. SSRF-validated Webhook Dispatch (Slack, Discord, Teams, PagerDuty)
  if (monitor.webhookUrl && monitor.webhookUrl.trim().length > 0) {
    const sanitizedWebhook = sanitizeUrlForLogs(monitor.webhookUrl);
    try {
      const config = getEnvConfig();
      const policy: UrlPolicyOptions = options.policy ?? {
        isProduction: config.isProduction,
        allowPrivateTargets: config.ssrfAllowPrivateTargets,
        allowedPorts: config.ssrfAllowedPorts,
      };
      const target = await validateAndResolveTarget(monitor.webhookUrl, policy);
      const label = alertType === 'DOWN' ? '[ALERT - OUTAGE]' : '[ALERT - RECOVERED]';
      const body = JSON.stringify({
        text: `${label} ${monitor.name} (${sanitizedMonitorUrl}) changed status from ${previousStatus} to ${monitor.status}`,
        alert: payload,
      });

      const httpStatus = await postPinnedWebhook(
        target,
        body,
        options.timeoutMs ?? DEFAULT_WEBHOOK_TIMEOUT_MS,
      );

      if (httpStatus >= 200 && httpStatus < 300) {
        alertLogger.info('Webhook alert delivered', {
          monitorId: payload.monitorId,
          webhookUrl: sanitizedWebhook,
          httpStatus,
        });
      } else {
        alertLogger.error('Webhook endpoint returned non-2xx status', {
          monitorId: payload.monitorId,
          webhookUrl: sanitizedWebhook,
          httpStatus,
        });
      }
    } catch (err: unknown) {
      alertLogger.error('Failed to deliver webhook alert', {
        monitorId: payload.monitorId,
        webhookUrl: sanitizedWebhook,
        error: err,
      });
    }
  }

  // 2. Email Dispatcher (simulated structured log; real SMTP/SES transport planned in later phase)
  const alertEmail = monitor.alertEmail || getEnvConfig().alertEmail;
  if (alertEmail) {
    alertLogger.info('Simulated email alert dispatched', {
      monitorId: payload.monitorId,
      alertType,
      recipient: alertEmail,
    });
  }
};

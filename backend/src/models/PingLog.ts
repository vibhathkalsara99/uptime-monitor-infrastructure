import { Schema, model, type Document, type Types } from 'mongoose';
import { ERROR_CATEGORIES, type ErrorCategory } from '../monitoring/types';

export interface IPingLog {
  monitorId: Types.ObjectId;
  statusCode?: number;
  responseTimeMs: number;
  isUp: boolean;
  errorCategory: ErrorCategory;
  errorMessage?: string;
  startedAt?: Date;
  completedAt?: Date;
  redirectCount: number;
  workerId?: string;
  timestamp: Date;
}

export interface IPingLogDocument extends IPingLog, Document {}

const pingLogSchema = new Schema<IPingLogDocument>(
  {
    monitorId: {
      type: Schema.Types.ObjectId,
      ref: 'Monitor',
      required: [true, 'Monitor ID is required'],
      index: true,
    },
    statusCode: {
      type: Number,
    },
    responseTimeMs: {
      type: Number,
      required: [true, 'Response time in milliseconds is required'],
      min: 0,
    },
    isUp: {
      type: Boolean,
      required: [true, 'isUp status flag is required'],
    },
    errorCategory: {
      type: String,
      enum: ERROR_CATEGORIES,
      default: 'NONE',
    },
    errorMessage: {
      type: String,
      trim: true,
    },
    startedAt: {
      type: Date,
    },
    completedAt: {
      type: Date,
    },
    redirectCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    workerId: {
      type: String,
      trim: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: false,
  },
);

// Compound index for ultra-fast time-series queries per monitor
pingLogSchema.index({ monitorId: 1, timestamp: -1 });

export const PingLog = model<IPingLogDocument>('PingLog', pingLogSchema);

/**
 * Optionally ensures a MongoDB TTL index on PingLog.timestamp when PING_LOG_TTL_DAYS is configured.
 * Drops any conflicting non-TTL or outdated TTL index on `{ timestamp: 1 }` first so startup is idempotent.
 */
export const ensurePingLogRetentionIndex = async (ttlDays?: number): Promise<void> => {
  if (!ttlDays || ttlDays < 1) {
    return;
  }

  const expireAfterSeconds = ttlDays * 24 * 60 * 60;
  const existingIndexes = await PingLog.collection.indexes();

  for (const idx of existingIndexes) {
    const keyEntries = Object.entries(idx.key ?? {});
    const isSingleTimestampIndex =
      keyEntries.length === 1 && keyEntries[0]?.[0] === 'timestamp' && keyEntries[0]?.[1] === 1;

    if (!isSingleTimestampIndex) {
      continue;
    }

    if (idx.name === 'pinglog_timestamp_ttl' && idx.expireAfterSeconds === expireAfterSeconds) {
      return;
    }

    if (idx.name) {
      await PingLog.collection.dropIndex(idx.name);
    }
  }

  await PingLog.collection.createIndex(
    { timestamp: 1 },
    {
      name: 'pinglog_timestamp_ttl',
      expireAfterSeconds,
      background: true,
    },
  );
};

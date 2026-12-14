import mongoose from 'mongoose';
import { loadEnvConfig } from './env';

export interface DatabaseHealthResult {
  readonly status: 'up' | 'down';
  readonly latencyMs?: number;
  readonly error?: string;
}

export const connectDatabase = async (explicitUri?: string): Promise<void> => {
  if (Number(mongoose.connection.readyState) === 1) {
    return;
  }

  const mongoUri = explicitUri ?? loadEnvConfig(process.env).mongoUri;
  if (!mongoUri) {
    throw new Error('MONGO_URI is required to connect to MongoDB.');
  }

  await mongoose.connect(mongoUri);
};

export const disconnectDatabase = async (): Promise<void> => {
  if (Number(mongoose.connection.readyState) === 0) {
    return;
  }

  await mongoose.disconnect();
};

export const checkDatabaseHealth = async (): Promise<DatabaseHealthResult> => {
  if (Number(mongoose.connection.readyState) !== 1 || !mongoose.connection.db) {
    return {
      status: 'down',
      error: 'MongoDB connection is not established',
    };
  }

  const startTime = performance.now();
  try {
    await mongoose.connection.db.admin().ping();
    return {
      status: 'up',
      latencyMs: Math.round(performance.now() - startTime),
    };
  } catch (error: unknown) {
    return {
      status: 'down',
      error: error instanceof Error ? error.message : 'MongoDB ping failed',
    };
  }
};

import mongoose from 'mongoose';
import { logger } from '../lib/logger';
import { syncModelIndexes } from '../models';

export async function connectMongo(uri: string): Promise<void> {
  mongoose.connection.on('disconnected', () => logger.warn('[mongo] disconnected'));
  mongoose.connection.on('error', (err: Error) => logger.error({ err }, '[mongo] error'));

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  await syncModelIndexes();
  logger.info(`[mongo] connected to database "${mongoose.connection.name}"`);
}

export function getMongoReadyState(): number {
  return mongoose.connection.readyState;
}

export async function disconnectMongo(): Promise<void> {
  await mongoose.disconnect();
}

import mongoose, { type ClientSession } from 'mongoose';

/**
 * Runs fn inside a MongoDB transaction and returns its result.
 * fn may be retried on transient errors, so it must not have side effects outside the DB.
 */
export async function runInTransaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result as T;
  } finally {
    await session.endSession();
  }
}

import { logger } from '../lib/logger';

/**
 * The hook between order creation and the auto-assign job (jobs/auto-assign.job.ts), kept
 * separate so order.service does not import the assignment service (which imports it).
 */

export interface AutoAssignJob {
  businessId: string;
  orderId: string;
}

type EnqueueAutoAssign = (job: AutoAssignJob) => Promise<void>;
let enqueue: EnqueueAutoAssign | null = null;

export function setAutoAssignQueue(next: EnqueueAutoAssign | null): void {
  enqueue = next;
}

/** Called after an order is created in a shop with autoAssign = 'auto'. Never throws. */
export async function queueAutoAssign(job: AutoAssignJob): Promise<void> {
  if (!enqueue) {
    logger.warn(`[auto-assign] queue not running; order ${job.orderId} waits for manual assign`);
    return;
  }
  try {
    await enqueue(job);
  } catch (err) {
    logger.error({ err }, `[auto-assign] could not queue order ${job.orderId}`);
  }
}

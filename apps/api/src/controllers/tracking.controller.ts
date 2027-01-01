import { trackingTokenSchema } from '@routekart/shared';
import type { Request, Response } from 'express';
import * as trackingService from '../services/tracking.service';

/**
 * GET /track/:token, public. A malformed token gets the same bare 404 as an unknown one
 * (not a 400), so the answer says nothing about what a valid token looks like.
 */
export async function getTracking(req: Request, res: Response): Promise<void> {
  const token = trackingTokenSchema.safeParse(req.params.token);
  if (!token.success) throw trackingService.trackingNotFound();
  const tracking = await trackingService.getPublicTracking(token.data);
  res.set('Cache-Control', 'no-store');
  res.json(tracking);
}

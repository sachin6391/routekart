import { locationBatchSchema } from '@routekart/shared';
import type { Request, Response } from 'express';
import { getAuth } from '../middlewares/authenticate';
import * as dutyService from '../services/duty.service';
import * as locationService from '../services/location.service';
import { findRiderForUser } from '../services/rider.service';
import * as routeService from '../services/route.service';

export async function startDuty(req: Request, res: Response): Promise<void> {
  const { businessId, userId } = getAuth(req);
  res.json(await dutyService.startDuty(businessId, userId));
}

export async function stopDuty(req: Request, res: Response): Promise<void> {
  const { businessId, userId } = getAuth(req);
  res.json(await dutyService.stopDuty(businessId, userId));
}

/** A batch of pings, e.g. saved on the phone while it had no internet. */
export async function postLocations(req: Request, res: Response): Promise<void> {
  const { pings } = locationBatchSchema.parse(req.body);
  const { businessId, userId } = getAuth(req);
  const rider = await findRiderForUser(businessId, userId);
  res.json(await locationService.ingestPings({ businessId, riderId: rider.id as string }, pings));
}

/** GET /me/route: my stops in visiting order, with ETAs. */
export async function getMyRoute(req: Request, res: Response): Promise<void> {
  const { businessId, userId } = getAuth(req);
  const rider = await findRiderForUser(businessId, userId);
  res.json(await routeService.getRoute(businessId, rider.id as string));
}

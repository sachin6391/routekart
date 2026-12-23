import { createRiderSchema, idParamSchema, riderStatusSchema, updateRiderSchema } from '@routekart/shared';
import type { Request, Response } from 'express';
import { getAuth } from '../middlewares/authenticate';
import * as riderService from '../services/rider.service';

export async function createRider(req: Request, res: Response): Promise<void> {
  const input = createRiderSchema.parse(req.body);
  res.status(201).json(await riderService.createRider(getAuth(req).businessId, input));
}

export async function listRiders(req: Request, res: Response): Promise<void> {
  res.json({ items: await riderService.listRiders(getAuth(req).businessId) });
}

export async function updateRider(req: Request, res: Response): Promise<void> {
  const { id } = idParamSchema.parse(req.params);
  const input = updateRiderSchema.parse(req.body);
  res.json(await riderService.updateRider(getAuth(req).businessId, id, input));
}

export async function setRiderStatus(req: Request, res: Response): Promise<void> {
  const { id } = idParamSchema.parse(req.params);
  const { status } = riderStatusSchema.parse(req.body);
  res.json(await riderService.setRiderStatus(getAuth(req).businessId, id, status));
}

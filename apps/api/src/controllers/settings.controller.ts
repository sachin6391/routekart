import { updateSettingsSchema } from '@routekart/shared';
import type { Request, Response } from 'express';
import { getAuth } from '../middlewares/authenticate';
import * as settingsService from '../services/settings.service';

/** PATCH /settings: change the shop's settings (owner only). Answers the updated business. */
export async function updateSettings(req: Request, res: Response): Promise<void> {
  const input = updateSettingsSchema.parse(req.body);
  res.json(await settingsService.updateSettings(getAuth(req).businessId, input));
}

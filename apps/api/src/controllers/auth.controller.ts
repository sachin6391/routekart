import { createBusinessSchema, loginSchema, refreshTokenSchema } from '@routekart/shared';
import type { Request, Response } from 'express';
import { getAuth } from '../middlewares/authenticate';
import * as authService from '../services/auth.service';

export async function registerBusiness(req: Request, res: Response): Promise<void> {
  const input = createBusinessSchema.parse(req.body);
  const { business, user, tokens } = await authService.registerBusiness(input);
  res.status(201).json({ business, user, ...tokens });
}

export async function login(req: Request, res: Response): Promise<void> {
  const input = loginSchema.parse(req.body);
  const { user, tokens } = await authService.login(input);
  res.json({ user, ...tokens });
}

export async function refresh(req: Request, res: Response): Promise<void> {
  const { refreshToken } = refreshTokenSchema.parse(req.body);
  res.json(await authService.refreshTokens(refreshToken));
}

export async function me(req: Request, res: Response): Promise<void> {
  const { userId, businessId } = getAuth(req);
  res.json(await authService.getCurrentUser(userId, businessId));
}

export async function logout(req: Request, res: Response): Promise<void> {
  const { refreshToken } = refreshTokenSchema.parse(req.body);
  await authService.logout(refreshToken);
  res.status(204).end();
}

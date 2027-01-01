import type { Role } from '@routekart/shared';
import type { NextFunction, Request, Response } from 'express';
import { forbidden } from '../lib/errors';
import { getAuth } from './authenticate';

export function authorize(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const { role } = getAuth(req);
    if (!roles.includes(role))
      throw forbidden(`This action needs one of these roles: ${roles.join(', ')}`);
    next();
  };
}

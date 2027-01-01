import type { Request, Response } from 'express';
import { getAuth } from '../middlewares/authenticate';
import * as uploadService from '../services/upload.service';

/** GET /uploads/signature: a signed Cloudinary upload for one delivery proof photo. */
export function getUploadSignature(req: Request, res: Response): void {
  res.set('Cache-Control', 'no-store');
  res.json(uploadService.createProofUploadSignature(getAuth(req).businessId));
}

import { Router } from 'express';
import * as uploads from '../controllers/upload.controller';
import { authenticate } from '../middlewares/authenticate';
import { authorize } from '../middlewares/authorize';

/** Riders upload delivery photos straight to Cloudinary; the API only signs the upload. */
export const uploadRouter = Router();

uploadRouter.use(authenticate, authorize('rider'));
uploadRouter.get('/signature', uploads.getUploadSignature);

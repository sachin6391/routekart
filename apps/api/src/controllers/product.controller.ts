import { createProductSchema, idParamSchema, updateProductSchema } from '@routekart/shared';
import type { Request, Response } from 'express';
import { getAuth } from '../middlewares/authenticate';
import * as productService from '../services/product.service';

export async function listProducts(req: Request, res: Response): Promise<void> {
  res.json({ items: await productService.listProducts(getAuth(req).businessId) });
}

export async function createProduct(req: Request, res: Response): Promise<void> {
  const input = createProductSchema.parse(req.body);
  res.status(201).json(await productService.createProduct(getAuth(req).businessId, input));
}

export async function updateProduct(req: Request, res: Response): Promise<void> {
  const { id } = idParamSchema.parse(req.params);
  const input = updateProductSchema.parse(req.body);
  res.json(await productService.updateProduct(getAuth(req).businessId, id, input));
}

export async function deleteProduct(req: Request, res: Response): Promise<void> {
  const { id } = idParamSchema.parse(req.params);
  await productService.deleteProduct(getAuth(req).businessId, id);
  res.status(204).end();
}

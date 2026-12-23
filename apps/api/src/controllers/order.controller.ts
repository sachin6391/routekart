import {
  assignOrderSchema,
  changeOrderStatusSchema,
  createOrderSchema,
  idParamSchema,
  listOrdersQuerySchema,
} from '@routekart/shared';
import type { Request, Response } from 'express';
import { getAuth } from '../middlewares/authenticate';
import * as orderService from '../services/order.service';

export async function createOrder(req: Request, res: Response): Promise<void> {
  const input = createOrderSchema.parse(req.body);
  res.status(201).json(await orderService.createOrder(getAuth(req), input));
}

export async function listOrders(req: Request, res: Response): Promise<void> {
  const query = listOrdersQuerySchema.parse(req.query);
  res.json(await orderService.listOrders(getAuth(req).businessId, query));
}

export async function getOrder(req: Request, res: Response): Promise<void> {
  const { id } = idParamSchema.parse(req.params);
  res.json(await orderService.getOrder(getAuth(req), id));
}

export async function assignOrder(req: Request, res: Response): Promise<void> {
  const { id } = idParamSchema.parse(req.params);
  const { riderId } = assignOrderSchema.parse(req.body);
  res.json(await orderService.assignOrder(getAuth(req), id, riderId));
}

export async function changeOrderStatus(req: Request, res: Response): Promise<void> {
  const { id } = idParamSchema.parse(req.params);
  const input = changeOrderStatusSchema.parse(req.body);
  res.json(await orderService.changeOrderStatus(getAuth(req), id, input));
}

export async function listMyOrders(req: Request, res: Response): Promise<void> {
  res.json({ items: await orderService.listMyOrders(getAuth(req)) });
}

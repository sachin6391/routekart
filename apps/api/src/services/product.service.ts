import type { CreateProductInput, PublicProduct, UpdateProductInput } from '@routekart/shared';
import { notFound } from '../lib/errors';
import { ProductModel } from '../models';
import type { ProductDocument } from '../models/product.model';

// ---------- staff ----------

export function listProducts(businessId: string): Promise<ProductDocument[]> {
  return ProductModel.find({ businessId }).sort({ name: 1 }).exec();
}

export function createProduct(
  businessId: string,
  input: CreateProductInput,
): Promise<ProductDocument> {
  return ProductModel.create({ ...input, businessId });
}

export async function updateProduct(
  businessId: string,
  id: string,
  input: UpdateProductInput,
): Promise<ProductDocument> {
  const product = await ProductModel.findOneAndUpdate({ _id: id, businessId }, input, {
    new: true,
  });
  if (!product) throw notFound('Item');
  return product;
}

export async function deleteProduct(businessId: string, id: string): Promise<void> {
  const { deletedCount } = await ProductModel.deleteOne({ _id: id, businessId });
  if (deletedCount === 0) throw notFound('Item');
}

// ---------- customers ----------

export async function listPublicProducts(businessId: string): Promise<PublicProduct[]> {
  const products = await ProductModel.find({ businessId, available: true }).sort({ name: 1 });
  return products.map((p) => ({
    id: p.id as string,
    name: p.name,
    description: p.description || null,
    price: p.price,
  }));
}

export function findAvailable(businessId: string, ids: string[]): Promise<ProductDocument[]> {
  return ProductModel.find({ businessId, _id: { $in: ids }, available: true }).exec();
}

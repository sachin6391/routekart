import { Router } from 'express';
import * as products from '../controllers/product.controller';
import { authenticate } from '../middlewares/authenticate';
import { authorize } from '../middlewares/authorize';

/** The items a shop sells on its customer page. Customers read them at /shop/:slug/products. */
export const productRouter = Router();

productRouter.use(authenticate, authorize('owner', 'dispatcher'));

productRouter.get('/', products.listProducts);
productRouter.post('/', products.createProduct);
productRouter.patch('/:id', products.updateProduct);
productRouter.delete('/:id', products.deleteProduct);

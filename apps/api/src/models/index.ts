import { BusinessModel } from './business.model';
import { CounterModel } from './counter.model';
import { CustomerModel, CustomerOtpModel, CustomerSessionModel } from './customer.model';
import { LocationPingModel } from './locationPing.model';
import { OrderModel } from './order.model';
import { ProductModel } from './product.model';
import { RefreshTokenModel } from './refreshToken.model';
import { RiderModel } from './rider.model';
import { RouteModel } from './route.model';
import { UserModel } from './user.model';

export {
  BusinessModel,
  CounterModel,
  CustomerModel,
  CustomerOtpModel,
  CustomerSessionModel,
  LocationPingModel,
  OrderModel,
  ProductModel,
  RefreshTokenModel,
  RiderModel,
  RouteModel,
  UserModel,
};

/** Builds every index (unique ones included) before the app takes traffic. */
export async function syncModelIndexes(): Promise<void> {
  const models = [
    BusinessModel,
    UserModel,
    RiderModel,
    OrderModel,
    CounterModel,
    RefreshTokenModel,
    LocationPingModel,
    RouteModel,
    ProductModel,
    CustomerModel,
    CustomerOtpModel,
    CustomerSessionModel,
  ];
  await Promise.all(models.map((m) => m.init()));
}

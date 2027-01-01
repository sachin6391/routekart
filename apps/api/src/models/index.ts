import { BusinessModel } from './business.model';
import { CounterModel } from './counter.model';
import { LocationPingModel } from './locationPing.model';
import { OrderModel } from './order.model';
import { RefreshTokenModel } from './refreshToken.model';
import { RiderModel } from './rider.model';
import { RouteModel } from './route.model';
import { UserModel } from './user.model';

export {
  BusinessModel,
  CounterModel,
  LocationPingModel,
  OrderModel,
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
  ];
  await Promise.all(models.map((m) => m.init()));
}

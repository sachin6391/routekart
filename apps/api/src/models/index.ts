import { BusinessModel } from './business.model';
import { CounterModel } from './counter.model';
import { OrderModel } from './order.model';
import { RefreshTokenModel } from './refreshToken.model';
import { RiderModel } from './rider.model';
import { UserModel } from './user.model';

export { BusinessModel, CounterModel, OrderModel, RefreshTokenModel, RiderModel, UserModel };

/** Builds every index (unique ones included) before the app takes traffic. */
export async function syncModelIndexes(): Promise<void> {
  const models = [BusinessModel, UserModel, RiderModel, OrderModel, CounterModel, RefreshTokenModel];
  await Promise.all(models.map((m) => m.init()));
}

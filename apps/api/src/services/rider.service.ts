import type { CreateRiderInput, RiderLive, RiderStatus, UpdateRiderInput } from '@routekart/shared';
import { randomBytes } from 'node:crypto';
import { forbidden, notFound } from '../lib/errors';
import { runInTransaction } from '../lib/transaction';
import { RiderModel, UserModel } from '../models';
import type { RiderDocument } from '../models/rider.model';
import type { UserDocument } from '../models/user.model';
import { hashPassword } from './auth.service';
import * as liveStore from './live-store';
import type { LiveState } from './live-store';
import { publishRiderStatus } from './rider-live.service';

/** A rider profile plus the name and phone from its user. */
export type RiderView = Record<string, unknown> & { name?: string; phone?: string };

export interface CreatedRider {
  rider: RiderView;
  /** Shown once. Only its hash is stored. */
  temporaryPassword: string;
}

function toRiderView(
  rider: RiderDocument,
  user?: Pick<UserDocument, 'name' | 'phone'> | null,
): RiderView {
  return { ...(rider.toJSON() as Record<string, unknown>), name: user?.name, phone: user?.phone };
}

function makeTemporaryPassword(): string {
  return randomBytes(9).toString('base64url'); // 12 characters
}

export async function createRider(
  businessId: string,
  input: CreateRiderInput,
): Promise<CreatedRider> {
  const temporaryPassword = makeTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  return runInTransaction(async (session) => {
    const [user] = await UserModel.create(
      [{ businessId, name: input.name, phone: input.phone, role: 'rider', passwordHash }],
      { session },
    );
    if (!user) throw new Error('Rider user was not created');
    const [rider] = await RiderModel.create(
      [{ businessId, userId: user._id, vehicle: input.vehicle, maxOrders: input.maxOrders }],
      { session },
    );
    if (!rider) throw new Error('Rider profile was not created');
    return { rider: toRiderView(rider, user), temporaryPassword };
  });
}

export async function listRiders(businessId: string): Promise<RiderView[]> {
  const riders = await RiderModel.find({ businessId }).sort({ createdAt: 1 });
  const users = await UserModel.find({ businessId, _id: { $in: riders.map((r) => r.userId) } });
  const usersById = new Map(users.map((u) => [u.id as string, u]));
  return riders.map((r) => toRiderView(r, usersById.get(r.userId.toString())));
}

async function findRiderOr404(businessId: string, riderId: string): Promise<RiderDocument> {
  const rider = await RiderModel.findOne({ _id: riderId, businessId });
  if (!rider) throw notFound('Rider');
  return rider;
}

async function findRiderUser(
  businessId: string,
  rider: RiderDocument,
): Promise<UserDocument | null> {
  return UserModel.findOne({ _id: rider.userId, businessId });
}

export async function updateRider(
  businessId: string,
  riderId: string,
  input: UpdateRiderInput,
): Promise<RiderView> {
  const rider = await findRiderOr404(businessId, riderId);
  if (input.vehicle !== undefined) rider.vehicle = input.vehicle;
  if (input.maxOrders !== undefined) rider.maxOrders = input.maxOrders;
  await rider.save();

  if (input.name !== undefined) {
    await UserModel.updateOne({ _id: rider.userId, businessId }, { name: input.name });
  }
  return toRiderView(rider, await findRiderUser(businessId, rider));
}

export async function setRiderStatus(
  businessId: string,
  riderId: string,
  status: RiderStatus,
): Promise<RiderView> {
  const rider = await RiderModel.findOneAndUpdate(
    { _id: riderId, businessId },
    { status, lastSeenAt: new Date() },
    { new: true },
  );
  if (!rider) throw notFound('Rider');
  const user = await findRiderUser(businessId, rider);
  await publishRiderStatus(businessId, rider.id as string, status, user?.name);
  return toRiderView(rider, user);
}

function toRiderLive(
  rider: RiderDocument,
  user: UserDocument | undefined,
  live: LiveState | null,
): RiderLive {
  // Redis has the latest ping; MongoDB's lastLocation (written every 30 s) is the fallback.
  const [lng, lat] = rider.lastLocation?.coordinates ?? [];
  const hasLive = live?.lat !== undefined && live.lng !== undefined;
  return {
    riderId: rider.id as string,
    name: user?.name ?? '',
    phone: user?.phone ?? null,
    vehicle: rider.vehicle ?? null,
    status: rider.status,
    activeOrders: rider.activeOrders,
    maxOrders: rider.maxOrders,
    lat: hasLive ? (live.lat ?? null) : (lat ?? null),
    lng: hasLive ? (live.lng ?? null) : (lng ?? null),
    speed: live?.speed ?? null,
    battery: live?.battery ?? null,
    recordedAt: live?.recordedAt ?? rider.lastSeenAt?.toISOString() ?? null,
  };
}

/** Every rider of the business with their latest location, for the live map's first load. */
export async function listLiveRiders(businessId: string): Promise<RiderLive[]> {
  const riders = await RiderModel.find({ businessId }).sort({ createdAt: 1 });
  const users = await UserModel.find({ businessId, _id: { $in: riders.map((r) => r.userId) } });
  const usersById = new Map(users.map((u) => [u.id as string, u]));
  // While Redis is down the map still shows the last location saved in MongoDB.
  const live = await liveStore
    .readLiveMany(riders.map((r) => r.id as string))
    .catch((): (LiveState | null)[] => []);
  return riders.map((r, i) =>
    toRiderLive(
      r,
      usersById.get(r.userId.toString()),
      live[i]?.businessId === businessId ? (live[i] ?? null) : null,
    ),
  );
}

/** The rider profile of a logged-in rider user. */
export async function findRiderForUser(businessId: string, userId: string): Promise<RiderDocument> {
  const rider = await RiderModel.findOne({ businessId, userId });
  if (!rider) throw forbidden('No rider profile for this user');
  return rider;
}

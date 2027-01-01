import {
  api,
  assign,
  bearer,
  createOrder,
  createRider,
  registerBusiness,
  setStatus,
  type TestBusiness,
  type TestRider,
} from './helpers';
import { clearTestDb, startTestDb, stopTestDb } from './db';

beforeAll(startTestDb, 120_000);
afterAll(stopTestDb);

let shopA: TestBusiness;
let shopB: TestBusiness;
let riderA1: TestRider;
let riderA2: TestRider;
let riderB: TestRider;

beforeEach(async () => {
  await clearTestDb();
  shopA = await registerBusiness('Shop A');
  shopB = await registerBusiness('Shop B');
  riderA1 = await createRider(shopA.ownerToken);
  riderA2 = await createRider(shopA.ownerToken);
  riderB = await createRider(shopB.ownerToken);
});

async function riderActiveOrders(ownerToken: string, riderId: string): Promise<number> {
  const res = await api().get('/riders').set(bearer(ownerToken)).expect(200);
  return res.body.items.find((r: { id: string }) => r.id === riderId).activeOrders;
}

describe('order lifecycle', () => {
  it('numbers orders per business and computes the amount in paise', async () => {
    const a1 = await createOrder(shopA.ownerToken);
    const a2 = await createOrder(shopA.ownerToken);
    const b1 = await createOrder(shopB.ownerToken);

    expect([a1.orderNo, a2.orderNo, b1.orderNo]).toEqual(['RK-1001', 'RK-1002', 'RK-1001']);
    const res = await api().get(`/orders/${a1.id}`).set(bearer(shopA.ownerToken)).expect(200);
    expect(res.body.amount).toBe(2 * 3000 + 2150);
    expect(res.body.status).toBe('CREATED');
  });

  it('goes CREATED -> ASSIGNED -> PICKED_UP -> OUT_FOR_DELIVERY -> DELIVERED (by staff) with history', async () => {
    const order = await createOrder(shopA.ownerToken);
    const assigned = await assign(shopA.ownerToken, order.id, riderA1.riderId).expect(200);
    expect(assigned.body).toMatchObject({ status: 'ASSIGNED', riderId: riderA1.riderId });
    expect(await riderActiveOrders(shopA.ownerToken, riderA1.riderId)).toBe(1);

    await setStatus(riderA1.riderToken, order.id, 'PICKED_UP').expect(200);
    await setStatus(riderA1.riderToken, order.id, 'OUT_FOR_DELIVERY').expect(200);
    // Riders deliver with proof (POST /deliver, see delivery.test.ts); staff may still mark it.
    await setStatus(riderA1.riderToken, order.id, 'DELIVERED').expect(403);
    const done = await setStatus(shopA.ownerToken, order.id, 'DELIVERED', 'Paid cash').expect(200);

    expect(done.body.status).toBe('DELIVERED');
    expect(
      done.body.statusHistory.map((h: { from?: string; to: string }) => [h.from ?? null, h.to]),
    ).toEqual([
      [null, 'CREATED'],
      ['CREATED', 'ASSIGNED'],
      ['ASSIGNED', 'PICKED_UP'],
      ['PICKED_UP', 'OUT_FOR_DELIVERY'],
      ['OUT_FOR_DELIVERY', 'DELIVERED'],
    ]);
    expect(done.body.statusHistory[4]).toMatchObject({ note: 'Paid cash', at: expect.any(String) });
    expect(done.body.statusHistory[4].by).toEqual(expect.any(String));
    expect(await riderActiveOrders(shopA.ownerToken, riderA1.riderId)).toBe(0);
  });

  it('unassigning (ASSIGNED -> CREATED) clears the rider and frees their slot', async () => {
    const order = await createOrder(shopA.ownerToken);
    await assign(shopA.ownerToken, order.id, riderA1.riderId).expect(200);
    const res = await setStatus(shopA.ownerToken, order.id, 'CREATED', 'Rider on leave').expect(
      200,
    );

    expect(res.body.status).toBe('CREATED');
    expect(res.body.riderId).toBeUndefined();
    expect(await riderActiveOrders(shopA.ownerToken, riderA1.riderId)).toBe(0);
  });

  it('refuses to assign beyond maxOrders', async () => {
    const small = await createRider(shopA.ownerToken, 1);
    const first = await createOrder(shopA.ownerToken);
    const second = await createOrder(shopA.ownerToken);
    await assign(shopA.ownerToken, first.id, small.riderId).expect(200);

    const res = await assign(shopA.ownerToken, second.id, small.riderId).expect(409);
    expect(res.body.error.code).toBe('RIDER_AT_CAPACITY');
  });

  it("shows a rider today's assigned orders at GET /me/orders", async () => {
    const mine = await createOrder(shopA.ownerToken);
    const theirs = await createOrder(shopA.ownerToken);
    await createOrder(shopA.ownerToken); // unassigned
    await assign(shopA.ownerToken, mine.id, riderA1.riderId).expect(200);
    await assign(shopA.ownerToken, theirs.id, riderA2.riderId).expect(200);

    const res = await api().get('/me/orders').set(bearer(riderA1.riderToken)).expect(200);
    expect(res.body.items.map((o: { id: string }) => o.id)).toEqual([mine.id]);
  });

  it('filters and paginates GET /orders', async () => {
    const first = await createOrder(shopA.ownerToken);
    await createOrder(shopA.ownerToken);
    await createOrder(shopA.ownerToken);
    await assign(shopA.ownerToken, first.id, riderA1.riderId).expect(200);

    const created = await api()
      .get('/orders?status=CREATED&limit=1&page=2')
      .set(bearer(shopA.ownerToken))
      .expect(200);
    expect(created.body).toMatchObject({ total: 2, page: 2, limit: 1 });
    expect(created.body.items).toHaveLength(1);

    const byRider = await api()
      .get(`/orders?riderId=${riderA1.riderId}`)
      .set(bearer(shopA.ownerToken))
      .expect(200);
    expect(byRider.body.items.map((o: { id: string }) => o.id)).toEqual([first.id]);
  });
});

describe('multi-tenant isolation', () => {
  it("a rider cannot see another business's orders", async () => {
    const orderA = await createOrder(shopA.ownerToken);
    await assign(shopA.ownerToken, orderA.id, riderA1.riderId).expect(200);

    await api().get(`/orders/${orderA.id}`).set(bearer(riderB.riderToken)).expect(404);
    const mine = await api().get('/me/orders').set(bearer(riderB.riderToken)).expect(200);
    expect(mine.body.items).toEqual([]);
    // Riders cannot list all orders at all.
    await api().get('/orders').set(bearer(riderB.riderToken)).expect(403);
  });

  it("an owner cannot see, assign or change another business's orders or riders", async () => {
    const orderA = await createOrder(shopA.ownerToken);

    const list = await api().get('/orders').set(bearer(shopB.ownerToken)).expect(200);
    expect(list.body.total).toBe(0);
    await api().get(`/orders/${orderA.id}`).set(bearer(shopB.ownerToken)).expect(404);
    await assign(shopB.ownerToken, orderA.id, riderB.riderId).expect(404);
    await setStatus(shopB.ownerToken, orderA.id, 'CANCELLED').expect(404);

    // Shop A cannot use Shop B's rider either.
    const res = await assign(shopA.ownerToken, orderA.id, riderB.riderId).expect(404);
    expect(res.body.error.message).toBe('Rider not found');
    await api()
      .patch(`/riders/${riderB.riderId}`)
      .set(bearer(shopA.ownerToken))
      .send({ vehicle: 'Car' })
      .expect(404);
  });
});

describe('status rules', () => {
  it('returns 409 with a clear message for an invalid transition', async () => {
    const order = await createOrder(shopA.ownerToken);
    const res = await setStatus(shopA.ownerToken, order.id, 'DELIVERED').expect(409);

    expect(res.body.error).toEqual({
      code: 'INVALID_TRANSITION',
      message:
        'Cannot change order status from CREATED to DELIVERED. Allowed from CREATED: ASSIGNED, CANCELLED.',
      details: { from: 'CREATED', to: 'DELIVERED' },
    });
  });

  it('returns 409 when changing a final status', async () => {
    const order = await createOrder(shopA.ownerToken);
    await setStatus(shopA.ownerToken, order.id, 'CANCELLED').expect(200);
    const res = await setStatus(shopA.ownerToken, order.id, 'CREATED').expect(409);
    expect(res.body.error.message).toMatch(/CANCELLED is a final status/);
  });

  it("a rider cannot update someone else's order", async () => {
    const order = await createOrder(shopA.ownerToken);
    await assign(shopA.ownerToken, order.id, riderA1.riderId).expect(200);

    const res = await setStatus(riderA2.riderToken, order.id, 'PICKED_UP').expect(403);
    expect(res.body.error.message).toBe('You can only update orders assigned to you');
    await api().get(`/orders/${order.id}`).set(bearer(riderA2.riderToken)).expect(404);

    const after = await api().get(`/orders/${order.id}`).set(bearer(shopA.ownerToken)).expect(200);
    expect(after.body.status).toBe('ASSIGNED');
  });

  it('a rider cannot cancel or unassign, even their own order', async () => {
    const order = await createOrder(shopA.ownerToken);
    await assign(shopA.ownerToken, order.id, riderA1.riderId).expect(200);

    await setStatus(riderA1.riderToken, order.id, 'CANCELLED').expect(403);
    await setStatus(riderA1.riderToken, order.id, 'CREATED').expect(403);
  });

  it('assigning goes through /assign, not /status', async () => {
    const order = await createOrder(shopA.ownerToken);
    const res = await setStatus(shopA.ownerToken, order.id, 'ASSIGNED').expect(400);
    expect(res.body.error.code).toBe('USE_ASSIGN_ENDPOINT');
  });
});

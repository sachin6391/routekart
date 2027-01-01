import { randomUUID } from 'node:crypto';
import { MAX_WAITING_ORDERS } from '@routekart/shared';
import * as realtime from '../lib/realtime';
import { OrderModel, ProductModel } from '../models';
import { setNotificationQueue } from '../services/notification.service';
import { clearTestDb, startTestDb, stopTestDb } from './db';
import { api, bearer, registerBusiness, type TestBusiness } from './helpers';

const PHONE = '9876543210';
const SLUG = 'green-bakery';

let shop: TestBusiness;
let customer: string;
let cake: string;
let bread: string;

beforeAll(startTestDb, 120_000);
afterAll(async () => {
  setNotificationQueue(null);
  await stopTestDb();
});
afterEach(() => jest.restoreAllMocks());

beforeEach(async () => {
  await clearTestDb();
  await ProductModel.init();
  await OrderModel.init(); // the unique requestId index must exist for the parallel test
  shop = await registerBusiness('Green Bakery');
  customer = await logIn(PHONE, SLUG);
  cake = await addProduct({ name: 'Cake', price: 45000, description: '500 g' });
  bread = await addProduct({ name: 'Bread', price: 4000 });
});

async function logIn(phone: string, slug: string): Promise<string> {
  let otp = '';
  setNotificationQueue(async (job) => {
    otp = job.otp;
  });
  await api().post(`/shop/${slug}/login/otp`).send({ phone }).expect(200);
  const res = await api().post(`/shop/${slug}/login/verify`).send({ phone, otp }).expect(200);
  return res.body.token as string;
}

async function addProduct(body: object, business = shop): Promise<string> {
  const res = await api().post('/products').set(bearer(business.ownerToken)).send(body).expect(201);
  return res.body.id as string;
}

/** One cake and two breads: ₹530. */
const cart = (changes: object = {}) => ({
  requestId: randomUUID(),
  name: 'Asha',
  address: 'House 9, Test Market',
  items: [
    { productId: cake, qty: 1 },
    { productId: bread, qty: 2 },
  ],
  expectedAmount: 53000,
  ...changes,
});
const place = (body: object, token = customer) =>
  api().post(`/shop/${SLUG}/orders`).set(bearer(token)).send(body);

describe('/products', () => {
  it('lets staff add, list, change and delete items', async () => {
    const auth = bearer(shop.ownerToken);
    const list = await api().get('/products').set(auth).expect(200);
    expect(list.body.items.map((p: { name: string }) => p.name)).toEqual(['Bread', 'Cake']);

    const res = await api().patch(`/products/${cake}`).set(auth).send({ price: 50000 }).expect(200);
    expect(res.body).toMatchObject({ name: 'Cake', price: 50000, available: true });
    await api().delete(`/products/${cake}`).set(auth).expect(204);
    await api().delete(`/products/${cake}`).set(auth).expect(404);
  });

  it('checks the input', async () => {
    const auth = bearer(shop.ownerToken);
    for (const body of [
      { name: '', price: 100 },
      { name: 'X', price: 0 },
      { name: 'X', price: 1.5 },
    ])
      await api().post('/products').set(auth).send(body).expect(400);
    await api().patch(`/products/${cake}`).set(auth).send({}).expect(400);
  });

  it('keeps businesses apart and needs a staff login', async () => {
    const other = await registerBusiness('Sharma Medical');
    const auth = bearer(other.ownerToken);
    expect((await api().get('/products').set(auth).expect(200)).body.items).toEqual([]);
    await api().patch(`/products/${cake}`).set(auth).send({ price: 1 }).expect(404);
    await api().delete(`/products/${cake}`).set(auth).expect(404);
    await api().get('/products').set(bearer(customer)).expect(401);
  });

  it('shows customers only available items, with public fields only', async () => {
    await api()
      .patch(`/products/${bread}`)
      .set(bearer(shop.ownerToken))
      .send({ available: false })
      .expect(200);
    const res = await api().get(`/shop/${SLUG}/products`).expect(200);
    expect(res.body.items).toEqual([
      { id: cake, name: 'Cake', description: '500 g', price: 45000 },
    ]);
  });
});

describe('POST /shop/:slug/orders', () => {
  it("creates an order from the shop's prices and tells the dashboard", async () => {
    const emit = jest.spyOn(realtime, 'emitOrderUpdate');
    const res = await place(cart()).expect(201);
    expect(res.body).toMatchObject({
      status: 'CREATED',
      amount: 53000,
      paymentMode: 'COD',
      address: 'House 9, Test Market',
      items: [
        { name: 'Cake', qty: 1, price: 45000 },
        { name: 'Bread', qty: 2, price: 4000 },
      ],
    });
    expect(emit).toHaveBeenCalledWith(shop.businessId, {
      orderId: res.body.id,
      orderNo: res.body.orderNo,
      status: 'CREATED',
      placedByCustomer: true,
    });

    const staff = await api()
      .get(`/orders/${res.body.id}`)
      .set(bearer(shop.ownerToken))
      .expect(200);
    expect(staff.body).toMatchObject({
      source: 'customer',
      customer: { name: 'Asha', phone: PHONE },
    });
    expect(staff.body.requestId).toBeUndefined();

    const mine = await api().get(`/shop/${SLUG}/orders`).set(bearer(customer)).expect(200);
    expect(mine.body.items[0].id).toBe(res.body.id);
  });

  it('ignores a phone or price sent by the page', async () => {
    const res = await place(
      cart({
        phone: '9000000001',
        amount: 1,
        items: [{ productId: cake, qty: 1, price: 1 }],
        expectedAmount: 45000,
      }),
    ).expect(201);
    expect(res.body.amount).toBe(45000);
    expect((await OrderModel.findById(res.body.id))?.customer?.phone).toBe(PHONE);
  });

  it('makes one order when the same request is sent again, also in parallel', async () => {
    const body = cart();
    const first = await place(body).expect(201);
    const again = await place(body).expect(201);
    expect(again.body.id).toBe(first.body.id);

    const twice = cart();
    const results = await Promise.all([place(twice), place(twice), place(twice)]);
    expect(results.map((r) => r.status)).toEqual([201, 201, 201]);
    expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
    expect(await OrderModel.countDocuments()).toBe(2);
  });

  it('refuses a changed price and an unavailable item', async () => {
    const auth = bearer(shop.ownerToken);
    await api().patch(`/products/${cake}`).set(auth).send({ price: 46000 }).expect(200);
    expect((await place(cart()).expect(409)).body.error.code).toBe('PRICE_CHANGED');
    await api().patch(`/products/${bread}`).set(auth).send({ available: false }).expect(200);
    expect((await place(cart()).expect(409)).body.error.code).toBe('ITEM_UNAVAILABLE');
    expect(await OrderModel.countDocuments()).toBe(0);
  });

  it("refuses another shop's item and another shop's customer", async () => {
    const other = await registerBusiness('Sharma Medical');
    const pill = await addProduct({ name: 'Pill', price: 1000 }, other);
    const res = await place(
      cart({ items: [{ productId: pill, qty: 1 }], expectedAmount: 1000 }),
    ).expect(409);
    expect(res.body.error.code).toBe('ITEM_UNAVAILABLE');
    await place(cart(), await logIn(PHONE, 'sharma-medical')).expect(401);
    await api().post(`/shop/${SLUG}/orders`).send(cart()).expect(401);
  });

  it('checks the cart', async () => {
    const twice = [
      { productId: cake, qty: 1 },
      { productId: cake, qty: 1 },
    ];
    for (const change of [
      { items: [] },
      { items: twice, expectedAmount: 90000 },
      { items: [{ productId: cake, qty: 51 }] },
      { items: [{ productId: cake, qty: 0 }] },
      { address: '' },
      { requestId: 'x' },
    ])
      await place(cart(change)).expect(400);
  });

  it('limits how many orders may wait for the shop', async () => {
    for (let i = 0; i < MAX_WAITING_ORDERS; i++) await place(cart()).expect(201);
    expect((await place(cart()).expect(429)).body.error.code).toBe('TOO_MANY_WAITING');
    const order = await OrderModel.findOne();
    await api()
      .post(`/orders/${order?.id}/status`)
      .set(bearer(shop.ownerToken))
      .send({ to: 'CANCELLED' })
      .expect(200);
    await place(cart()).expect(201);
  });
});

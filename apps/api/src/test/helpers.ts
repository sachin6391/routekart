import request from 'supertest';
import { createApp } from '../app';

export const app = createApp();
export const api = () => request(app);

let phoneSeq = 0;
/** A fresh 10-digit phone number for each call. */
export const nextPhone = (): string => `9${String(++phoneSeq).padStart(9, '0')}`;

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export const PASSWORD = 'secret-pass-123';

export interface TestBusiness {
  businessId: string;
  ownerPhone: string;
  ownerToken: string;
  refreshToken: string;
}

export async function registerBusiness(name = 'Sharma Medical'): Promise<TestBusiness> {
  const ownerPhone = nextPhone();
  const res = await api()
    .post('/auth/register-business')
    .send({
      business: {
        name,
        phone: nextPhone(),
        address: 'MG Road, Indore',
        location: { type: 'Point', coordinates: [75.8577, 22.7196] },
      },
      owner: { name: 'Owner', phone: ownerPhone, password: PASSWORD },
    })
    .expect(201);
  return {
    businessId: res.body.business.id,
    ownerPhone,
    ownerToken: res.body.accessToken,
    refreshToken: res.body.refreshToken,
  };
}

export interface TestRider {
  riderId: string;
  riderToken: string;
}

/** Creates a rider through the API, then logs in with the temporary password. */
export async function createRider(ownerToken: string, maxOrders?: number): Promise<TestRider> {
  const phone = nextPhone();
  const created = await api()
    .post('/riders')
    .set(bearer(ownerToken))
    .send({ name: 'Rider', phone, vehicle: 'Bike', maxOrders })
    .expect(201);
  const login = await api()
    .post('/auth/login')
    .send({ phone, password: created.body.temporaryPassword })
    .expect(200);
  return { riderId: created.body.rider.id, riderToken: login.body.accessToken };
}

/** The customer pin of test orders (Vijay Nagar, Indore), as [lng, lat]. */
export const CUSTOMER_PIN: [number, number] = [75.8937, 22.7533];

export async function createOrder(
  ownerToken: string,
  options: { paymentMode?: 'COD' | 'PREPAID'; pin?: [number, number] } = {},
): Promise<{ id: string; orderNo: string }> {
  const res = await api()
    .post('/orders')
    .set(bearer(ownerToken))
    .send({
      customer: {
        name: 'Ramesh',
        phone: nextPhone(),
        address: '12 Vijay Nagar, Indore',
        location: { type: 'Point', coordinates: options.pin ?? CUSTOMER_PIN },
      },
      items: [
        { name: 'Paracetamol 500mg', qty: 2, price: 3000 },
        { name: 'ORS', qty: 1, price: 2150 },
      ],
      paymentMode: options.paymentMode ?? 'COD',
    })
    .expect(201);
  return { id: res.body.id, orderNo: res.body.orderNo };
}

export function assign(ownerToken: string, orderId: string, riderId: string) {
  return api().post(`/orders/${orderId}/assign`).set(bearer(ownerToken)).send({ riderId });
}

export function setStatus(token: string, orderId: string, to: string, note?: string) {
  return api().post(`/orders/${orderId}/status`).set(bearer(token)).send({ to, note });
}

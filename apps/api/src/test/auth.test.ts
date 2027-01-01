import { BusinessModel } from '../models';
import { api, bearer, nextPhone, PASSWORD, registerBusiness } from './helpers';
import { clearTestDb, startTestDb, stopTestDb } from './db';

beforeAll(startTestDb, 120_000);
afterEach(clearTestDb);
afterAll(stopTestDb);

describe('register + login flow', () => {
  it('registers a business with its owner and returns tokens', async () => {
    const ownerPhone = nextPhone();
    const res = await api()
      .post('/auth/register-business')
      .send({
        business: {
          name: 'Gupta Kirana Store',
          phone: '98765 43210',
          address: 'Rajwada, Indore',
          location: { type: 'Point', coordinates: [75.8577, 22.7196] },
        },
        owner: { name: 'Anil Gupta', phone: ownerPhone, password: PASSWORD },
      })
      .expect(201);

    expect(res.body.business).toMatchObject({
      name: 'Gupta Kirana Store',
      slug: 'gupta-kirana-store',
      phone: '9876543210',
    });
    expect(res.body.user).toMatchObject({
      name: 'Anil Gupta',
      role: 'owner',
      businessId: res.body.business.id,
    });
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.refreshToken).toEqual(expect.any(String));
  });

  it('logs in with phone + password and the access token works', async () => {
    const biz = await registerBusiness();
    const res = await api()
      .post('/auth/login')
      .send({ phone: biz.ownerPhone, password: PASSWORD })
      .expect(200);

    expect(res.body.user.role).toBe('owner');
    expect(res.body.accessTokenExpiresIn).toBe(900);
    await api().get('/riders').set(bearer(res.body.accessToken)).expect(200);
  });

  it('rejects a wrong password and an unknown phone with the same 401', async () => {
    const biz = await registerBusiness();
    const wrongPassword = await api()
      .post('/auth/login')
      .send({ phone: biz.ownerPhone, password: 'nope-nope' });
    const unknownPhone = await api()
      .post('/auth/login')
      .send({ phone: nextPhone(), password: PASSWORD });

    expect(wrongPassword.status).toBe(401);
    expect(unknownPhone.status).toBe(401);
    expect(wrongPassword.body.error.message).toBe(unknownPhone.body.error.message);
  });

  it('does not register the same owner phone twice, and creates nothing on failure', async () => {
    const biz = await registerBusiness();
    const res = await api()
      .post('/auth/register-business')
      .send({
        business: {
          name: 'Second Shop',
          phone: nextPhone(),
          address: 'Somewhere',
          location: { type: 'Point', coordinates: [75.8, 22.7] },
        },
        owner: { name: 'Same Owner', phone: biz.ownerPhone, password: PASSWORD },
      })
      .expect(409);

    expect(res.body.error.message).toBe('This phone number is already registered');
    // The transaction rolled back: the second business was not left behind.
    expect(await BusinessModel.countDocuments({ name: 'Second Shop' })).toBe(0);
  });

  it('returns 400 with details for an invalid body', async () => {
    const res = await api().post('/auth/login').send({ phone: '12', password: '' }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: 'phone' })]),
    );
  });

  it('needs a token for protected routes', async () => {
    await api().get('/orders').expect(401);
    await api().get('/orders').set(bearer('not-a-jwt')).expect(401);
  });
});

describe('GET /auth/me', () => {
  it('returns the current user and their business', async () => {
    const biz = await registerBusiness('Mehta Bakery');
    const res = await api().get('/auth/me').set(bearer(biz.ownerToken)).expect(200);

    expect(res.body.business).toMatchObject({ id: biz.businessId, name: 'Mehta Bakery' });
    expect(res.body.user).toMatchObject({
      role: 'owner',
      phone: biz.ownerPhone,
      businessId: biz.businessId,
    });
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('needs a token', async () => {
    await api().get('/auth/me').expect(401);
  });
});

describe('CORS', () => {
  it('allows the web origin and no other', async () => {
    const allowed = await api().get('/health').set('Origin', 'http://localhost:3000');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');

    const other = await api().get('/health').set('Origin', 'https://evil.example');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('refresh + logout', () => {
  it('rotates refresh tokens: the old one stops working', async () => {
    const biz = await registerBusiness();
    const first = await api()
      .post('/auth/refresh')
      .send({ refreshToken: biz.refreshToken })
      .expect(200);
    expect(first.body.refreshToken).not.toBe(biz.refreshToken);

    await api().post('/auth/refresh').send({ refreshToken: biz.refreshToken }).expect(401);
  });

  it('treats reuse of an old refresh token as theft and revokes all sessions', async () => {
    const biz = await registerBusiness();
    const rotated = await api()
      .post('/auth/refresh')
      .send({ refreshToken: biz.refreshToken })
      .expect(200);

    await api().post('/auth/refresh').send({ refreshToken: biz.refreshToken }).expect(401);
    await api().post('/auth/refresh').send({ refreshToken: rotated.body.refreshToken }).expect(401);
  });

  it('logout revokes the refresh token', async () => {
    const biz = await registerBusiness();
    await api().post('/auth/logout').send({ refreshToken: biz.refreshToken }).expect(204);
    await api().post('/auth/refresh').send({ refreshToken: biz.refreshToken }).expect(401);
  });
});

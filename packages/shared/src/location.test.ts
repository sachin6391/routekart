import { locationBatchSchema, locationPingSchema } from './location';

const ping = {
  lat: 28.4744,
  lng: 77.504,
  speed: 6.5,
  heading: 90,
  battery: 80,
  accuracy: 8,
  recordedAt: '2026-12-23T10:00:00.000Z',
};

describe('locationPingSchema', () => {
  it('accepts a full ping', () => {
    expect(locationPingSchema.parse(ping)).toEqual(ping);
  });

  it('accepts a ping with only lat, lng and recordedAt', () => {
    expect(
      locationPingSchema.safeParse({ lat: 1, lng: 2, recordedAt: '2026-12-23T15:30:00+05:30' })
        .success,
    ).toBe(true);
  });

  it.each([
    ['lat out of range', { lat: 91 }],
    ['lng out of range', { lng: -181 }],
    ['battery over 100', { battery: 101 }],
    ['negative speed', { speed: -1 }],
    ['recordedAt not ISO', { recordedAt: 'yesterday' }],
  ])('rejects %s', (_label, patch) => {
    expect(locationPingSchema.safeParse({ ...ping, ...patch }).success).toBe(false);
  });

  it('limits a batch to 1–500 pings', () => {
    expect(locationBatchSchema.safeParse({ pings: [] }).success).toBe(false);
    expect(locationBatchSchema.safeParse({ pings: [ping] }).success).toBe(true);
    expect(locationBatchSchema.safeParse({ pings: Array(501).fill(ping) }).success).toBe(false);
  });
});

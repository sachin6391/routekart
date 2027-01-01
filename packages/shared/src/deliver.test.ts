import { deliverOrderSchema } from './schemas';

const at = { lat: 28.47, lng: 77.5 };

describe('deliverOrderSchema', () => {
  it('accepts an OTP delivery', () => {
    expect(deliverOrderSchema.parse({ method: 'otp', otp: '0427', ...at })).toEqual({
      method: 'otp',
      otp: '0427',
      ...at,
    });
  });

  it('rejects an OTP that is not 4 digits', () => {
    for (const otp of ['123', '12345', '12a4', ''])
      expect(deliverOrderSchema.safeParse({ method: 'otp', otp, ...at }).success).toBe(false);
  });

  it('needs a note with a photo', () => {
    const photo = {
      method: 'photo',
      photoUrl: 'https://res.cloudinary.com/x/image/upload/a.jpg',
      ...at,
    };
    expect(deliverOrderSchema.safeParse(photo).success).toBe(false);
    expect(deliverOrderSchema.safeParse({ ...photo, note: '  ' }).success).toBe(false);
    expect(deliverOrderSchema.safeParse({ ...photo, note: 'Left with guard' }).success).toBe(true);
  });

  it('needs the rider location', () => {
    expect(deliverOrderSchema.safeParse({ method: 'otp', otp: '1234' }).success).toBe(false);
  });

  it('rejects an unknown method', () => {
    expect(deliverOrderSchema.safeParse({ method: 'signature', ...at }).success).toBe(false);
  });
});

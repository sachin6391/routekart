import { customerPhoneSchema, verifyLoginOtpSchema } from './customer';

describe('customerPhoneSchema', () => {
  it.each(['9876543210', '+91 98765 43210', '919876543210', '09876543210', ' 98765-43210 '])(
    'reads %s as the same number',
    (input) => expect(customerPhoneSchema.parse(input)).toBe('9876543210'),
  );

  it('keeps a 10-digit number that starts with 91', () => {
    expect(customerPhoneSchema.parse('9198765432')).toBe('9198765432');
  });

  it.each(['12345', '1234567890', '98765432101', 'abcdefghij', ''])('refuses %s', (input) =>
    expect(customerPhoneSchema.safeParse(input).success).toBe(false),
  );
});

describe('verifyLoginOtpSchema', () => {
  it('needs exactly 6 digits', () => {
    const ok = (otp: string) =>
      verifyLoginOtpSchema.safeParse({ phone: '9876543210', otp }).success;
    expect(ok('012345')).toBe(true);
    expect(ok('1234')).toBe(false);
    expect(ok('12345a')).toBe(false);
  });
});

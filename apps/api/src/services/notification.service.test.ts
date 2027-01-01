import {
  buildLoginOtpMessage,
  buildOutForDeliveryMessage,
  jobLabel,
  maskPhone,
  queueNotification,
  sendNotification,
  setNotificationProvider,
  setNotificationQueue,
  ConsoleProvider,
  type NotificationProvider,
  type OutForDeliveryJob,
} from './notification.service';

const job: OutForDeliveryJob = {
  kind: 'out-for-delivery',
  to: '9876543210',
  orderNo: 'RK-1001',
  businessName: 'Sharma Medical',
  trackUrl: 'http://localhost:3000/track/abc',
  otp: '0427',
};

afterEach(() => {
  setNotificationProvider(new ConsoleProvider());
  setNotificationQueue(null);
});

describe('buildOutForDeliveryMessage', () => {
  it('uses the agreed text', () => {
    expect(buildOutForDeliveryMessage(job)).toBe(
      'Your order RK-1001 from Sharma Medical is on the way. ' +
        'Track: http://localhost:3000/track/abc. Share OTP 0427 only at delivery.',
    );
  });
});

describe('login OTP', () => {
  const login = {
    kind: 'login-otp',
    to: '9876543210',
    businessName: 'Sharma Medical',
    otp: '012345',
  } as const;

  it('has its own text, and a log label without the OTP', () => {
    expect(buildLoginOtpMessage(login)).toBe(
      '012345 is your OTP to log in to Sharma Medical. ' +
        'It works for 5 minutes. Do not share it with anyone.',
    );
    expect(jobLabel(login)).toBe('login-otp SMS to ******3210');
  });
});

describe('maskPhone', () => {
  it('keeps the last 4 digits', () => {
    expect(maskPhone('9876543210')).toBe('******3210');
    expect(maskPhone('123')).toBe('123');
  });
});

describe('sendNotification', () => {
  it('sends through the provider, and throws its error so the job retries', async () => {
    const sent: [string, string][] = [];
    const provider: NotificationProvider = {
      name: 'fake',
      send: async (to, message) => {
        sent.push([to, message]);
      },
    };
    setNotificationProvider(provider);
    await sendNotification(job);
    expect(sent).toEqual([['9876543210', buildOutForDeliveryMessage(job)]]);

    setNotificationProvider({ name: 'down', send: () => Promise.reject(new Error('SMS down')) });
    await expect(sendNotification(job)).rejects.toThrow('SMS down');
  });
});

describe('queueNotification', () => {
  it('does not throw when the queue is down or missing', async () => {
    await expect(queueNotification(job)).resolves.toBeUndefined();
    setNotificationQueue(() => Promise.reject(new Error('redis down')));
    await expect(queueNotification(job)).resolves.toBeUndefined();
  });
});

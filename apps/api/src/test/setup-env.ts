// Runs before every test file, before any app code is imported.
// Set everything, so values from a local apps/api/.env never leak into tests.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.PORT = '4999'; // not used: Supertest binds its own port
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/unused-in-tests';
process.env.REDIS_URL = 'redis://127.0.0.1:6379';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-that-is-long-enough-123456';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-that-is-long-enough-123456';
process.env.CLOUDINARY_CLOUD_NAME = 'routekart-test';
process.env.CLOUDINARY_API_KEY = '123456789012345';
process.env.CLOUDINARY_API_SECRET = 'test-cloudinary-secret';
// No real routing API in tests: an empty key means "not set" (straight-line estimates).
process.env.ORS_API_KEY = '';
// No real WhatsApp messages in tests.
process.env.WHATSAPP_TOKEN = '';
process.env.WHATSAPP_PHONE_NUMBER_ID = '';

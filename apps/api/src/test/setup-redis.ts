import { getRedis, setRedisClient } from '../config/redis';
import { createTestRedis } from './redis-mock';

// Every test file gets an in-memory Redis, emptied before each test.
setRedisClient(createTestRedis());

beforeEach(async () => {
  await getRedis().flushall();
});

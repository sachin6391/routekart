import { buildHealthReport, mapMongoState, mapRedisStatus } from './health.service';

describe('mapMongoState', () => {
  it.each([
    [0, 'disconnected'],
    [1, 'connected'],
    [2, 'connecting'],
    [3, 'disconnected'],
  ])('maps readyState %i to %s', (state, expected) => {
    expect(mapMongoState(state)).toBe(expected);
  });
});

describe('mapRedisStatus', () => {
  it.each([
    ['ready', 'connected'],
    ['connecting', 'connecting'],
    ['reconnecting', 'connecting'],
    ['end', 'disconnected'],
    ['not-initialized', 'disconnected'],
  ])('maps %s to %s', (status, expected) => {
    expect(mapRedisStatus(status)).toBe(expected);
  });
});

describe('buildHealthReport', () => {
  it('is ok when both MongoDB and Redis are connected', () => {
    const report = buildHealthReport({
      mongoReadyState: 1,
      redisStatus: 'ready',
      uptimeSeconds: 12.4,
    });
    expect(report).toEqual({
      status: 'ok',
      uptimeSeconds: 12,
      mongodb: 'connected',
      redis: 'connected',
    });
  });

  it('is degraded when one dependency is down', () => {
    const report = buildHealthReport({ mongoReadyState: 1, redisStatus: 'end', uptimeSeconds: 1 });
    expect(report.status).toBe('degraded');
    expect(report.redis).toBe('disconnected');
  });
});

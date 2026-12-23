export type DependencyStatus = 'connected' | 'connecting' | 'disconnected';

export interface HealthReport {
  status: 'ok' | 'degraded';
  uptimeSeconds: number;
  mongodb: DependencyStatus;
  redis: DependencyStatus;
}

export interface HealthInputs {
  mongoReadyState: number;
  redisStatus: string;
  uptimeSeconds: number;
}

// Mongoose readyState: 0 disconnected, 1 connected, 2 connecting, 3 disconnecting.
export function mapMongoState(readyState: number): DependencyStatus {
  if (readyState === 1) return 'connected';
  if (readyState === 2) return 'connecting';
  return 'disconnected';
}

// ioredis status: wait, connecting, connect, ready, reconnecting, close, end.
export function mapRedisStatus(status: string): DependencyStatus {
  if (status === 'ready') return 'connected';
  if (status === 'connecting' || status === 'connect' || status === 'reconnecting') {
    return 'connecting';
  }
  return 'disconnected';
}

export function buildHealthReport(inputs: HealthInputs): HealthReport {
  const mongodb = mapMongoState(inputs.mongoReadyState);
  const redis = mapRedisStatus(inputs.redisStatus);
  const allConnected = mongodb === 'connected' && redis === 'connected';
  return {
    status: allConnected ? 'ok' : 'degraded',
    uptimeSeconds: Math.round(inputs.uptimeSeconds),
    mongodb,
    redis,
  };
}

import pino from 'pino';
import { env } from '../config/env';

function defaultLevel(): pino.LevelWithSilent {
  if (env.NODE_ENV === 'test') return 'silent';
  return 'info';
}

export const logger = pino({
  level: env.LOG_LEVEL ?? defaultLevel(),
  // Never write tokens or cookies to the logs.
  redact: ['req.headers.authorization', 'req.headers.cookie'],
  transport:
    env.NODE_ENV === 'development'
      ? { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:HH:MM:ss' } }
      : undefined,
});

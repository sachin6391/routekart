import type { Request, Response } from 'express';
import { getMongoReadyState } from '../config/mongo';
import { getRedisStatus } from '../config/redis';
import { buildHealthReport } from '../services/health.service';

export function getHealth(_req: Request, res: Response): void {
  const report = buildHealthReport({
    mongoReadyState: getMongoReadyState(),
    redisStatus: getRedisStatus(),
    uptimeSeconds: process.uptime(),
  });
  res.status(report.status === 'ok' ? 200 : 503).json(report);
}

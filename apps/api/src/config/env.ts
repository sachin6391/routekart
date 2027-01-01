import 'dotenv/config';
import { z } from 'zod';

function isParsableUrl(value: string): boolean {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z
    .string()
    .regex(/^mongodb(\+srv)?:\/\//, 'MONGODB_URI must start with mongodb:// or mongodb+srv://'),
  REDIS_URL: z
    .string()
    .regex(/^rediss?:\/\//, 'REDIS_URL must start with redis:// or rediss://')
    .refine(isParsableUrl, 'REDIS_URL is not a valid URL (is it still the placeholder?)'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
  /** Public address of the web app, used in tracking links sent to customers. */
  WEB_URL: z
    .string()
    .url('WEB_URL must be a full URL, like http://192.168.1.5:3000')
    .default('http://localhost:3000')
    .transform((s) => s.replace(/\/+$/, '')),
  /**
   * Cloudinary, for delivery proof photos. Optional: without them GET /uploads/signature
   * answers 503 and photo proof cannot be used. The secret never leaves the API.
   */
  CLOUDINARY_CLOUD_NAME: z.string().trim().min(1).optional(),
  CLOUDINARY_API_KEY: z.string().trim().min(1).optional(),
  CLOUDINARY_API_SECRET: z.string().trim().min(1).optional(),
  /**
   * OpenRouteService key, for road distances (auto-assign and routes). Optional: without it,
   * distances are estimated as straight line × 1.3 at 20 km/h.
   */
  ORS_API_KEY: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || undefined),
  /** Browser origins allowed by CORS, comma-separated. */
  WEB_ORIGIN: z
    .string()
    .default('http://localhost:3000')
    .transform((s) =>
      s
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    ),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    console.error(`Invalid environment variables (check apps/api/.env):\n${issues}`);
    process.exit(1);
  }
  return parsed.data;
}

export const env = loadEnv();

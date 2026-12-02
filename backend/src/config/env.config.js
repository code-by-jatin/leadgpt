import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1), RABBITMQ_URL: z.string().min(1),
  JWT_SECRET: z.string().min(24), ADMIN_EMAIL: z.string().email(), ADMIN_PASSWORD: z.string().min(8),
  FRONTEND_URL: z.string().url(),
  NYLAS_API_KEY: z.string().default(''), NYLAS_CLIENT_ID: z.string().default(''),
  NYLAS_API_URI: z.string().url().default('https://api.us.nylas.com'),
  NYLAS_REDIRECT_URI: z.string().url(), NYLAS_WEBHOOK_SECRET: z.string().default(''),
  RABBITMQ_EXCHANGE: z.string().default('outreach.execution'),
  RABBITMQ_QUEUE_SEND: z.string().default('outreach.send'), RABBITMQ_QUEUE_EVENTS: z.string().default('outreach.events'),
  RABBITMQ_PREFETCH: z.coerce.number().int().positive().default(5),
  CRON_DUE_JOBS: z.string().default('* * * * *'),
  CRON_MAINTENANCE: z.string().default('*/5 * * * *'),
  DAILY_SEND_LIMIT: z.coerce.number().int().positive().default(20),
  MAX_SEND_ATTEMPTS: z.coerce.number().int().positive().default(3),
  DRY_RUN: z.enum(['true', 'false']).default('true')
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const config = Object.freeze(parsed.data);

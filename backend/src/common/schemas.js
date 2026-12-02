import { z } from 'zod';

export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid resource id');
export const pageQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20)
});
export const jobsQuerySchema = pageQuerySchema.extend({
  status: z.enum(['queued', 'published', 'processing', 'sent', 'failed', 'cancelled']).optional()
});
export const webhookSchema = z.object({
  id: z.string().min(1), type: z.string().min(1), data: z.record(z.string(), z.unknown()).optional()
});
export const nylasCallbackSchema = z.object({ code: z.string().min(1), state: z.string().min(1) });
export const webhookChallengeSchema = z.object({ challenge: z.string().min(1) });

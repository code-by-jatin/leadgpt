import { z } from 'zod';

const stepSchema = z.object({
  stepNumber: z.number().int().positive(), subject: z.string().min(1).max(200),
  body: z.string().min(1).max(20000), delayMinutes: z.number().int().min(0).max(525600)
});

export const createCampaignSchema = z.object({
  name: z.string().trim().min(1).max(120), mailboxId: z.string().regex(/^[a-f\d]{24}$/i),
  steps: z.array(stepSchema).min(2).max(10)
}).refine((value) => value.steps.every((step, index) => step.stepNumber === index + 1), {
  message: 'Steps must be ordered and numbered starting at 1', path: ['steps']
});

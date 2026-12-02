import { z } from 'zod';

export const csvProspectSchema = z.object({
  firstName: z.string().trim().max(100).default(''),
  lastName: z.string().trim().max(100).default(''),
  email: z.string().trim().email().transform((email) => email.toLowerCase()),
  company: z.string().trim().max(200).default(''),
  title: z.string().trim().max(200).default('')
});

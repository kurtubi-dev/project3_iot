import { z } from 'zod';

export const updateRuntimeConfigSchema = z.object({
  value: z.union([z.number(), z.string(), z.boolean(), z.record(z.unknown())]),
  description: z.string().trim().max(500).optional(),
});

export type UpdateRuntimeConfigInput = z.infer<typeof updateRuntimeConfigSchema>;

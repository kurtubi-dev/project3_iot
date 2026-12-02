import { RiskLevel, WarningStatus, WarningType } from '@prisma/client';
import { z } from 'zod';

export const listWarningsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  warningType: z.nativeEnum(WarningType).optional(),
  riskLevel: z.nativeEnum(RiskLevel).optional(),
  status: z.nativeEnum(WarningStatus).optional(),
  sensorId: z.string().uuid().optional(),
});

export type ListWarningsQuery = z.infer<typeof listWarningsQuerySchema>;

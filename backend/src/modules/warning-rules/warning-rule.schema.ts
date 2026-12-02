import { RiskLevel, SensorType, ThresholdOperator } from '@prisma/client';
import { z } from 'zod';

export const listWarningRulesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sensorType: z.nativeEnum(SensorType).optional(),
  isActive: z.coerce.boolean().optional(),
});

export const createWarningRuleSchema = z.object({
  name: z.string().trim().min(2).max(150),
  sensorType: z.nativeEnum(SensorType),
  parameter: z.string().trim().min(1).max(100),
  unit: z.string().trim().min(1).max(30),
  riskLevel: z.nativeEnum(RiskLevel),
  operator: z.nativeEnum(ThresholdOperator),
  thresholdValue: z.number().finite(),
  isActive: z.boolean().default(true),
});

export const updateWarningRuleSchema = createWarningRuleSchema.partial();

export const toggleWarningRuleStatusSchema = z.object({
  isActive: z.boolean(),
});

export type ListWarningRulesQuery = z.infer<typeof listWarningRulesQuerySchema>;
export type CreateWarningRuleInput = z.infer<typeof createWarningRuleSchema>;
export type UpdateWarningRuleInput = z.infer<typeof updateWarningRuleSchema>;

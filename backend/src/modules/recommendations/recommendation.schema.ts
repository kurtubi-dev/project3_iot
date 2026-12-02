import { RecommendationStatus } from '@prisma/client';
import { z } from 'zod';

export const listRecommendationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  gateId: z.string().uuid().optional(),
  status: z.nativeEnum(RecommendationStatus).optional(),
});

export const rejectRecommendationSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export type ListRecommendationsQuery = z.infer<typeof listRecommendationsQuerySchema>;

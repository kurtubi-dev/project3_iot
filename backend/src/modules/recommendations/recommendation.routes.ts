import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { authenticate } from '../../core/middlewares/auth.middleware.js';
import { requireRoles } from '../../core/middlewares/role.middleware.js';
import {
  validateBody,
  validateQuery,
} from '../../core/middlewares/validate.middleware.js';
import { recommendationController } from './recommendation.controller.js';
import {
  listRecommendationsQuerySchema,
  rejectRecommendationSchema,
} from './recommendation.schema.js';

export const recommendationRouter = Router();

recommendationRouter.use(authenticate);

recommendationRouter.get(
  '/',
  validateQuery(listRecommendationsQuerySchema),
  recommendationController.listRecommendations
);
recommendationRouter.get('/:id', recommendationController.getRecommendationById);

recommendationRouter.post(
  '/:id/approve',
  requireRoles(UserRole.ADMIN, UserRole.PETUGAS_LAPANGAN),
  recommendationController.approveRecommendation
);
recommendationRouter.post(
  '/:id/reject',
  requireRoles(UserRole.ADMIN, UserRole.PETUGAS_LAPANGAN),
  validateBody(rejectRecommendationSchema),
  recommendationController.rejectRecommendation
);

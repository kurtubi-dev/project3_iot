import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { authenticate } from '../../core/middlewares/auth.middleware.js';
import { requireRoles } from '../../core/middlewares/role.middleware.js';
import { validateQuery } from '../../core/middlewares/validate.middleware.js';
import { warningController } from './warning.controller.js';
import { listWarningsQuerySchema } from './warning.schema.js';

export const warningRouter = Router();

warningRouter.use(authenticate);

warningRouter.get(
  '/',
  validateQuery(listWarningsQuerySchema),
  warningController.listWarnings
);
warningRouter.get('/:id', warningController.getWarningById);

warningRouter.patch(
  '/:id/acknowledge',
  requireRoles(UserRole.ADMIN, UserRole.PETUGAS_LAPANGAN),
  warningController.acknowledgeWarning
);
warningRouter.patch(
  '/:id/resolve',
  requireRoles(UserRole.ADMIN, UserRole.PETUGAS_LAPANGAN),
  warningController.resolveWarning
);

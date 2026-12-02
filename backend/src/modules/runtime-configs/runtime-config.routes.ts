import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { authenticate } from '../../core/middlewares/auth.middleware.js';
import { requireRoles } from '../../core/middlewares/role.middleware.js';
import { validateBody } from '../../core/middlewares/validate.middleware.js';
import { runtimeConfigController } from './runtime-config.controller.js';
import { updateRuntimeConfigSchema } from './runtime-config.schema.js';

export const runtimeConfigRouter = Router();

runtimeConfigRouter.use(authenticate, requireRoles(UserRole.ADMIN));

runtimeConfigRouter.get('/', runtimeConfigController.listConfigs);
runtimeConfigRouter.patch(
  '/:key',
  validateBody(updateRuntimeConfigSchema),
  runtimeConfigController.updateConfig
);

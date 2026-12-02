import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { authenticate } from '../../core/middlewares/auth.middleware.js';
import { requireRoles } from '../../core/middlewares/role.middleware.js';
import {
  validateBody,
  validateQuery,
} from '../../core/middlewares/validate.middleware.js';
import { warningRuleController } from './warning-rule.controller.js';
import {
  createWarningRuleSchema,
  listWarningRulesQuerySchema,
  toggleWarningRuleStatusSchema,
  updateWarningRuleSchema,
} from './warning-rule.schema.js';

export const warningRuleRouter = Router();

warningRuleRouter.use(authenticate, requireRoles(UserRole.ADMIN));

warningRuleRouter.get(
  '/',
  validateQuery(listWarningRulesQuerySchema),
  warningRuleController.listRules
);
warningRuleRouter.post(
  '/',
  validateBody(createWarningRuleSchema),
  warningRuleController.createRule
);
warningRuleRouter.patch(
  '/:id',
  validateBody(updateWarningRuleSchema),
  warningRuleController.updateRule
);
warningRuleRouter.patch(
  '/:id/status',
  validateBody(toggleWarningRuleStatusSchema),
  warningRuleController.toggleStatus
);

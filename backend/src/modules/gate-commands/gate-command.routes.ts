import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { authenticate } from '../../core/middlewares/auth.middleware.js';
import { requireRoles } from '../../core/middlewares/role.middleware.js';
import {
  validateBody,
  validateQuery,
} from '../../core/middlewares/validate.middleware.js';
import { gateCommandController } from './gate-command.controller.js';
import {
  createGateCommandSchema,
  listGateCommandsQuerySchema,
  listGateOperationLogsQuerySchema,
} from './gate-command.schema.js';

export const gateCommandRouter = Router();
gateCommandRouter.use(authenticate);

gateCommandRouter.get(
  '/',
  validateQuery(listGateCommandsQuerySchema),
  gateCommandController.listCommands
);
gateCommandRouter.get('/:id', gateCommandController.getCommandById);

gateCommandRouter.post(
  '/',
  requireRoles(UserRole.ADMIN, UserRole.PETUGAS_LAPANGAN),
  validateBody(createGateCommandSchema),
  gateCommandController.createCommand
);
gateCommandRouter.post(
  '/:id/approve',
  requireRoles(UserRole.ADMIN, UserRole.PETUGAS_LAPANGAN),
  gateCommandController.approveCommand
);
gateCommandRouter.post(
  '/:id/cancel',
  requireRoles(UserRole.ADMIN, UserRole.PETUGAS_LAPANGAN),
  gateCommandController.cancelCommand
);

export const gateOperationLogRouter = Router();
gateOperationLogRouter.use(authenticate);
gateOperationLogRouter.get(
  '/',
  validateQuery(listGateOperationLogsQuerySchema),
  gateCommandController.listOperationLogs
);

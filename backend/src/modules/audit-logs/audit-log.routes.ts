import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { authenticate } from '../../core/middlewares/auth.middleware.js';
import { requireRoles } from '../../core/middlewares/role.middleware.js';
import { validateQuery } from '../../core/middlewares/validate.middleware.js';
import { auditLogController } from './audit-log.controller.js';
import { listAuditLogsQuerySchema } from './audit-log.schema.js';

export const auditLogRouter = Router();

auditLogRouter.use(authenticate, requireRoles(UserRole.ADMIN));

auditLogRouter.get(
  '/',
  validateQuery(listAuditLogsQuerySchema),
  auditLogController.listAuditLogs
);
auditLogRouter.get('/:id', auditLogController.getAuditLogById);

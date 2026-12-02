import { Router } from 'express';
import { authenticate } from '../../core/middlewares/auth.middleware.js';
import { validateQuery } from '../../core/middlewares/validate.middleware.js';
import { telemetryController } from './telemetry.controller.js';
import {
  latestTelemetryQuerySchema,
  listTelemetryQuerySchema,
} from './telemetry.schema.js';

export const telemetryRouter = Router();

telemetryRouter.use(authenticate);

telemetryRouter.get(
  '/',
  validateQuery(listTelemetryQuerySchema),
  telemetryController.listTelemetry
);
telemetryRouter.get(
  '/latest',
  validateQuery(latestTelemetryQuerySchema),
  telemetryController.getLatestTelemetry
);
telemetryRouter.get(
  '/history',
  validateQuery(listTelemetryQuerySchema),
  telemetryController.listTelemetry
);
telemetryRouter.get('/:id', telemetryController.getTelemetryById);

import { SensorType, TelemetryValidityStatus } from '@prisma/client';
import { z } from 'zod';

export const listTelemetryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  deviceId: z.string().uuid().optional(),
  sensorId: z.string().uuid().optional(),
  validityStatus: z.nativeEnum(TelemetryValidityStatus).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  sortBy: z.enum(['measuredAt', 'receivedAt', 'value']).default('measuredAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const latestTelemetryQuerySchema = z.object({
  deviceId: z.string().uuid().optional(),
  sensorType: z.nativeEnum(SensorType).optional(),
});

export const inboundTelemetryPayloadSchema = z.object({
  message_id: z.string().trim().min(1).max(100),
  device_code: z.string().trim().min(1).max(50),
  sensor_code: z.string().trim().min(1).max(50),
  timestamp: z.string().datetime({ offset: true }).or(z.string().datetime()),
  value: z.number().finite(),
  unit: z.string().trim().min(1).max(30),
});

export type ListTelemetryQuery = z.infer<typeof listTelemetryQuerySchema>;
export type LatestTelemetryQuery = z.infer<typeof latestTelemetryQuerySchema>;
export type InboundTelemetryPayload = z.infer<typeof inboundTelemetryPayloadSchema>;

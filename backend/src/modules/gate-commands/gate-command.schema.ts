import { GateCommandSource, GateCommandStatus, GateCommandType } from '@prisma/client';
import { z } from 'zod';

export const listGateCommandsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  gateId: z.string().uuid().optional(),
  status: z.nativeEnum(GateCommandStatus).optional(),
  source: z.nativeEnum(GateCommandSource).optional(),
});

export const listGateOperationLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  gateId: z.string().uuid().optional(),
});

export const createGateCommandSchema = z.object({
  gateId: z.string().uuid(),
  commandType: z.nativeEnum(GateCommandType),
  targetOpening: z.number().min(0).max(100).optional(),
  source: z.nativeEnum(GateCommandSource).default(GateCommandSource.MANUAL),
  recommendationId: z.string().uuid().optional(),
});

export const commandAckPayloadSchema = z.object({
  command_id: z.string().uuid(),
  event_type: z.enum([
    'DELIVERY_ACKNOWLEDGED',
    'GATE_MOVING',
    'EXECUTION_SUCCEEDED',
    'EXECUTION_FAILED',
  ]),
  actual_opening: z.number().min(0).max(100).optional(),
  description: z.string().optional(),
  occurred_at: z.string().optional(),
});

export type ListGateCommandsQuery = z.infer<typeof listGateCommandsQuerySchema>;
export type ListGateOperationLogsQuery = z.infer<typeof listGateOperationLogsQuerySchema>;
export type CreateGateCommandInput = z.infer<typeof createGateCommandSchema>;

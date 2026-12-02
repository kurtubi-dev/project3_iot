import {
  GateCommandEventType,
  GateCommandFailureType,
  GateCommandStatus,
  GateCommandType,
  GateOperationFinalStatus,
  GateOperationalStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import { prisma } from '../../core/database/prisma.client.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../core/errors/app-error.js';
import { logger } from '../../core/logger/logger.js';
import { mqttService } from '../../integrations/mqtt/mqtt.client.js';
import { auditLogService } from '../audit-logs/audit-log.service.js';
import { runtimeConfigService } from '../runtime-configs/runtime-config.service.js';
import {
  commandAckPayloadSchema,
  CreateGateCommandInput,
  ListGateCommandsQuery,
  ListGateOperationLogsQuery,
} from './gate-command.schema.js';

export class GateCommandService {
  private resolveTargetOpening(type: GateCommandType, target?: number): number {
    if (type === GateCommandType.OPEN) return 100;
    if (type === GateCommandType.CLOSE) return 0;
    if (target === undefined || target < 0 || target > 100) {
      throw new BadRequestError(
        'targetOpening wajib diisi (0-100) untuk commandType SET_PERCENTAGE',
        'INVALID_TARGET_OPENING'
      );
    }
    return target;
  }

  async listCommands(query: ListGateCommandsQuery) {
    const { page, limit, gateId, status, source } = query;
    const where: Prisma.GateCommandWhereInput = {};
    if (gateId) where.gateId = gateId;
    if (status) where.status = status;
    if (source) where.source = source;

    const [commands, total] = await Promise.all([
      prisma.gateCommand.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          gate: { select: { id: true, gateCode: true, name: true, location: true } },
          creator: { select: { id: true, name: true, role: true } },
          approver: { select: { id: true, name: true, role: true } },
        },
      }),
      prisma.gateCommand.count({ where }),
    ]);

    return {
      commands,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async getCommandById(id: string) {
    const command = await prisma.gateCommand.findUnique({
      where: { id },
      include: {
        gate: { select: { id: true, gateCode: true, name: true, location: true, actualOpening: true } },
        creator: { select: { id: true, name: true, role: true } },
        approver: { select: { id: true, name: true, role: true } },
        events: { orderBy: { occurredAt: 'asc' } },
        operationLog: true,
      },
    });
    if (!command) {
      throw new NotFoundError('Perintah pintu tidak ditemukan', 'GATE_COMMAND_NOT_FOUND');
    }
    return command;
  }

  async createCommand(input: CreateGateCommandInput, userId: string) {
    const gate = await prisma.gate.findUnique({
      where: { id: input.gateId },
      include: { device: true },
    });
    if (!gate) {
      throw new NotFoundError('Pintu irigasi tidak ditemukan', 'GATE_NOT_FOUND');
    }
    if (!gate.device.isActive) {
      throw new BadRequestError('Perangkat pintu sedang nonaktif', 'DEVICE_INACTIVE');
    }

    const targetOpening = this.resolveTargetOpening(input.commandType, input.targetOpening);

    const command = await prisma.gateCommand.create({
      data: {
        gateId: gate.id,
        commandType: input.commandType,
        targetOpening,
        source: input.source,
        recommendationId: input.recommendationId,
        status: GateCommandStatus.PENDING,
        createdBy: userId,
      },
      include: {
        gate: { select: { id: true, gateCode: true, name: true } },
      },
    });

    await auditLogService.log({
      userId,
      action: 'GATE_COMMAND_CREATED',
      resourceType: 'gate_commands',
      resourceId: command.id,
      newValues: {
        gateId: gate.id,
        commandType: command.commandType,
        targetOpening,
        source: command.source,
      },
    });

    return command;
  }

  async approveCommand(id: string, userId: string) {
    const command = await prisma.gateCommand.findUnique({
      where: { id },
      include: { gate: { include: { device: true } } },
    });
    if (!command) {
      throw new NotFoundError('Perintah pintu tidak ditemukan', 'GATE_COMMAND_NOT_FOUND');
    }
    if (command.status !== GateCommandStatus.PENDING) {
      throw new ConflictError(
        `Perintah berstatus ${command.status} dan tidak dapat disetujui lagi`,
        'INVALID_COMMAND_STATUS'
      );
    }

    const now = new Date();
    const approved = await prisma.gateCommand.update({
      where: { id },
      data: {
        status: GateCommandStatus.APPROVED,
        approvedBy: userId,
        approvedAt: now,
      },
    });

    await auditLogService.log({
      userId,
      action: 'GATE_COMMAND_APPROVED',
      resourceType: 'gate_commands',
      resourceId: approved.id,
      oldValues: { status: GateCommandStatus.PENDING },
      newValues: { status: GateCommandStatus.APPROVED, approvedAt: now },
    });

    return this.dispatchCommandToMqtt(approved.id);
  }

  async dispatchCommandToMqtt(commandId: string) {
    const command = await prisma.gateCommand.findUnique({
      where: { id: commandId },
      include: { gate: { include: { device: true } } },
    });
    if (!command) {
      throw new NotFoundError('Perintah pintu tidak ditemukan', 'GATE_COMMAND_NOT_FOUND');
    }

    const payload = {
      command_id: command.id,
      gate_code: command.gate.gateCode,
      command_type: command.commandType,
      target_opening: Number(command.targetOpening),
      issued_at: new Date().toISOString(),
    };

    const published = await mqttService.publishCommand(command.gate.device.deviceCode, payload);
    const now = new Date();

    if (published) {
      const updated = await prisma.$transaction(async (tx) => {
        const cmd = await tx.gateCommand.update({
          where: { id: command.id },
          data: {
            status: GateCommandStatus.SENT,
            sentAt: command.sentAt ?? now,
            lastRetryAt: command.sentAt ? now : undefined,
          },
        });
        await tx.gateCommandEvent.create({
          data: {
            commandId: command.id,
            eventType: GateCommandEventType.COMMAND_SENT,
            description: `Perintah dikirim ke perangkat ${command.gate.device.deviceCode}`,
            payload: payload as Prisma.InputJsonValue,
            occurredAt: now,
          },
        });
        return cmd;
      });
      return updated;
    }

    // Delivery failed
    const retryLimit = await runtimeConfigService.getNumber('mqtt_retry_limit', 3);
    const nextRetry = command.retryCount + 1;
    const exhausted = nextRetry >= retryLimit;

    const updated = await prisma.$transaction(async (tx) => {
      const cmd = await tx.gateCommand.update({
        where: { id: command.id },
        data: {
          retryCount: nextRetry,
          lastRetryAt: now,
          ...(exhausted
            ? {
                status: GateCommandStatus.FAILED,
                failureType: GateCommandFailureType.DELIVERY_FAILED,
                failureReason: 'Gagal mengirim perintah ke broker MQTT setelah batas retry',
                completedAt: now,
              }
            : {}),
        },
      });
      await tx.gateCommandEvent.create({
        data: {
          commandId: command.id,
          eventType: GateCommandEventType.DELIVERY_FAILED,
          description: `Pengiriman MQTT gagal (percobaan ke-${nextRetry})`,
          occurredAt: now,
        },
      });
      if (exhausted) {
        await tx.gateOperationLog.create({
          data: {
            commandId: command.id,
            gateId: command.gateId,
            previousOpening: command.gate.actualOpening,
            targetOpening: command.targetOpening,
            completedAt: now,
            finalStatus: GateOperationFinalStatus.FAILED,
          },
        });
      }
      return cmd;
    });

    return updated;
  }

  async cancelCommand(id: string, userId: string, userRole: UserRole) {
    const command = await prisma.gateCommand.findUnique({ where: { id } });
    if (!command) {
      throw new NotFoundError('Perintah pintu tidak ditemukan', 'GATE_COMMAND_NOT_FOUND');
    }
    if (command.status !== GateCommandStatus.PENDING) {
      throw new ConflictError(
        'Hanya perintah berstatus PENDING yang dapat dibatalkan',
        'CANNOT_CANCEL_COMMAND'
      );
    }
    if (userRole !== UserRole.ADMIN && command.createdBy !== userId) {
      throw new ForbiddenError(
        'Anda hanya dapat membatalkan perintah PENDING milik Anda sendiri',
        'FORBIDDEN_CANCEL'
      );
    }

    const cancelled = await prisma.gateCommand.update({
      where: { id },
      data: {
        status: GateCommandStatus.CANCELLED,
        completedAt: new Date(),
      },
    });

    await auditLogService.log({
      userId,
      action: 'GATE_COMMAND_CANCELLED',
      resourceType: 'gate_commands',
      resourceId: cancelled.id,
      oldValues: { status: GateCommandStatus.PENDING },
      newValues: { status: GateCommandStatus.CANCELLED },
    });

    return cancelled;
  }

  async handleCommandAck(deviceCode: string, rawPayload: unknown): Promise<void> {
    const parsed = commandAckPayloadSchema.safeParse(rawPayload);
    if (!parsed.success) {
      logger.warn({ deviceCode, issues: parsed.error.issues }, 'Payload command-ack tidak valid');
      return;
    }
    const data = parsed.data;
    const command = await prisma.gateCommand.findUnique({
      where: { id: data.command_id },
      include: { gate: true },
    });
    if (!command) return;

    const occurredAt = data.occurred_at ? new Date(data.occurred_at) : new Date();
    const isTerminal =
      command.status === GateCommandStatus.EXECUTED ||
      command.status === GateCommandStatus.FAILED ||
      command.status === GateCommandStatus.TIMEOUT ||
      command.status === GateCommandStatus.CANCELLED;

    if (isTerminal) return;

    if (data.event_type === 'DELIVERY_ACKNOWLEDGED') {
      await prisma.gateCommandEvent.create({
        data: {
          commandId: command.id,
          eventType: GateCommandEventType.DELIVERY_ACKNOWLEDGED,
          description: data.description ?? 'Perangkat mengonfirmasi penerimaan perintah',
          payload: data as Prisma.InputJsonValue,
          occurredAt,
        },
      });
      return;
    }

    if (data.event_type === 'GATE_MOVING') {
      await prisma.$transaction([
        prisma.gate.update({
          where: { id: command.gateId },
          data: { operationalStatus: GateOperationalStatus.MOVING },
        }),
        prisma.gateCommandEvent.create({
          data: {
            commandId: command.id,
            eventType: GateCommandEventType.GATE_MOVING,
            description: data.description ?? 'Pintu sedang bergerak menuju target',
            payload: data as Prisma.InputJsonValue,
            occurredAt,
          },
        }),
      ]);
      return;
    }

    if (data.event_type === 'EXECUTION_SUCCEEDED') {
      const finalOpening = data.actual_opening ?? Number(command.targetOpening);
      await prisma.$transaction([
        prisma.gateCommand.update({
          where: { id: command.id },
          data: {
            status: GateCommandStatus.EXECUTED,
            completedAt: occurredAt,
          },
        }),
        prisma.gate.update({
          where: { id: command.gateId },
          data: {
            actualOpening: finalOpening,
            operationalStatus: GateOperationalStatus.NORMAL,
          },
        }),
        prisma.gateCommandEvent.create({
          data: {
            commandId: command.id,
            eventType: GateCommandEventType.EXECUTION_SUCCEEDED,
            description: data.description ?? `Pintu berhasil mencapai bukaan ${finalOpening}%`,
            payload: data as Prisma.InputJsonValue,
            occurredAt,
          },
        }),
        prisma.gateOperationLog.upsert({
          where: { commandId: command.id },
          update: {},
          create: {
            commandId: command.id,
            gateId: command.gateId,
            previousOpening: command.gate.actualOpening,
            targetOpening: command.targetOpening,
            actualOpening: finalOpening,
            startedAt: command.sentAt ?? command.approvedAt ?? command.createdAt,
            completedAt: occurredAt,
            finalStatus: GateOperationFinalStatus.EXECUTED,
          },
        }),
      ]);
      return;
    }

    if (data.event_type === 'EXECUTION_FAILED') {
      await prisma.$transaction([
        prisma.gateCommand.update({
          where: { id: command.id },
          data: {
            status: GateCommandStatus.FAILED,
            failureType: GateCommandFailureType.EXECUTION_FAILED,
            failureReason: data.description ?? 'Eksekusi pada perangkat gagal',
            completedAt: occurredAt,
          },
        }),
        prisma.gate.update({
          where: { id: command.gateId },
          data: { operationalStatus: GateOperationalStatus.ERROR },
        }),
        prisma.gateCommandEvent.create({
          data: {
            commandId: command.id,
            eventType: GateCommandEventType.EXECUTION_FAILED,
            description: data.description ?? 'Eksekusi pada perangkat gagal',
            payload: data as Prisma.InputJsonValue,
            occurredAt,
          },
        }),
        prisma.gateOperationLog.upsert({
          where: { commandId: command.id },
          update: {},
          create: {
            commandId: command.id,
            gateId: command.gateId,
            previousOpening: command.gate.actualOpening,
            targetOpening: command.targetOpening,
            actualOpening: data.actual_opening ?? command.gate.actualOpening,
            startedAt: command.sentAt ?? command.approvedAt ?? command.createdAt,
            completedAt: occurredAt,
            finalStatus: GateOperationFinalStatus.FAILED,
          },
        }),
      ]);
    }
  }

  async processTimeoutsAndRetries(): Promise<void> {
    const timeoutSeconds = await runtimeConfigService.getNumber('command_timeout_seconds', 30);
    const cutoff = new Date(Date.now() - timeoutSeconds * 1000);

    const timedOutCommands = await prisma.gateCommand.findMany({
      where: {
        status: GateCommandStatus.SENT,
        sentAt: { lte: cutoff },
      },
      include: { gate: true },
    });

    for (const cmd of timedOutCommands) {
      const now = new Date();
      await prisma.$transaction([
        prisma.gateCommand.update({
          where: { id: cmd.id },
          data: {
            status: GateCommandStatus.TIMEOUT,
            failureReason: `Tidak ada konfirmasi hasil dari perangkat setelah ${timeoutSeconds} detik`,
            completedAt: now,
          },
        }),
        prisma.gateCommandEvent.create({
          data: {
            commandId: cmd.id,
            eventType: GateCommandEventType.COMMAND_TIMEOUT,
            description: `Command timeout setelah ${timeoutSeconds} detik`,
            occurredAt: now,
          },
        }),
        prisma.gateOperationLog.upsert({
          where: { commandId: cmd.id },
          update: {},
          create: {
            commandId: cmd.id,
            gateId: cmd.gateId,
            previousOpening: cmd.gate.actualOpening,
            targetOpening: cmd.targetOpening,
            startedAt: cmd.sentAt ?? cmd.createdAt,
            completedAt: now,
            finalStatus: GateOperationFinalStatus.TIMEOUT,
          },
        }),
      ]);
    }

    // Retry approved commands whose initial MQTT publish failed
    const pendingRetries = await prisma.gateCommand.findMany({
      where: {
        status: GateCommandStatus.APPROVED,
      },
    });
    for (const cmd of pendingRetries) {
      await this.dispatchCommandToMqtt(cmd.id);
    }
  }

  async listOperationLogs(query: ListGateOperationLogsQuery) {
    const { page, limit, gateId } = query;
    const where: Prisma.GateOperationLogWhereInput = {};
    if (gateId) where.gateId = gateId;

    const [logs, total] = await Promise.all([
      prisma.gateOperationLog.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { completedAt: 'desc' },
        include: {
          gate: { select: { id: true, gateCode: true, name: true, location: true } },
          command: {
            select: {
              id: true,
              commandType: true,
              source: true,
              createdBy: true,
              approvedBy: true,
            },
          },
        },
      }),
      prisma.gateOperationLog.count({ where }),
    ]);

    return {
      logs,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }
}

export const gateCommandService = new GateCommandService();

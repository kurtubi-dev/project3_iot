import { Prisma } from '@prisma/client';
import { prisma } from '../../core/database/prisma.client.js';
import { NotFoundError } from '../../core/errors/app-error.js';
import { logger } from '../../core/logger/logger.js';
import { ListAuditLogsQuery } from './audit-log.schema.js';

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'secret',
  'secrethash',
  'token',
  'refreshtoken',
  'refreshtokenhash',
  'accesstoken',
  'apikey',
  'initialsecret',
]);

function sanitizePayload(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizePayload(item) ?? null) as Prisma.InputJsonArray;
  }
  if (typeof value === 'object') {
    const out: Record<string, Prisma.InputJsonValue | null> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizePayload(v) ?? null;
      }
    }
    return out;
  }
  return value as Prisma.InputJsonValue;
}

export interface CreateAuditLogInput {
  userId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  oldValues?: unknown;
  newValues?: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export class AuditLogService {
  async log(input: CreateAuditLogInput): Promise<void> {
    try {
      await prisma.auditLog.create({
        data: {
          userId: input.userId ?? null,
          action: input.action,
          resourceType: input.resourceType,
          resourceId: input.resourceId ?? null,
          oldValues: sanitizePayload(input.oldValues),
          newValues: sanitizePayload(input.newValues),
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent ?? null,
        },
      });
    } catch (err) {
      logger.error({ err, action: input.action }, 'Gagal menulis audit log');
    }
  }

  async listAuditLogs(query: ListAuditLogsQuery) {
    const { page, limit, userId, action, resourceType, from, to } = query;
    const where: Prisma.AuditLogWhereInput = {};

    if (userId) where.userId = userId;
    if (action) where.action = action;
    if (resourceType) where.resourceType = resourceType;
    if (from || to) {
      where.createdAt = {
        ...(from ? { gte: new Date(from) } : {}),
        ...(to ? { lte: new Date(to) } : {}),
      };
    }

    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, name: true, email: true, role: true } },
        },
      }),
      prisma.auditLog.count({ where }),
    ]);

    return {
      logs,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getAuditLogById(id: string) {
    const log = await prisma.auditLog.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
      },
    });
    if (!log) {
      throw new NotFoundError('Audit log tidak ditemukan', 'AUDIT_LOG_NOT_FOUND');
    }
    return log;
  }
}

export const auditLogService = new AuditLogService();

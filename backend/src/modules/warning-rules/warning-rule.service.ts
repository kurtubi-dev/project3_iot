import { Prisma } from '@prisma/client';
import { prisma } from '../../core/database/prisma.client.js';
import { NotFoundError } from '../../core/errors/app-error.js';
import { auditLogService } from '../audit-logs/audit-log.service.js';
import {
  CreateWarningRuleInput,
  ListWarningRulesQuery,
  UpdateWarningRuleInput,
} from './warning-rule.schema.js';

export class WarningRuleService {
  async listRules(query: ListWarningRulesQuery) {
    const { page, limit, sensorType, isActive } = query;
    const where: Prisma.WarningRuleWhereInput = {};
    if (sensorType) where.sensorType = sensorType;
    if (isActive !== undefined) where.isActive = isActive;

    const [rules, total] = await Promise.all([
      prisma.warningRule.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.warningRule.count({ where }),
    ]);

    return {
      rules,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async createRule(input: CreateWarningRuleInput, userId: string) {
    const rule = await prisma.warningRule.create({
      data: {
        ...input,
        createdBy: userId,
      },
    });

    await auditLogService.log({
      userId,
      action: 'WARNING_RULE_CREATED',
      resourceType: 'warning_rules',
      resourceId: rule.id,
      newValues: input,
    });

    return rule;
  }

  async updateRule(id: string, input: UpdateWarningRuleInput, userId: string) {
    const existing = await prisma.warningRule.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('Warning rule tidak ditemukan', 'WARNING_RULE_NOT_FOUND');
    }

    const updated = await prisma.warningRule.update({
      where: { id },
      data: {
        ...input,
        updatedBy: userId,
      },
    });

    await auditLogService.log({
      userId,
      action: 'WARNING_RULE_UPDATED',
      resourceType: 'warning_rules',
      resourceId: id,
      oldValues: existing,
      newValues: updated,
    });

    return updated;
  }

  async toggleStatus(id: string, isActive: boolean, userId: string) {
    const existing = await prisma.warningRule.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('Warning rule tidak ditemukan', 'WARNING_RULE_NOT_FOUND');
    }

    const updated = await prisma.warningRule.update({
      where: { id },
      data: { isActive, updatedBy: userId },
    });

    await auditLogService.log({
      userId,
      action: 'WARNING_RULE_STATUS_UPDATED',
      resourceType: 'warning_rules',
      resourceId: id,
      oldValues: { isActive: existing.isActive },
      newValues: { isActive },
    });

    return updated;
  }
}

export const warningRuleService = new WarningRuleService();

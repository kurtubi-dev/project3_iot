import {
  GateCommandSource,
  GateCommandStatus,
  GateCommandType,
  Prisma,
  RecommendationStatus,
  TelemetryValidityStatus,
} from '@prisma/client';
import { prisma } from '../../core/database/prisma.client.js';
import { ConflictError, NotFoundError } from '../../core/errors/app-error.js';
import { logger } from '../../core/logger/logger.js';
import { aiServiceClient } from '../../integrations/ai/ai.client.js';
import { auditLogService } from '../audit-logs/audit-log.service.js';
import { runtimeConfigService } from '../runtime-configs/runtime-config.service.js';
import { ListRecommendationsQuery } from './recommendation.schema.js';

export class RecommendationService {
  async listRecommendations(query: ListRecommendationsQuery) {
    const { page, limit, gateId, status } = query;
    const where: Prisma.RecommendationWhereInput = {};
    if (gateId) where.gateId = gateId;
    if (status) where.status = status;

    const [recommendations, total] = await Promise.all([
      prisma.recommendation.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          gate: { select: { id: true, gateCode: true, name: true, location: true, actualOpening: true } },
          reviewer: { select: { id: true, name: true, role: true } },
          command: { select: { id: true, status: true, targetOpening: true } },
        },
      }),
      prisma.recommendation.count({ where }),
    ]);

    return {
      recommendations,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async getRecommendationById(id: string) {
    const rec = await prisma.recommendation.findUnique({
      where: { id },
      include: {
        gate: { select: { id: true, gateCode: true, name: true, location: true, actualOpening: true } },
        reviewer: { select: { id: true, name: true, role: true } },
        command: true,
      },
    });
    if (!rec) {
      throw new NotFoundError('Rekomendasi AI tidak ditemukan', 'RECOMMENDATION_NOT_FOUND');
    }
    return rec;
  }

  async approveRecommendation(id: string, userId: string) {
    const rec = await prisma.recommendation.findUnique({
      where: { id },
      include: { gate: true },
    });
    if (!rec) {
      throw new NotFoundError('Rekomendasi AI tidak ditemukan', 'RECOMMENDATION_NOT_FOUND');
    }
    if (rec.status !== RecommendationStatus.PENDING) {
      throw new ConflictError(
        `Rekomendasi berstatus ${rec.status} dan tidak dapat diubah lagi`,
        'INVALID_RECOMMENDATION_STATUS'
      );
    }
    const now = new Date();
    if (rec.expiresAt <= now) {
      await prisma.recommendation.update({
        where: { id },
        data: { status: RecommendationStatus.EXPIRED },
      });
      throw new ConflictError(
        'Rekomendasi sudah kedaluwarsa (EXPIRED)',
        'RECOMMENDATION_EXPIRED'
      );
    }

    const shouldCreateCommand =
      Number(rec.recommendedOpening) !== Number(rec.currentOpening);

    const result = await prisma.$transaction(async (tx) => {
      const updatedRec = await tx.recommendation.update({
        where: { id },
        data: {
          status: RecommendationStatus.APPROVED,
          reviewedBy: userId,
          reviewedAt: now,
        },
      });

      let createdCommand = null;
      if (shouldCreateCommand) {
        createdCommand = await tx.gateCommand.create({
          data: {
            gateId: rec.gateId,
            commandType: GateCommandType.SET_PERCENTAGE,
            targetOpening: rec.recommendedOpening,
            source: GateCommandSource.AI_RECOMMENDATION,
            recommendationId: rec.id,
            status: GateCommandStatus.PENDING,
            createdBy: userId,
          },
        });
      }

      return { recommendation: updatedRec, generatedCommand: createdCommand };
    });

    await auditLogService.log({
      userId,
      action: 'RECOMMENDATION_APPROVED',
      resourceType: 'recommendations',
      resourceId: id,
      oldValues: { status: RecommendationStatus.PENDING },
      newValues: {
        status: RecommendationStatus.APPROVED,
        generatedCommandId: result.generatedCommand?.id ?? null,
      },
    });

    return result;
  }

  async rejectRecommendation(id: string, userId: string, reason?: string) {
    const rec = await prisma.recommendation.findUnique({ where: { id } });
    if (!rec) {
      throw new NotFoundError('Rekomendasi AI tidak ditemukan', 'RECOMMENDATION_NOT_FOUND');
    }
    if (rec.status !== RecommendationStatus.PENDING) {
      throw new ConflictError(
        `Rekomendasi berstatus ${rec.status} dan tidak dapat diubah lagi`,
        'INVALID_RECOMMENDATION_STATUS'
      );
    }

    const now = new Date();
    const updated = await prisma.recommendation.update({
      where: { id },
      data: {
        status: RecommendationStatus.REJECTED,
        reviewedBy: userId,
        reviewedAt: now,
      },
    });

    await auditLogService.log({
      userId,
      action: 'RECOMMENDATION_REJECTED',
      resourceType: 'recommendations',
      resourceId: id,
      oldValues: { status: RecommendationStatus.PENDING },
      newValues: { status: RecommendationStatus.REJECTED, reason: reason ?? null },
    });

    return updated;
  }

  async expirePendingRecommendations(): Promise<number> {
    const result = await prisma.recommendation.updateMany({
      where: {
        status: RecommendationStatus.PENDING,
        expiresAt: { lte: new Date() },
      },
      data: { status: RecommendationStatus.EXPIRED },
    });
    return result.count;
  }

  async runRecommendationCycle(): Promise<void> {
    const gates = await prisma.gate.findMany({
      include: { device: true },
    });
    if (gates.length === 0) return;

    const latestReadings = await prisma.telemetryReading.findMany({
      where: { validityStatus: TelemetryValidityStatus.NORMAL },
      take: 20,
      orderBy: { measuredAt: 'desc' },
    });
    if (latestReadings.length === 0) return;

    const aiResults = await aiServiceClient.generateRecommendations({
      gates: gates.map((g) => ({
        gate_id: g.id,
        gate_code: g.gateCode,
        actual_opening: Number(g.actualOpening),
      })),
      telemetry: latestReadings,
    });

    if (!aiResults || !Array.isArray(aiResults)) {
      logger.debug('AI Service tidak mengembalikan rekomendasi pada siklus ini');
      return;
    }

    const expiryMinutes = await runtimeConfigService.getNumber(
      'recommendation_expiry_minutes',
      30
    );
    const expiresAt = new Date(Date.now() + expiryMinutes * 60 * 1000);

    for (const item of aiResults) {
      const gate = gates.find((g) => g.id === item.gate_id);
      if (!gate) continue;

      await prisma.recommendation.create({
        data: {
          gateId: gate.id,
          currentOpening: gate.actualOpening,
          recommendedOpening: item.recommended_opening,
          reason: item.reason,
          supportingData: item.supporting_data as Prisma.InputJsonValue,
          status: RecommendationStatus.PENDING,
          expiresAt,
        },
      });
    }
  }
}

export const recommendationService = new RecommendationService();

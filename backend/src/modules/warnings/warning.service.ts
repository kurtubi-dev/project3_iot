import {
  Prisma,
  RiskLevel,
  SensorType,
  TelemetryValidityStatus,
  ThresholdOperator,
  WarningStatus,
  WarningType,
} from '@prisma/client';
import { prisma } from '../../core/database/prisma.client.js';
import { ConflictError, NotFoundError } from '../../core/errors/app-error.js';
import { logger } from '../../core/logger/logger.js';
import { aiServiceClient } from '../../integrations/ai/ai.client.js';
import { auditLogService } from '../audit-logs/audit-log.service.js';
import { ListWarningsQuery } from './warning.schema.js';

const RISK_PRIORITY: Record<RiskLevel, number> = {
  NORMAL: 0,
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
};

export class WarningService {
  private matchesRule(
    operator: ThresholdOperator,
    value: number,
    threshold: number
  ): boolean {
    switch (operator) {
      case ThresholdOperator.GT:
        return value > threshold;
      case ThresholdOperator.GTE:
        return value >= threshold;
      case ThresholdOperator.LT:
        return value < threshold;
      case ThresholdOperator.LTE:
        return value <= threshold;
    }
  }

  async evaluateActualReading(params: {
    sensorId: string;
    sensorType: SensorType;
    parameter: string;
    unit: string;
    value: number;
    measuredAt: Date;
  }): Promise<void> {
    const rules = await prisma.warningRule.findMany({
      where: {
        isActive: true,
        sensorType: params.sensorType,
        parameter: params.parameter,
      },
    });

    const triggered = rules.filter((r) =>
      this.matchesRule(r.operator, params.value, r.thresholdValue)
    );

    let highestRisk: RiskLevel = RiskLevel.NORMAL;
    let matchedRuleName = '';
    for (const rule of triggered) {
      if (RISK_PRIORITY[rule.riskLevel] > RISK_PRIORITY[highestRisk]) {
        highestRisk = rule.riskLevel;
        matchedRuleName = rule.name;
      }
    }

    const ongoing = await prisma.warning.findFirst({
      where: {
        warningType: WarningType.ACTUAL,
        sensorId: params.sensorId,
        status: { in: [WarningStatus.ACTIVE, WarningStatus.ACKNOWLEDGED] },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (highestRisk === RiskLevel.NORMAL) {
      if (ongoing) {
        await prisma.warning.update({
          where: { id: ongoing.id },
          data: {
            status: WarningStatus.RESOLVED,
            resolvedAt: params.measuredAt,
            lastUpdatedAt: params.measuredAt,
          },
        });
      }
      return;
    }

    const title = `${matchedRuleName} (${highestRisk})`;
    const description = `Nilai ${params.parameter} terukur ${params.value} ${params.unit} pada ${params.measuredAt.toISOString()}.`;

    if (ongoing) {
      // Preserve ACKNOWLEDGED status if already acknowledged
      await prisma.warning.update({
        where: { id: ongoing.id },
        data: {
          riskLevel: highestRisk,
          title,
          description,
          lastUpdatedAt: params.measuredAt,
        },
      });
    } else {
      await prisma.warning.create({
        data: {
          warningType: WarningType.ACTUAL,
          sensorId: params.sensorId,
          riskLevel: highestRisk,
          title,
          description,
          status: WarningStatus.ACTIVE,
          firstOccurredAt: params.measuredAt,
          lastUpdatedAt: params.measuredAt,
        },
      });
    }
  }

  async listWarnings(query: ListWarningsQuery) {
    const { page, limit, warningType, riskLevel, status, sensorId } = query;
    const where: Prisma.WarningWhereInput = {};
    if (warningType) where.warningType = warningType;
    if (riskLevel) where.riskLevel = riskLevel;
    if (status) where.status = status;
    if (sensorId) where.sensorId = sensorId;

    const [warnings, total] = await Promise.all([
      prisma.warning.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { lastUpdatedAt: 'desc' },
        include: {
          sensor: {
            select: {
              id: true,
              sensorCode: true,
              name: true,
              type: true,
              device: { select: { id: true, deviceCode: true, name: true, location: true } },
            },
          },
          acknowledger: { select: { id: true, name: true, role: true } },
        },
      }),
      prisma.warning.count({ where }),
    ]);

    return {
      warnings,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async getWarningById(id: string) {
    const warning = await prisma.warning.findUnique({
      where: { id },
      include: {
        sensor: {
          select: {
            id: true,
            sensorCode: true,
            name: true,
            type: true,
            device: { select: { id: true, deviceCode: true, name: true, location: true } },
          },
        },
        prediction: true,
        acknowledger: { select: { id: true, name: true, role: true } },
      },
    });
    if (!warning) {
      throw new NotFoundError('Peringatan tidak ditemukan', 'WARNING_NOT_FOUND');
    }
    return warning;
  }

  async acknowledgeWarning(id: string, userId: string) {
    const warning = await prisma.warning.findUnique({ where: { id } });
    if (!warning) {
      throw new NotFoundError('Peringatan tidak ditemukan', 'WARNING_NOT_FOUND');
    }
    if (warning.status === WarningStatus.RESOLVED) {
      throw new ConflictError('Peringatan yang sudah RESOLVED tidak dapat di-acknowledge', 'WARNING_RESOLVED');
    }
    if (warning.status === WarningStatus.ACKNOWLEDGED) {
      return warning;
    }

    const now = new Date();
    const updated = await prisma.warning.update({
      where: { id },
      data: {
        status: WarningStatus.ACKNOWLEDGED,
        acknowledgedBy: userId,
        acknowledgedAt: now,
      },
    });

    await auditLogService.log({
      userId,
      action: 'WARNING_ACKNOWLEDGED',
      resourceType: 'warnings',
      resourceId: id,
      oldValues: { status: warning.status },
      newValues: { status: WarningStatus.ACKNOWLEDGED, acknowledgedAt: now },
    });

    return updated;
  }

  async resolveWarning(id: string, userId: string) {
    const warning = await prisma.warning.findUnique({ where: { id } });
    if (!warning) {
      throw new NotFoundError('Peringatan tidak ditemukan', 'WARNING_NOT_FOUND');
    }
    if (warning.status === WarningStatus.RESOLVED) {
      return warning;
    }

    const now = new Date();
    const updated = await prisma.warning.update({
      where: { id },
      data: {
        status: WarningStatus.RESOLVED,
        resolvedAt: now,
        lastUpdatedAt: now,
      },
    });

    await auditLogService.log({
      userId,
      action: 'WARNING_RESOLVED',
      resourceType: 'warnings',
      resourceId: id,
      oldValues: { status: warning.status },
      newValues: { status: WarningStatus.RESOLVED, resolvedAt: now },
    });

    return updated;
  }

  async runEwsPredictionCycle(): Promise<void> {
    const recentReadings = await prisma.telemetryReading.findMany({
      where: { validityStatus: TelemetryValidityStatus.NORMAL },
      take: 30,
      orderBy: { measuredAt: 'desc' },
    });
    if (recentReadings.length === 0) return;

    const predictions = await aiServiceClient.predictEws({
      telemetry: recentReadings,
    });
    if (!predictions || !Array.isArray(predictions)) {
      logger.debug('AI Service tidak mengembalikan prediksi EWS pada siklus ini');
      return;
    }

    const now = new Date();
    for (const item of predictions) {
      const sensor = await prisma.sensor.findUnique({ where: { id: item.sensor_id } });
      if (!sensor) continue;

      const savedPrediction = await prisma.prediction.create({
        data: {
          sensorId: sensor.id,
          predictionType: item.prediction_type,
          predictedValue: item.predicted_value,
          unit: item.unit,
          predictedAt: now,
          forecastFor: new Date(item.forecast_for),
          riskLevel: item.risk_level,
          modelVersion: item.model_version,
        },
      });

      const ongoing = await prisma.warning.findFirst({
        where: {
          warningType: WarningType.PREDICTION,
          sensorId: sensor.id,
          status: { in: [WarningStatus.ACTIVE, WarningStatus.ACKNOWLEDGED] },
        },
        orderBy: { createdAt: 'desc' },
      });

      if (item.risk_level === RiskLevel.NORMAL) {
        if (ongoing) {
          await prisma.warning.update({
            where: { id: ongoing.id },
            data: {
              status: WarningStatus.RESOLVED,
              resolvedAt: now,
              lastUpdatedAt: now,
            },
          });
        }
        continue;
      }

      const title = `Prediksi AI ${sensor.name} (${item.risk_level})`;
      const description = `Prediksi nilai ${item.predicted_value} ${item.unit} untuk ${item.forecast_for} (Model ${item.model_version}).`;

      if (ongoing) {
        await prisma.warning.update({
          where: { id: ongoing.id },
          data: {
            predictionId: savedPrediction.id,
            riskLevel: item.risk_level,
            title,
            description,
            lastUpdatedAt: now,
          },
        });
      } else {
        await prisma.warning.create({
          data: {
            warningType: WarningType.PREDICTION,
            sensorId: sensor.id,
            predictionId: savedPrediction.id,
            riskLevel: item.risk_level,
            title,
            description,
            status: WarningStatus.ACTIVE,
            firstOccurredAt: now,
            lastUpdatedAt: now,
          },
        });
      }
    }
  }
}

export const warningService = new WarningService();

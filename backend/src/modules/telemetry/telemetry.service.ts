import { Prisma, SensorType, TelemetryValidityStatus } from '@prisma/client';
import { prisma } from '../../core/database/prisma.client.js';
import { NotFoundError } from '../../core/errors/app-error.js';
import { logger } from '../../core/logger/logger.js';
import {
  inboundTelemetryPayloadSchema,
  LatestTelemetryQuery,
  ListTelemetryQuery,
} from './telemetry.schema.js';

type ActualEvaluationHook = (params: {
  sensorId: string;
  sensorType: SensorType;
  parameter: string;
  unit: string;
  value: number;
  measuredAt: Date;
}) => Promise<void>;

export class TelemetryService {
  private actualEvaluationHook: ActualEvaluationHook | null = null;

  registerActualEvaluationHook(hook: ActualEvaluationHook): void {
    this.actualEvaluationHook = hook;
  }

  private evaluateValidity(type: SensorType, value: number): TelemetryValidityStatus {
    if (!Number.isFinite(value)) return TelemetryValidityStatus.ANOMALY;
    if (type === SensorType.RAINFALL && (value < 0 || value > 500)) {
      return TelemetryValidityStatus.ANOMALY;
    }
    if (type === SensorType.WATER_LEVEL && (value < 0 || value > 1000)) {
      return TelemetryValidityStatus.ANOMALY;
    }
    return TelemetryValidityStatus.NORMAL;
  }

  async ingestFromMqtt(rawPayload: unknown, topicDeviceCode?: string): Promise<void> {
    const parsed = inboundTelemetryPayloadSchema.safeParse(rawPayload);
    if (!parsed.success) {
      logger.warn({ issues: parsed.error.issues }, 'Payload telemetry MQTT tidak valid');
      return;
    }

    const data = parsed.data;
    if (topicDeviceCode && data.device_code !== topicDeviceCode) {
      logger.warn(
        { topicDeviceCode, payloadDeviceCode: data.device_code },
        'Device code pada topic dan payload telemetry tidak cocok'
      );
      return;
    }

    // Idempotency check
    const existing = await prisma.telemetryReading.findUnique({
      where: { messageId: data.message_id },
      select: { id: true },
    });
    if (existing) {
      logger.debug({ messageId: data.message_id }, 'Telemetry duplikat diabaikan');
      return;
    }

    const device = await prisma.device.findUnique({
      where: { deviceCode: data.device_code },
    });
    if (!device || !device.isActive) {
      logger.warn({ deviceCode: data.device_code }, 'Device tidak ditemukan atau nonaktif');
      return;
    }

    const sensor = await prisma.sensor.findUnique({
      where: { sensorCode: data.sensor_code },
    });
    if (!sensor || !sensor.isActive || sensor.deviceId !== device.id) {
      logger.warn(
        { sensorCode: data.sensor_code, deviceCode: data.device_code },
        'Sensor tidak ditemukan, nonaktif, atau bukan milik device ini'
      );
      return;
    }

    const measuredAt = new Date(data.timestamp);
    const validityStatus = this.evaluateValidity(sensor.type, data.value);

    const reading = await prisma.telemetryReading.create({
      data: {
        messageId: data.message_id,
        deviceId: device.id,
        sensorId: sensor.id,
        measuredAt,
        value: data.value,
        unit: data.unit,
        validityStatus,
      },
    });

    await prisma.device.update({
      where: { id: device.id },
      data: {
        connectionStatus: 'ONLINE',
        lastSeenAt: new Date(),
      },
    });

    if (validityStatus === TelemetryValidityStatus.NORMAL && this.actualEvaluationHook) {
      await this.actualEvaluationHook({
        sensorId: sensor.id,
        sensorType: sensor.type,
        parameter: sensor.parameter,
        unit: reading.unit,
        value: reading.value,
        measuredAt: reading.measuredAt,
      });
    }
  }

  async listTelemetry(query: ListTelemetryQuery) {
    const { page, limit, deviceId, sensorId, validityStatus, from, to, sortBy, sortOrder } =
      query;

    const where: Prisma.TelemetryReadingWhereInput = {};
    if (deviceId) where.deviceId = deviceId;
    if (sensorId) where.sensorId = sensorId;
    if (validityStatus) where.validityStatus = validityStatus;
    if (from || to) {
      where.measuredAt = {
        ...(from ? { gte: new Date(from) } : {}),
        ...(to ? { lte: new Date(to) } : {}),
      };
    }

    const [readings, total] = await Promise.all([
      prisma.telemetryReading.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: {
          device: { select: { id: true, deviceCode: true, name: true, location: true } },
          sensor: { select: { id: true, sensorCode: true, name: true, type: true, parameter: true } },
        },
      }),
      prisma.telemetryReading.count({ where }),
    ]);

    return {
      readings,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getLatestTelemetry(query: LatestTelemetryQuery) {
    const sensors = await prisma.sensor.findMany({
      where: {
        isActive: true,
        ...(query.deviceId ? { deviceId: query.deviceId } : {}),
        ...(query.sensorType ? { type: query.sensorType } : {}),
      },
      include: {
        device: {
          select: {
            id: true,
            deviceCode: true,
            name: true,
            location: true,
            connectionStatus: true,
            lastSeenAt: true,
          },
        },
        telemetryReadings: {
          take: 1,
          orderBy: { measuredAt: 'desc' },
        },
      },
    });

    return sensors.map((sensor) => ({
      sensorId: sensor.id,
      sensorCode: sensor.sensorCode,
      sensorName: sensor.name,
      type: sensor.type,
      parameter: sensor.parameter,
      unit: sensor.unit,
      device: sensor.device,
      latestReading: sensor.telemetryReadings[0] ?? null,
    }));
  }

  async getTelemetryById(id: string) {
    const reading = await prisma.telemetryReading.findUnique({
      where: { id },
      include: {
        device: { select: { id: true, deviceCode: true, name: true, location: true } },
        sensor: { select: { id: true, sensorCode: true, name: true, type: true, parameter: true } },
      },
    });
    if (!reading) {
      throw new NotFoundError('Data telemetri tidak ditemukan', 'TELEMETRY_NOT_FOUND');
    }
    return reading;
  }
}

export const telemetryService = new TelemetryService();

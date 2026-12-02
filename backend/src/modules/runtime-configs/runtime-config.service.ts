import { Prisma } from '@prisma/client';
import { prisma } from '../../core/database/prisma.client.js';
import { BadRequestError } from '../../core/errors/app-error.js';
import { auditLogService } from '../audit-logs/audit-log.service.js';
import { UpdateRuntimeConfigInput } from './runtime-config.schema.js';

const FORBIDDEN_SECRET_PATTERNS = ['secret', 'password', 'token', 'apikey', 'api_key', 'jwt'];

export const DEFAULT_RUNTIME_CONFIGS: Record<
  string,
  { value: Prisma.InputJsonValue; description: string }
> = {
  recommendation_expiry_minutes: {
    value: 30,
    description: 'Masa berlaku rekomendasi AI sebelum otomatis EXPIRED (menit)',
  },
  command_timeout_seconds: {
    value: 30,
    description: 'Batas waktu tunggu eksekusi perintah pintu sebelum TIMEOUT (detik)',
  },
  mqtt_retry_limit: {
    value: 3,
    description: 'Jumlah maksimal percobaan ulang pengiriman perintah MQTT',
  },
  mqtt_retry_interval_seconds: {
    value: 10,
    description: 'Interval antar percobaan ulang pengiriman perintah MQTT (detik)',
  },
  ews_interval_seconds: {
    value: 60,
    description: 'Interval evaluasi EWS berkala (detik)',
  },
  recommendation_interval_seconds: {
    value: 300,
    description: 'Interval permintaan rekomendasi AI berkala (detik)',
  },
  significant_deviation_threshold: {
    value: 15,
    description: 'Ambang penyimpangan signifikan target petugas vs rekomendasi AI (%)',
  },
};

export class RuntimeConfigService {
  async ensureDefaults(): Promise<void> {
    for (const [key, cfg] of Object.entries(DEFAULT_RUNTIME_CONFIGS)) {
      await prisma.runtimeConfig.upsert({
        where: { key },
        update: {},
        create: {
          key,
          value: cfg.value,
          description: cfg.description,
        },
      });
    }
  }

  async listConfigs() {
    await this.ensureDefaults();
    return prisma.runtimeConfig.findMany({
      orderBy: { key: 'asc' },
      include: {
        updater: { select: { id: true, name: true, email: true } },
      },
    });
  }

  async getNumber(key: string, fallback: number): Promise<number> {
    const row = await prisma.runtimeConfig.findUnique({ where: { key } });
    if (!row) return fallback;
    if (typeof row.value === 'number') {
      return Number.isFinite(row.value) ? row.value : fallback;
    }
    if (row.value && typeof row.value === 'object' && !Array.isArray(row.value)) {
      const firstVal = Object.values(row.value as Record<string, unknown>)[0];
      const num = Number(firstVal);
      return Number.isFinite(num) ? num : fallback;
    }
    const num = Number(row.value);
    return Number.isFinite(num) ? num : fallback;
  }

  async updateConfig(
    key: string,
    input: UpdateRuntimeConfigInput,
    userId: string
  ) {
    const lowerKey = key.toLowerCase();
    if (FORBIDDEN_SECRET_PATTERNS.some((pat) => lowerKey.includes(pat))) {
      throw new BadRequestError(
        'Secret atau kredensial tidak boleh disimpan dalam runtime_configs',
        'FORBIDDEN_RUNTIME_CONFIG_KEY'
      );
    }

    const existing = await prisma.runtimeConfig.findUnique({ where: { key } });
    const updated = await prisma.runtimeConfig.upsert({
      where: { key },
      update: {
        value: input.value as Prisma.InputJsonValue,
        description: input.description ?? existing?.description,
        updatedBy: userId,
      },
      create: {
        key,
        value: input.value as Prisma.InputJsonValue,
        description: input.description,
        updatedBy: userId,
      },
    });

    await auditLogService.log({
      userId,
      action: 'RUNTIME_CONFIG_UPDATED',
      resourceType: 'runtime_configs',
      resourceId: updated.id,
      oldValues: existing ? { key, value: existing.value } : null,
      newValues: { key, value: updated.value },
    });

    return updated;
  }
}

export const runtimeConfigService = new RuntimeConfigService();

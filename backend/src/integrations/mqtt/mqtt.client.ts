import mqtt, { MqttClient } from 'mqtt';
import { DeviceConnectionStatus } from '@prisma/client';
import { env } from '../../config/env.js';
import { logger } from '../../core/logger/logger.js';
import { prisma } from '../../core/database/prisma.client.js';
import { telemetryService } from '../../modules/telemetry/telemetry.service.js';

type CommandAckHandler = (deviceCode: string, payload: unknown) => Promise<void>;

class MqttIntegrationService {
  private client: MqttClient | null = null;
  private commandAckHandler: CommandAckHandler | null = null;

  registerCommandAckHandler(handler: CommandAckHandler): void {
    this.commandAckHandler = handler;
  }

  connect(): void {
    if (env.NODE_ENV === 'test') return;
    if (!env.MQTT_ENABLED) {
      logger.info('MQTT integration dinonaktifkan (MQTT_ENABLED=false)');
      return;
    }
    if (this.client) return;

    this.client = mqtt.connect(env.MQTT_BROKER_URL, {
      clientId: env.MQTT_CLIENT_ID,
      username: env.MQTT_USERNAME || undefined,
      password: env.MQTT_PASSWORD || undefined,
      reconnectPeriod: 5000,
      clean: false,
    });

    this.client.on('connect', () => {
      logger.info({ broker: env.MQTT_BROKER_URL }, 'Terhubung ke MQTT Broker');
      this.client?.subscribe(
        [
          'devices/+/telemetry',
          'devices/+/status',
          'devices/+/command-ack',
          'devices/+/config-ack',
        ],
        { qos: 1 },
        (err) => {
          if (err) {
            logger.error({ err }, 'Gagal subscribe topik MQTT');
          }
        }
      );
    });

    this.client.on('error', (err) => {
      logger.warn({ err: err.message }, 'Koneksi MQTT bermasalah');
    });

    this.client.on('message', async (topic, payloadBuffer) => {
      try {
        const parts = topic.split('/');
        if (parts.length !== 3 || parts[0] !== 'devices') return;
        const deviceCode = parts[1];
        const channel = parts[2];
        if (!deviceCode || !channel) return;

        const rawText = payloadBuffer.toString('utf8');
        let payload: unknown;
        try {
          payload = JSON.parse(rawText);
        } catch {
          logger.warn({ topic }, 'Pesan MQTT bukan JSON valid');
          return;
        }

        if (channel === 'telemetry') {
          await telemetryService.ingestFromMqtt(payload, deviceCode);
        } else if (channel === 'status') {
          await this.handleDeviceStatus(deviceCode, payload);
        } else if (channel === 'command-ack' && this.commandAckHandler) {
          await this.commandAckHandler(deviceCode, payload);
        } else if (channel === 'config-ack') {
          logger.info({ deviceCode, payload }, 'Menerima config-ack dari device');
        }
      } catch (err) {
        logger.error({ err, topic }, 'Error memproses pesan MQTT');
      }
    });
  }

  private async handleDeviceStatus(deviceCode: string, payload: unknown): Promise<void> {
    const obj = (payload && typeof payload === 'object' ? payload : {}) as Record<
      string,
      unknown
    >;
    const rawStatus = String(obj.status ?? '').toUpperCase();
    const status =
      rawStatus === 'ONLINE'
        ? DeviceConnectionStatus.ONLINE
        : DeviceConnectionStatus.OFFLINE;

    await prisma.device.updateMany({
      where: { deviceCode },
      data: {
        connectionStatus: status,
        lastSeenAt: new Date(),
      },
    });
  }

  async publishCommand(deviceCode: string, payload: Record<string, unknown>): Promise<boolean> {
    if (!this.client || !this.client.connected) {
      logger.warn({ deviceCode }, 'MQTT client belum terhubung; publishCommand dilewati');
      return false;
    }

    return new Promise((resolve) => {
      this.client!.publish(
        `devices/${deviceCode}/commands`,
        JSON.stringify(payload),
        { qos: 1, retain: false },
        (err) => {
          if (err) {
            logger.error({ err, deviceCode }, 'Gagal publish command ke MQTT');
            resolve(false);
          } else {
            resolve(true);
          }
        }
      );
    });
  }

  async publishConfig(deviceCode: string, payload: Record<string, unknown>): Promise<boolean> {
    if (!this.client || !this.client.connected) {
      return false;
    }

    return new Promise((resolve) => {
      this.client!.publish(
        `devices/${deviceCode}/config`,
        JSON.stringify(payload),
        { qos: 1, retain: true },
        (err) => {
          if (err) {
            logger.error({ err, deviceCode }, 'Gagal publish config ke MQTT');
            resolve(false);
          } else {
            resolve(true);
          }
        }
      );
    });
  }

  async disconnect(): Promise<void> {
    if (!this.client) return;
    await new Promise<void>((resolve) => {
      this.client!.end(false, {}, () => resolve());
    });
    this.client = null;
  }
}

export const mqttService = new MqttIntegrationService();

import cron, { ScheduledTask } from 'node-cron';
import { env } from '../config/env.js';
import { logger } from '../core/logger/logger.js';
import { mqttService } from '../integrations/mqtt/mqtt.client.js';
import { gateCommandService } from '../modules/gate-commands/gate-command.service.js';
import { recommendationService } from '../modules/recommendations/recommendation.service.js';
import { telemetryService } from '../modules/telemetry/telemetry.service.js';
import { warningService } from '../modules/warnings/warning.service.js';

const tasks: ScheduledTask[] = [];
const runningLocks = new Set<string>();

async function runWithLock(jobName: string, fn: () => Promise<void>): Promise<void> {
  if (runningLocks.has(jobName)) return;
  runningLocks.add(jobName);
  try {
    await fn();
  } catch (err) {
    logger.error({ err, jobName }, 'Scheduler job gagal dijalankan');
  } finally {
    runningLocks.delete(jobName);
  }
}

export function registerDomainHooks(): void {
  telemetryService.registerActualEvaluationHook((params) =>
    warningService.evaluateActualReading(params)
  );
  mqttService.registerCommandAckHandler((deviceCode, payload) =>
    gateCommandService.handleCommandAck(deviceCode, payload)
  );
}

export function startScheduler(): void {
  if (env.NODE_ENV === 'test') return;

  // Check command timeouts/retries & expired recommendations every 15 seconds
  tasks.push(
    cron.schedule('*/15 * * * * *', () => {
      void runWithLock('command-and-expiry', async () => {
        await gateCommandService.processTimeoutsAndRetries();
        await recommendationService.expirePendingRecommendations();
      });
    })
  );

  // Run AI EWS prediction & recommendation cycle every 5 minutes
  tasks.push(
    cron.schedule('*/5 * * * *', () => {
      void runWithLock('ai-ews-and-recommendations', async () => {
        await warningService.runEwsPredictionCycle();
        await recommendationService.runRecommendationCycle();
      });
    })
  );

  logger.info('Scheduler background jobs aktif');
}

export function stopScheduler(): void {
  for (const task of tasks) {
    task.stop();
  }
  tasks.length = 0;
}

import mqtt from 'mqtt';

const BROKER_URL = process.env.MQTT_BROKER_URL || 'mqtt://localhost:1883';
const DEVICE_CODE = process.env.DEVICE_CODE || 'DEV-HULU-01';
const RAIN_SENSOR_CODE = process.env.RAIN_SENSOR_CODE || 'SNS-RAIN-01';
const TMA_SENSOR_CODE = process.env.TMA_SENSOR_CODE || 'SNS-TMA-01';
const INTERVAL_MS = Number(process.env.TELEMETRY_INTERVAL_MS || 15000);

let currentOpening = 35;

const client = mqtt.connect(BROKER_URL, {
  clientId: `sim-${DEVICE_CODE}-${Date.now()}`,
  will: {
    topic: `devices/${DEVICE_CODE}/status`,
    payload: JSON.stringify({ status: 'OFFLINE' }),
    qos: 1,
    retain: false,
  },
});

client.on('connect', () => {
  console.log(`[SIM] Terhubung ke broker ${BROKER_URL} sebagai ${DEVICE_CODE}`);
  client.publish(
    `devices/${DEVICE_CODE}/status`,
    JSON.stringify({ status: 'ONLINE' }),
    { qos: 1 }
  );
  client.subscribe(
    [`devices/${DEVICE_CODE}/commands`, `devices/${DEVICE_CODE}/config`],
    { qos: 1 }
  );
});

client.on('message', (topic, buffer) => {
  const payload = JSON.parse(buffer.toString('utf8'));
  console.log(`[SIM] Pesan masuk (${topic}):`, payload);

  if (topic.endsWith('/config')) {
    client.publish(
      `devices/${DEVICE_CODE}/config-ack`,
      JSON.stringify({
        version: payload.version || 'unknown',
        status: 'APPLIED',
        applied_at: new Date().toISOString(),
      }),
      { qos: 1 }
    );
    return;
  }

  if (topic.endsWith('/commands') && payload.command_id) {
    const cmdId = payload.command_id;
    const target = Number(payload.target_opening ?? currentOpening);

    // 1. ACK penerimaan
    client.publish(
      `devices/${DEVICE_CODE}/command-ack`,
      JSON.stringify({
        command_id: cmdId,
        event_type: 'DELIVERY_ACKNOWLEDGED',
        occurred_at: new Date().toISOString(),
      }),
      { qos: 1 }
    );

    // 2. Pintu bergerak
    setTimeout(() => {
      client.publish(
        `devices/${DEVICE_CODE}/command-ack`,
        JSON.stringify({
          command_id: cmdId,
          event_type: 'GATE_MOVING',
          occurred_at: new Date().toISOString(),
        }),
        { qos: 1 }
      );
    }, 800);

    // 3. Eksekusi selesai
    setTimeout(() => {
      currentOpening = target;
      client.publish(
        `devices/${DEVICE_CODE}/command-ack`,
        JSON.stringify({
          command_id: cmdId,
          event_type: 'EXECUTION_SUCCEEDED',
          actual_opening: currentOpening,
          occurred_at: new Date().toISOString(),
        }),
        { qos: 1 }
      );
      console.log(`[SIM] Pintu ${DEVICE_CODE} selesai bergerak ke ${currentOpening}%`);
    }, 2000);
  }
});

// Kirim telemetri berkala
setInterval(() => {
  if (!client.connected) return;
  const now = new Date().toISOString();
  const rainVal = Number((15 + Math.random() * 40).toFixed(1));
  const tmaVal = Number((115 + Math.random() * 65).toFixed(1));

  client.publish(
    `devices/${DEVICE_CODE}/telemetry`,
    JSON.stringify({
      message_id: `SIM-RAIN-${Date.now()}`,
      device_code: DEVICE_CODE,
      sensor_code: RAIN_SENSOR_CODE,
      timestamp: now,
      value: rainVal,
      unit: 'mm/h',
    }),
    { qos: 1 }
  );

  client.publish(
    `devices/${DEVICE_CODE}/telemetry`,
    JSON.stringify({
      message_id: `SIM-TMA-${Date.now()}`,
      device_code: DEVICE_CODE,
      sensor_code: TMA_SENSOR_CODE,
      timestamp: now,
      value: tmaVal,
      unit: 'cm',
    }),
    { qos: 1 }
  );

  console.log(`[SIM] Telemetry terkirim: Rain=${rainVal} mm/h, TMA=${tmaVal} cm`);
}, INTERVAL_MS);

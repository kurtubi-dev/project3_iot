# Irigate ESP32 MQTT Simulator

Simulator Node.js untuk menguji jalur MQTT (`telemetry`, `status`, `commands`, `command-ack`, `config`, `config-ack`) sebelum perangkat keras ESP32 fisik terpasang.

## Cara Menjalankan

1. Jalankan Mosquitto broker (`localhost:1883`) dan aktifkan `MQTT_ENABLED=true` di `backend/.env`.
2. Daftarkan device (`DEV-HULU-01`), sensor (`SNS-RAIN-01`, `SNS-TMA-01`), dan gate melalui Website `/devices`.
3. Jalankan simulator:
   ```powershell
   cd iot-simulator
   npm install
   npm start
   ```

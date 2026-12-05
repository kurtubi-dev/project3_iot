import os
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel

load_dotenv()

API_KEY = os.getenv("AI_SERVICE_API_KEY", "")
MODEL_VERSION = "irigate-heuristic-v1.0"

app = FastAPI(
    title="Irigate AI Service",
    version="1.0.0",
    description="Service prediksi Early Warning System (EWS) dan rekomendasi bukaan pintu irigasi.",
)


def verify_api_key(x_api_key: Optional[str] = Header(default=None)) -> None:
    if API_KEY and x_api_key != API_KEY:
        raise HTTPException(status_code=401, detail="Invalid AI Service API Key")


class EwsPredictRequest(BaseModel):
    telemetry: List[Dict[str, Any]] = []


class RecommendationGenerateRequest(BaseModel):
    gates: List[Dict[str, Any]] = []
    telemetry: List[Dict[str, Any]] = []


def _classify_water_level(value_cm: float) -> str:
    if value_cm >= 175:
        return "CRITICAL"
    if value_cm >= 150:
        return "HIGH"
    if value_cm >= 120:
        return "MEDIUM"
    if value_cm >= 90:
        return "LOW"
    return "NORMAL"


def _classify_rainfall(value_mm: float) -> str:
    if value_mm >= 100:
        return "CRITICAL"
    if value_mm >= 50:
        return "HIGH"
    if value_mm >= 25:
        return "MEDIUM"
    if value_mm >= 10:
        return "LOW"
    return "NORMAL"


@app.get("/health")
def health() -> Dict[str, Any]:
    return {
        "status": "UP",
        "service": "irigate-ai-service",
        "model_version": MODEL_VERSION,
    }


@app.post("/api/v1/ews/predict", dependencies=[Depends(verify_api_key)])
def predict_ews(payload: EwsPredictRequest) -> Dict[str, Any]:
    """Memprediksi nilai sensor 60 menit ke depan dan menentukan tingkat risiko EWS."""
    latest_by_sensor: Dict[str, Dict[str, Any]] = {}
    for row in payload.telemetry:
        sensor_id = row.get("sensorId") or row.get("sensor_id")
        if sensor_id and sensor_id not in latest_by_sensor:
            latest_by_sensor[str(sensor_id)] = row

    forecast_for = (datetime.now(timezone.utc) + timedelta(minutes=60)).isoformat()
    predictions: List[Dict[str, Any]] = []

    for sensor_id, row in latest_by_sensor.items():
        value = float(row.get("value", 0))
        unit = str(row.get("unit", "cm"))
        is_rainfall = "mm" in unit.lower()

        # Proyeksi sederhana (siap diganti model ML terlatih)
        predicted_value = round(value * 1.05, 2)
        risk_level = (
            _classify_rainfall(predicted_value)
            if is_rainfall
            else _classify_water_level(predicted_value)
        )

        predictions.append(
            {
                "sensor_id": sensor_id,
                "prediction_type": "RAINFALL" if is_rainfall else "WATER_LEVEL",
                "predicted_value": predicted_value,
                "unit": unit,
                "forecast_for": forecast_for,
                "risk_level": risk_level,
                "model_version": MODEL_VERSION,
            }
        )

    return {"success": True, "data": predictions}


@app.post("/api/v1/recommendations/generate", dependencies=[Depends(verify_api_key)])
def generate_recommendations(payload: RecommendationGenerateRequest) -> Dict[str, Any]:
    """Menghasilkan rekomendasi persentase bukaan pintu berdasarkan telemetri terbaru."""
    water_values = [
        float(t.get("value", 0))
        for t in payload.telemetry
        if "mm" not in str(t.get("unit", "")).lower()
    ]
    rain_values = [
        float(t.get("value", 0))
        for t in payload.telemetry
        if "mm" in str(t.get("unit", "")).lower()
    ]

    max_water = max(water_values) if water_values else 0.0
    max_rain = max(rain_values) if rain_values else 0.0

    if max_water >= 175 or max_rain >= 100:
        suggested = 80
        reason = (
            f"TMA maksimum {max_water} cm dan curah hujan {max_rain} mm/h mendekati "
            "ambang kritis; disarankan membuka pintu ke 80% untuk pelepasan debit."
        )
    elif max_water >= 120 or max_rain >= 30:
        suggested = 50
        reason = (
            f"TMA {max_water} cm / curah hujan {max_rain} mm/h berstatus waspada; "
            "disarankan menjaga bukaan pintu pada 50%."
        )
    else:
        suggested = 25
        reason = (
            f"Kondisi hidrologi normal (TMA {max_water} cm, hujan {max_rain} mm/h); "
            "bukaan optimal 25% untuk menjaga cadangan air irigasi."
        )

    recommendations: List[Dict[str, Any]] = []
    for gate in payload.gates:
        gate_id = gate.get("gate_id") or gate.get("id")
        if not gate_id:
            continue
        recommendations.append(
            {
                "gate_id": gate_id,
                "recommended_opening": suggested,
                "reason": reason,
                "supporting_data": {
                    "max_water_level_cm": max_water,
                    "max_rainfall_mm": max_rain,
                    "model_version": MODEL_VERSION,
                },
            }
        )

    return {"success": True, "data": recommendations}

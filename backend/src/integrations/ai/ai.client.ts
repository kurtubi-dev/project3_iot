import axios, { AxiosInstance } from 'axios';
import { PredictionType, RiskLevel } from '@prisma/client';
import { env } from '../../config/env.js';
import { logger } from '../../core/logger/logger.js';

export interface AiPredictionResponse {
  sensor_id: string;
  prediction_type: PredictionType;
  predicted_value: number;
  unit: string;
  forecast_for: string;
  risk_level: RiskLevel;
  model_version: string;
}

export interface AiRecommendationResponse {
  gate_id: string;
  recommended_opening: number;
  reason: string;
  supporting_data: Record<string, unknown>;
}

export class AiServiceClient {
  private readonly http: AxiosInstance;

  constructor() {
    this.http = axios.create({
      baseURL: env.AI_SERVICE_BASE_URL,
      timeout: env.AI_SERVICE_TIMEOUT_MS,
      headers: {
        'Content-Type': 'application/json',
        ...(env.AI_SERVICE_API_KEY ? { 'X-API-Key': env.AI_SERVICE_API_KEY } : {}),
      },
    });
  }

  async predictEws(payload: Record<string, unknown>): Promise<AiPredictionResponse[] | null> {
    return this.postWithRetry<AiPredictionResponse[]>('/api/v1/ews/predict', payload);
  }

  async generateRecommendations(
    payload: Record<string, unknown>
  ): Promise<AiRecommendationResponse[] | null> {
    return this.postWithRetry<AiRecommendationResponse[]>(
      '/api/v1/recommendations/generate',
      payload
    );
  }

  private async postWithRetry<T>(
    url: string,
    payload: Record<string, unknown>,
    maxAttempts = 2
  ): Promise<T | null> {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const res = await this.http.post<{ data?: T } | T>(url, payload);
        const body = res.data as { data?: T } & T;
        return (body?.data ?? body) as T;
      } catch (err) {
        logger.warn(
          { url, attempt, err: err instanceof Error ? err.message : String(err) },
          'Gagal memanggil AI Service'
        );
      }
    }
    return null;
  }
}

export const aiServiceClient = new AiServiceClient();

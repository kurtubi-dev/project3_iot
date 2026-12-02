import { Request, Response, NextFunction } from 'express';
import { ApiResponse } from '../../core/response/api-response.js';
import { telemetryService, TelemetryService } from './telemetry.service.js';
import { LatestTelemetryQuery, ListTelemetryQuery } from './telemetry.schema.js';

export class TelemetryController {
  constructor(private readonly service: TelemetryService = telemetryService) {}

  listTelemetry = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { readings, meta } = await this.service.listTelemetry(
        req.query as unknown as ListTelemetryQuery
      );
      ApiResponse.success(res, readings, 'Daftar data telemetri berhasil diambil', 200, meta);
    } catch (error) {
      next(error);
    }
  };

  getLatestTelemetry = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const latest = await this.service.getLatestTelemetry(
        req.query as unknown as LatestTelemetryQuery
      );
      ApiResponse.success(res, latest, 'Data telemetri terbaru berhasil diambil');
    } catch (error) {
      next(error);
    }
  };

  getTelemetryById = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const reading = await this.service.getTelemetryById(req.params.id as string);
      ApiResponse.success(res, reading, 'Detail data telemetri berhasil diambil');
    } catch (error) {
      next(error);
    }
  };
}

export const telemetryController = new TelemetryController();

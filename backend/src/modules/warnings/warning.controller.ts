import { Request, Response, NextFunction } from 'express';
import { ApiResponse } from '../../core/response/api-response.js';
import { warningService, WarningService } from './warning.service.js';
import { ListWarningsQuery } from './warning.schema.js';

export class WarningController {
  constructor(private readonly service: WarningService = warningService) {}

  listWarnings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { warnings, meta } = await this.service.listWarnings(
        req.query as unknown as ListWarningsQuery
      );
      ApiResponse.success(res, warnings, 'Daftar peringatan berhasil diambil', 200, meta);
    } catch (error) {
      next(error);
    }
  };

  getWarningById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const warning = await this.service.getWarningById(req.params.id as string);
      ApiResponse.success(res, warning, 'Detail peringatan berhasil diambil');
    } catch (error) {
      next(error);
    }
  };

  acknowledgeWarning = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const updated = await this.service.acknowledgeWarning(
        req.params.id as string,
        req.user!.id
      );
      ApiResponse.success(res, updated, 'Peringatan berhasil diakui (acknowledged)');
    } catch (error) {
      next(error);
    }
  };

  resolveWarning = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const updated = await this.service.resolveWarning(
        req.params.id as string,
        req.user!.id
      );
      ApiResponse.success(res, updated, 'Peringatan berhasil diselesaikan (resolved)');
    } catch (error) {
      next(error);
    }
  };
}

export const warningController = new WarningController();

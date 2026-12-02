import { Request, Response, NextFunction } from 'express';
import { ApiResponse } from '../../core/response/api-response.js';
import { runtimeConfigService, RuntimeConfigService } from './runtime-config.service.js';

export class RuntimeConfigController {
  constructor(private readonly service: RuntimeConfigService = runtimeConfigService) {}

  listConfigs = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const configs = await this.service.listConfigs();
      ApiResponse.success(res, configs, 'Daftar runtime configuration berhasil diambil');
    } catch (error) {
      next(error);
    }
  };

  updateConfig = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const updated = await this.service.updateConfig(
        req.params.key as string,
        req.body,
        req.user!.id
      );
      ApiResponse.success(res, updated, 'Runtime configuration berhasil diperbarui');
    } catch (error) {
      next(error);
    }
  };
}

export const runtimeConfigController = new RuntimeConfigController();

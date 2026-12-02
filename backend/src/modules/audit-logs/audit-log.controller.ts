import { Request, Response, NextFunction } from 'express';
import { ApiResponse } from '../../core/response/api-response.js';
import { auditLogService, AuditLogService } from './audit-log.service.js';
import { ListAuditLogsQuery } from './audit-log.schema.js';

export class AuditLogController {
  constructor(private readonly service: AuditLogService = auditLogService) {}

  listAuditLogs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { logs, meta } = await this.service.listAuditLogs(
        req.query as unknown as ListAuditLogsQuery
      );
      ApiResponse.success(res, logs, 'Daftar audit log berhasil diambil', 200, meta);
    } catch (error) {
      next(error);
    }
  };

  getAuditLogById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const log = await this.service.getAuditLogById(req.params.id as string);
      ApiResponse.success(res, log, 'Detail audit log berhasil diambil');
    } catch (error) {
      next(error);
    }
  };
}

export const auditLogController = new AuditLogController();

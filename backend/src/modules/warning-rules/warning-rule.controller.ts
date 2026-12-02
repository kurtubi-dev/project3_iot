import { Request, Response, NextFunction } from 'express';
import { ApiResponse } from '../../core/response/api-response.js';
import { warningRuleService, WarningRuleService } from './warning-rule.service.js';
import { ListWarningRulesQuery } from './warning-rule.schema.js';

export class WarningRuleController {
  constructor(private readonly service: WarningRuleService = warningRuleService) {}

  listRules = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { rules, meta } = await this.service.listRules(
        req.query as unknown as ListWarningRulesQuery
      );
      ApiResponse.success(res, rules, 'Daftar warning rules berhasil diambil', 200, meta);
    } catch (error) {
      next(error);
    }
  };

  createRule = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const rule = await this.service.createRule(req.body, req.user!.id);
      ApiResponse.created(res, rule, 'Warning rule berhasil dibuat');
    } catch (error) {
      next(error);
    }
  };

  updateRule = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const updated = await this.service.updateRule(
        req.params.id as string,
        req.body,
        req.user!.id
      );
      ApiResponse.success(res, updated, 'Warning rule berhasil diperbarui');
    } catch (error) {
      next(error);
    }
  };

  toggleStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const updated = await this.service.toggleStatus(
        req.params.id as string,
        req.body.isActive,
        req.user!.id
      );
      ApiResponse.success(res, updated, 'Status warning rule berhasil diperbarui');
    } catch (error) {
      next(error);
    }
  };
}

export const warningRuleController = new WarningRuleController();

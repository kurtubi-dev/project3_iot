import { Request, Response, NextFunction } from 'express';
import { ApiResponse } from '../../core/response/api-response.js';
import { gateCommandService, GateCommandService } from './gate-command.service.js';
import {
  ListGateCommandsQuery,
  ListGateOperationLogsQuery,
} from './gate-command.schema.js';

export class GateCommandController {
  constructor(private readonly service: GateCommandService = gateCommandService) {}

  listCommands = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { commands, meta } = await this.service.listCommands(
        req.query as unknown as ListGateCommandsQuery
      );
      ApiResponse.success(res, commands, 'Daftar perintah pintu berhasil diambil', 200, meta);
    } catch (error) {
      next(error);
    }
  };

  getCommandById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const command = await this.service.getCommandById(req.params.id as string);
      ApiResponse.success(res, command, 'Detail perintah pintu berhasil diambil');
    } catch (error) {
      next(error);
    }
  };

  createCommand = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const command = await this.service.createCommand(req.body, req.user!.id);
      ApiResponse.created(res, command, 'Perintah pintu berhasil dibuat');
    } catch (error) {
      next(error);
    }
  };

  approveCommand = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const command = await this.service.approveCommand(
        req.params.id as string,
        req.user!.id
      );
      ApiResponse.success(res, command, 'Perintah pintu disetujui dan diproses');
    } catch (error) {
      next(error);
    }
  };

  cancelCommand = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const command = await this.service.cancelCommand(
        req.params.id as string,
        req.user!.id,
        req.user!.role
      );
      ApiResponse.success(res, command, 'Perintah pintu berhasil dibatalkan');
    } catch (error) {
      next(error);
    }
  };

  listOperationLogs = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { logs, meta } = await this.service.listOperationLogs(
        req.query as unknown as ListGateOperationLogsQuery
      );
      ApiResponse.success(res, logs, 'Riwayat operasi pintu berhasil diambil', 200, meta);
    } catch (error) {
      next(error);
    }
  };
}

export const gateCommandController = new GateCommandController();

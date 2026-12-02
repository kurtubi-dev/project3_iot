import { Request, Response, NextFunction } from 'express';
import { ApiResponse } from '../../core/response/api-response.js';
import {
  recommendationService,
  RecommendationService,
} from './recommendation.service.js';
import { ListRecommendationsQuery } from './recommendation.schema.js';

export class RecommendationController {
  constructor(private readonly service: RecommendationService = recommendationService) {}

  listRecommendations = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { recommendations, meta } = await this.service.listRecommendations(
        req.query as unknown as ListRecommendationsQuery
      );
      ApiResponse.success(
        res,
        recommendations,
        'Daftar rekomendasi AI berhasil diambil',
        200,
        meta
      );
    } catch (error) {
      next(error);
    }
  };

  getRecommendationById = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const rec = await this.service.getRecommendationById(req.params.id as string);
      ApiResponse.success(res, rec, 'Detail rekomendasi AI berhasil diambil');
    } catch (error) {
      next(error);
    }
  };

  approveRecommendation = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const result = await this.service.approveRecommendation(
        req.params.id as string,
        req.user!.id
      );
      ApiResponse.success(res, result, 'Rekomendasi AI berhasil disetujui');
    } catch (error) {
      next(error);
    }
  };

  rejectRecommendation = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const updated = await this.service.rejectRecommendation(
        req.params.id as string,
        req.user!.id,
        req.body?.reason
      );
      ApiResponse.success(res, updated, 'Rekomendasi AI berhasil ditolak');
    } catch (error) {
      next(error);
    }
  };
}

export const recommendationController = new RecommendationController();

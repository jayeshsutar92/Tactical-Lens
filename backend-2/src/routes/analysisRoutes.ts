import { Router } from 'express';
import { AnalysisController } from '../controllers/analysisController.js';
import { requireAuth } from '../middleware/auth.js';
import { aiComputeLimiter } from '../middleware/rateLimiters.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  analysisCreateRequestSchema,
  analysisFollowUpRequestSchema,
  analysisIdParamSchema,
  analysisQuerySchema,
} from '../schemas/analysis.js';

export const analysisRouter = Router();

analysisRouter.use(requireAuth);

analysisRouter.post(
  '/',
  aiComputeLimiter,
  validateBody(analysisCreateRequestSchema),
  AnalysisController.createAnalysis
);

analysisRouter.post(
  '/:id/follow-up',
  aiComputeLimiter,
  validateParams(analysisIdParamSchema),
  validateBody(analysisFollowUpRequestSchema),
  AnalysisController.createFollowUp
);

analysisRouter.get(
  '/',
  validateQuery(analysisQuerySchema),
  AnalysisController.listAnalyses
);

analysisRouter.get(
  '/:id',
  validateParams(analysisIdParamSchema),
  AnalysisController.getAnalysisById
);

analysisRouter.get(
  '/:id/status',
  validateParams(analysisIdParamSchema),
  AnalysisController.getAnalysisStatus
);

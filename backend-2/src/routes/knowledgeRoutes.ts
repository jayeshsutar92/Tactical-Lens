import { Router } from 'express';
import { KnowledgeController } from '../controllers/knowledgeController.js';
import { requireSeedSecret } from '../middleware/adminGuard.js';
import { aiComputeLimiter } from '../middleware/rateLimiters.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import { knowledgeDocumentCreateSchema, knowledgeQuerySchema } from '../schemas/knowledge.js';
import { uuidSchema } from '../schemas/common.js';
import { z } from 'zod';

const docIdParamSchema = z.object({
  id: uuidSchema,
});

export const knowledgeRouter = Router();

knowledgeRouter.get('/topics', KnowledgeController.listTopics);
knowledgeRouter.post('/seed', requireSeedSecret, aiComputeLimiter, KnowledgeController.seedKnowledge);
knowledgeRouter.get('/', validateQuery(knowledgeQuerySchema), KnowledgeController.listDocuments);
knowledgeRouter.get('/:id', validateParams(docIdParamSchema), KnowledgeController.getDocumentById);
knowledgeRouter.post(
  '/',
  validateBody(knowledgeDocumentCreateSchema),
  KnowledgeController.createDocument
);

import { Router } from 'express';
import { adminRouter } from './adminRoutes.js';
import { agentRouter } from './agent.js';
import { analysisRouter } from './analysisRoutes.js';
import { authRouter } from './authRoutes.js';
import { healthRouter } from './healthRoutes.js';
import { knowledgeRouter } from './knowledgeRoutes.js';
import { scenarioRouter } from './scenarioRoutes.js';

export const apiV1Router = Router();

// Mount individual domain route modules
apiV1Router.use('/', healthRouter);
apiV1Router.use('/auth', authRouter);
apiV1Router.use('/admin', adminRouter);
apiV1Router.use('/agent', agentRouter);
apiV1Router.use('/scenarios', scenarioRouter);
apiV1Router.use('/analysis', analysisRouter);
apiV1Router.use('/knowledge', knowledgeRouter);

import { Router } from 'express';
import { AdminController } from '../controllers/adminController.js';
import { requireAuth } from '../middleware/auth.js';
import { adminApiLimiter } from '../middleware/rateLimiters.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import { validateBody, validateParams } from '../middleware/validate.js';
import { adminUpdateRoleSchema, adminUserIdParamSchema } from '../schemas/admin.js';

export const adminRouter = Router();

// Every admin endpoint requires rate limiting, valid JWT session, and live admin role verification
adminRouter.use(adminApiLimiter, requireAuth, requireAdmin);

adminRouter.get('/users', AdminController.listUsers);

adminRouter.patch(
  '/users/:id/role',
  validateParams(adminUserIdParamSchema),
  validateBody(adminUpdateRoleSchema),
  AdminController.updateUserRole
);

adminRouter.delete(
  '/users/:id',
  validateParams(adminUserIdParamSchema),
  AdminController.deleteUser
);

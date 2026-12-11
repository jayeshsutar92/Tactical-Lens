import { Router } from 'express';
import { AuthController } from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimiters.js';
import { validateBody } from '../middleware/validate.js';
import {
  forgotPasswordSchema,
  loginSchema,
  profileUpdateSchema,
  registerSchema,
  resetPasswordSchema,
} from '../schemas/auth.js';

export const authRouter = Router();

authRouter.get('/csrf-token', AuthController.getCsrfToken);
authRouter.post('/register', validateBody(registerSchema), AuthController.register);
authRouter.post('/login', authRateLimiter, validateBody(loginSchema), AuthController.login);
authRouter.post('/refresh', AuthController.refresh);
authRouter.post('/logout', AuthController.logout);
authRouter.post(
  '/forgot-password',
  authRateLimiter,
  validateBody(forgotPasswordSchema),
  AuthController.forgotPassword
);
authRouter.post('/reset-password', validateBody(resetPasswordSchema), AuthController.resetPassword);
authRouter.get('/me', requireAuth, AuthController.getMe);
authRouter.patch('/profile', requireAuth, validateBody(profileUpdateSchema), AuthController.updateProfile);

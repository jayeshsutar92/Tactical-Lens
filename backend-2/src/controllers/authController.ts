import type { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/authService.js';
import {
  clearAuthCookies,
  clearCsrfCookie,
  setAuthCookies,
  setCsrfCookie,
  REFRESH_COOKIE_NAME,
} from '../utils/cookies.js';
import type {
  ForgotPasswordInput,
  LoginInput,
  ProfileUpdateInput,
  RegisterInput,
  ResetPasswordInput,
} from '../schemas/auth.js';
import { UnauthorizedError } from '../utils/errors.js';

export class AuthController {
  public static getCsrfToken(_req: Request, res: Response): void {
    const csrfToken = setCsrfCookie(res);
    res.status(200).json({ csrfToken });
  }

  public static async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { user, accessToken, refreshToken } = await AuthService.register(
        req.body as RegisterInput
      );

      setAuthCookies(res, accessToken, refreshToken);
      const csrfToken = setCsrfCookie(res);

      res.status(201).json({
        user,
        message: 'Account registered successfully.',
        access_token: accessToken,
        refresh_token: refreshToken,
        csrf_token: csrfToken,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { user, accessToken, refreshToken } = await AuthService.login(
        req.body as LoginInput
      );

      setAuthCookies(res, accessToken, refreshToken);
      const csrfToken = setCsrfCookie(res);

      res.status(200).json({
        user,
        message: 'Login successful.',
        access_token: accessToken,
        refresh_token: refreshToken,
        csrf_token: csrfToken,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const token =
        (req.cookies && req.cookies[REFRESH_COOKIE_NAME]) ||
        (req.body && (req.body as any).refresh_token) ||
        req.header('x-refresh-token');

      const { user, accessToken, refreshToken } = await AuthService.refreshToken(token);

      setAuthCookies(res, accessToken, refreshToken);
      const csrfToken = setCsrfCookie(res);

      res.status(200).json({
        user,
        message: 'Tokens refreshed successfully.',
        access_token: accessToken,
        refresh_token: refreshToken,
        csrf_token: csrfToken,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const token =
        (req.cookies && req.cookies[REFRESH_COOKIE_NAME]) ||
        (req.body && (req.body as any).refresh_token);

      await AuthService.logout(token);
      clearAuthCookies(res);
      clearCsrfCookie(res);

      res.status(200).json({
        message: 'Successfully logged out.',
      });
    } catch (err) {
      next(err);
    }
  }

  public static async forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email } = req.body as ForgotPasswordInput;
      const result = await AuthService.forgotPassword(email);

      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }

  public static async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { token, new_password } = req.body as ResetPasswordInput;
      const result = await AuthService.resetPassword(token, new_password);

      clearAuthCookies(res);

      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }

  public static async getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError('User session not found.');
      }

      const user = await AuthService.getProfile(req.user.userId);
      res.status(200).json({ user });
    } catch (err) {
      next(err);
    }
  }

  public static async updateProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError('User session not found.');
      }

      const user = await AuthService.updateProfile(
        req.user.userId,
        req.body as ProfileUpdateInput
      );
      res.status(200).json({
        user,
        message: 'Profile updated successfully.',
      });
    } catch (err) {
      next(err);
    }
  }
}

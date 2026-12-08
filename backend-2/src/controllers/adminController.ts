import type { NextFunction, Request, Response } from 'express';
import type { AdminUpdateRoleInput, AdminUserIdParam } from '../schemas/admin.js';
import { AdminService } from '../services/adminService.js';
import { UnauthorizedError } from '../utils/errors.js';

export class AdminController {
  public static async listUsers(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const users = await AdminService.listUsers();
      res.status(200).json({ users });
    } catch (err) {
      next(err);
    }
  }

  public static async updateUserRole(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required.');
      }

      const { id } = req.params as AdminUserIdParam;
      const { role } = req.body as AdminUpdateRoleInput;

      const user = await AdminService.updateUserRole(id, role, req.user.userId);
      res.status(200).json({
        user,
        message: `User role updated to '${user.role}'.`,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async deleteUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required.');
      }

      const { id } = req.params as AdminUserIdParam;
      const result = await AdminService.deleteUser(id, req.user.userId);

      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }
}

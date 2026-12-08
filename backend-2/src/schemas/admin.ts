import { z } from 'zod';
import { uuidSchema } from './common.js';

export const USER_ROLES = ['user', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const adminUserIdParamSchema = z
  .object({
    id: uuidSchema,
  })
  .strict();

export const adminUpdateRoleSchema = z
  .object({
    role: z.enum(USER_ROLES, {
      errorMap: () => ({ message: "Role must be either 'user' or 'admin'." }),
    }),
  })
  .strict();

export interface AdminUserListItem {
  id: string;
  name: string;
  email: string;
  role: string;
  is_active: boolean;
  scenario_count: number;
  created_at: string;
  updated_at: string;
}

export type AdminUserIdParam = z.infer<typeof adminUserIdParamSchema>;
export type AdminUpdateRoleInput = z.infer<typeof adminUpdateRoleSchema>;

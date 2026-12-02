import { z } from 'zod';
import { uuidSchema } from './common.js';

// Enforce strong password complexity: min 10 chars, uppercase, lowercase, digit, special symbol
export const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters long.')
  .max(128, 'Password must not exceed 128 characters.')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter.')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter.')
  .regex(/[0-9]/, 'Password must contain at least one number.')
  .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character.');

export const registerSchema = z
  .object({
    email: z.string().email('Please enter a valid email address.').max(255).toLowerCase().trim(),
    password: passwordSchema,
    name: z.string().min(2, 'Name must be at least 2 characters long.').max(100).trim(),
  })
  .strict();

export const loginSchema = z
  .object({
    email: z.string().email('Please enter a valid email address.').toLowerCase().trim(),
    password: z.string().min(1, 'Password is required.'),
  })
  .strict();

export const forgotPasswordSchema = z
  .object({
    email: z.string().email('Please enter a valid email address.').toLowerCase().trim(),
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    token: z.string().min(1, 'Password reset token is required.').trim(),
    new_password: passwordSchema,
  })
  .strict();

export const profileUpdateSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters long.').max(100).optional(),
    mobile_number: z
      .string()
      .trim()
      .max(30, 'Mobile number must not exceed 30 characters.')
      .regex(
        /^[+0-9()\-\s]*$/,
        'Mobile number may only contain digits, spaces, +, -, and parentheses.'
      )
      .nullable()
      .optional(),
    favorite_club: z.string().trim().max(100, 'Favorite club must not exceed 100 characters.').nullable().optional(),
    preferred_role: z.string().trim().max(50, 'Preferred coaching role must not exceed 50 characters.').nullable().optional(),
    tactical_style: z.string().trim().max(60, 'Tactical style must not exceed 60 characters.').nullable().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one profile field must be provided for update.',
  });

export const userResponseSchema = z.object({
  id: uuidSchema,
  email: z.string().email(),
  name: z.string(),
  role: z.string(),
  mobile_number: z.string().nullable().optional(),
  favorite_club: z.string().nullable().optional(),
  preferred_role: z.string().nullable().optional(),
  tactical_style: z.string().nullable().optional(),
  is_active: z.boolean(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const authResponseSchema = z.object({
  user: userResponseSchema,
  message: z.string(),
  access_token: z.string().optional(),
  refresh_token: z.string().optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export type UserResponse = z.infer<typeof userResponseSchema>;
export type AuthResponse = z.infer<typeof authResponseSchema>;

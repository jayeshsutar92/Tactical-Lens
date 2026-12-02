import { apiClient } from '../client.ts'
import type {
  AuthResponse,
  ForgotPasswordPayload,
  ForgotPasswordResponse,
  LoginPayload,
  MeResponse,
  MessageResponse,
  ProfileUpdatePayload,
  RegisterPayload,
  ResetPasswordPayload,
} from '../../types/auth.ts'

export const authService = {
  register: (payload: RegisterPayload): Promise<AuthResponse> => {
    return apiClient.post<AuthResponse>('/auth/register', payload, { skipAuthRefresh: true })
  },

  login: (payload: LoginPayload): Promise<AuthResponse> => {
    return apiClient.post<AuthResponse>('/auth/login', payload, { skipAuthRefresh: true })
  },

  refresh: (): Promise<AuthResponse> => {
    return apiClient.post<AuthResponse>('/auth/refresh', undefined, { skipAuthRefresh: true })
  },

  logout: (): Promise<MessageResponse> => {
    return apiClient.post<MessageResponse>('/auth/logout', undefined, { skipAuthRefresh: true })
  },

  forgotPassword: (payload: ForgotPasswordPayload): Promise<ForgotPasswordResponse> => {
    return apiClient.post<ForgotPasswordResponse>('/auth/forgot-password', payload, {
      skipAuthRefresh: true,
    })
  },

  resetPassword: (payload: ResetPasswordPayload): Promise<MessageResponse> => {
    return apiClient.post<MessageResponse>('/auth/reset-password', payload, {
      skipAuthRefresh: true,
    })
  },

  getMe: (): Promise<MeResponse> => {
    return apiClient.get<MeResponse>('/auth/me')
  },

  updateProfile: (payload: ProfileUpdatePayload): Promise<AuthResponse> => {
    return apiClient.patch<AuthResponse>('/auth/profile', payload)
  },
}

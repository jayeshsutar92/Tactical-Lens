export interface AuthUser {
  id: string
  email: string
  name?: string
  role: string
  is_active?: boolean
  created_at?: string
  updated_at?: string
}

export interface RegisterPayload {
  name: string
  email: string
  password: string
}

export interface LoginPayload {
  email: string
  password: string
}

export interface ForgotPasswordPayload {
  email: string
}

export interface ResetPasswordPayload {
  token: string
  new_password: string
}

export interface AuthResponse {
  user: AuthUser
  message: string
  access_token?: string
  refresh_token?: string
}

export interface MeResponse {
  user: AuthUser
}

export interface ForgotPasswordResponse {
  message: string
  resetToken?: string
}

export interface MessageResponse {
  message: string
}

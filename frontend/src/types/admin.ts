export type AdminUserRole = 'user' | 'admin'

export interface AdminUserItem {
  id: string
  name: string
  email: string
  role: string
  is_active: boolean
  scenario_count: number
  created_at: string
  updated_at: string
}

export interface AdminUsersListResponse {
  users: AdminUserItem[]
}

export interface AdminUpdateRoleResponse {
  user: Omit<AdminUserItem, 'scenario_count'>
  message: string
}

export interface AdminDeleteUserResponse {
  deleted_user_id: string
  message: string
}

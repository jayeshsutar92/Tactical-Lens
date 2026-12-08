import { apiClient } from '../client.ts'
import type {
  AdminDeleteUserResponse,
  AdminUpdateRoleResponse,
  AdminUserRole,
  AdminUsersListResponse,
} from '../../types/admin.ts'

export const adminService = {
  listUsers: (): Promise<AdminUsersListResponse> => {
    return apiClient.get<AdminUsersListResponse>('/admin/users')
  },

  updateUserRole: (userId: string, role: AdminUserRole): Promise<AdminUpdateRoleResponse> => {
    return apiClient.patch<AdminUpdateRoleResponse>(`/admin/users/${userId}/role`, { role })
  },

  deleteUser: (userId: string): Promise<AdminDeleteUserResponse> => {
    return apiClient.delete<AdminDeleteUserResponse>(`/admin/users/${userId}`)
  },
}

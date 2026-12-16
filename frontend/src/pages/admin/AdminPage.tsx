import { type FC, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCog,
  Users,
} from 'lucide-react'
import { ApiClientError } from '../../api/client.ts'
import { adminService } from '../../api/services/admin.ts'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  LoadingSpinner,
  Modal,
} from '../../components/common/index.ts'
import { useAuth } from '../../hooks/useAuth.ts'
import type { AdminUserItem, AdminUserRole } from '../../types/admin.ts'

function extractApiError(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) {
    return err.message || fallback
  }
  if (err instanceof Error) {
    return err.message || fallback
  }
  return fallback
}

function formatDate(isoString: string): string {
  const parsed = new Date(isoString)
  if (Number.isNaN(parsed.getTime())) return isoString
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export const AdminPage: FC = () => {
  const { user: currentUser } = useAuth()

  const [usersList, setUsersList] = useState<AdminUserItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [updatingRoleId, setUpdatingRoleId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<AdminUserItem | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  useEffect(() => {
    let active = true
    adminService
      .listUsers()
      .then((response) => {
        if (!active) return
        setUsersList(response.users)
        setErrorMsg(null)
      })
      .catch((err: unknown) => {
        if (!active) return
        setErrorMsg(extractApiError(err, 'Unable to load registered users.'))
      })
      .finally(() => {
        if (!active) return
        setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  const loadUsers = async () => {
    setIsLoading(true)
    setErrorMsg(null)
    try {
      const response = await adminService.listUsers()
      setUsersList(response.users)
    } catch (err: unknown) {
      setErrorMsg(extractApiError(err, 'Unable to load registered users.'))
    } finally {
      setIsLoading(false)
    }
  }

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return usersList
    return usersList.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        item.role.toLowerCase().includes(q)
    )
  }, [usersList, searchQuery])

  const stats = useMemo(() => {
    const adminCount = usersList.filter((u) => u.role === 'admin').length
    const activeCount = usersList.filter((u) => u.is_active).length
    const totalScenarios = usersList.reduce((sum, u) => sum + u.scenario_count, 0)
    return {
      total: usersList.length,
      admins: adminCount,
      active: activeCount,
      scenarios: totalScenarios,
    }
  }, [usersList])

  const handleToggleRole = async (target: AdminUserItem) => {
    if (target.id === currentUser?.id) return

    const nextRole: AdminUserRole = target.role === 'admin' ? 'user' : 'admin'
    setUpdatingRoleId(target.id)
    setErrorMsg(null)
    setSuccessMsg(null)

    try {
      const response = await adminService.updateUserRole(target.id, nextRole)
      setUsersList((prev) =>
        prev.map((item) =>
          item.id === target.id
            ? { ...item, role: response.user.role, updated_at: response.user.updated_at }
            : item
        )
      )
      setSuccessMsg(`${target.name || target.email} updated to role '${response.user.role}'.`)
    } catch (err: unknown) {
      setErrorMsg(extractApiError(err, 'Unable to update user role.'))
    } finally {
      setUpdatingRoleId(null)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleteTarget.id === currentUser?.id) return

    setIsDeleting(true)
    setErrorMsg(null)
    setSuccessMsg(null)

    try {
      const response = await adminService.deleteUser(deleteTarget.id)
      setUsersList((prev) => prev.filter((item) => item.id !== deleteTarget.id))
      setSuccessMsg(response.message)
      setDeleteTarget(null)
    } catch (err: unknown) {
      setErrorMsg(extractApiError(err, 'Unable to delete user account.'))
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
            <h2 className="font-display" style={{ margin: 0, fontSize: '1.75rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              Admin User Management
            </h2>
            <Badge variant="pitch">ADMIN ONLY</Badge>
          </div>
          <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
            Inspect registered TacticalLens accounts, adjust role privileges, and remove inactive users.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          icon={<RefreshCw size={15} />}
          onClick={() => void loadUsers()}
          disabled={isLoading}
        >
          Refresh List
        </Button>
      </div>

      {/* KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))',
          gap: '14px',
        }}
      >
        <Card>
          <CardContent style={{ padding: '16px 18px' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Total Users
            </div>
            <div className="pl-kpi-value" style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '4px' }}>
              {stats.total}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent style={{ padding: '16px 18px' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Administrators
            </div>
            <div className="pl-kpi-value" style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--color-pitch-light)', marginTop: '4px' }}>
              {stats.admins}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent style={{ padding: '16px 18px' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Active Accounts
            </div>
            <div className="pl-kpi-value" style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '4px' }}>
              {stats.active}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent style={{ padding: '16px 18px' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Owned Scenarios
            </div>
            <div className="pl-kpi-value" style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '4px' }}>
              {stats.scenarios}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Feedback Alerts */}
      {errorMsg && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '12px 16px',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            color: '#fca5a5',
            fontSize: '0.875rem',
          }}
        >
          <AlertCircle size={17} style={{ flexShrink: 0 }} />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '12px 16px',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'rgba(16, 185, 129, 0.1)',
            border: '1px solid rgba(16, 185, 129, 0.3)',
            color: 'var(--color-pitch-light)',
            fontSize: '0.875rem',
          }}
        >
          <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
          <span>{successMsg}</span>
        </div>
      )}

      {/* User Directory Table Card */}
      <Card>
        <CardHeader>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px',
            }}
          >
            <div>
              <CardTitle>Registered Accounts</CardTitle>
              <CardDescription>
                Role changes apply on subsequent API requests immediately via server-side RBAC verification.
              </CardDescription>
            </div>
            <div style={{ width: '100%', maxWidth: '300px' }}>
              <Input
                type="search"
                placeholder="Search name, email, or role..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                icon={<Search size={15} />}
                aria-label="Filter registered users"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '10px',
                padding: '40px 16px',
                color: 'var(--text-secondary)',
              }}
            >
              <LoadingSpinner size="md" />
              <span>Loading registered accounts...</span>
            </div>
          ) : filteredUsers.length === 0 ? (
            <EmptyState
              icon={<Users size={28} />}
              title="No matching accounts"
              description={
                searchQuery.trim()
                  ? 'Try clearing or adjusting your search query.'
                  : 'No registered user accounts were found.'
              }
            />
          ) : (
            <>
              {/* Desktop/Tablet Table */}
              <div className="pl-admin-table-wrap">
                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    fontSize: '0.875rem',
                    textAlign: 'left',
                  }}
                >
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-muted)' }}>
                      <th style={{ padding: '10px 12px', fontWeight: 600 }}>Analyst</th>
                      <th style={{ padding: '10px 12px', fontWeight: 600 }}>Email</th>
                      <th style={{ padding: '10px 12px', fontWeight: 600 }}>Role</th>
                      <th style={{ padding: '10px 12px', fontWeight: 600 }}>Scenarios</th>
                      <th style={{ padding: '10px 12px', fontWeight: 600 }}>Created</th>
                      <th style={{ padding: '10px 12px', fontWeight: 600, textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((account) => {
                      const isSelf = account.id === currentUser?.id
                      const isAdmin = account.role === 'admin'
                      const isUpdating = updatingRoleId === account.id

                      return (
                        <tr
                          key={account.id}
                          style={{ borderBottom: '1px solid var(--border-subtle)' }}
                        >
                          <td style={{ padding: '12px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                                {account.name}
                              </span>
                              {isSelf && <Badge variant="tactical">You</Badge>}
                            </div>
                          </td>
                          <td style={{ padding: '12px', color: 'var(--text-secondary)' }}>
                            {account.email}
                          </td>
                          <td style={{ padding: '12px' }}>
                            <Badge variant={isAdmin ? 'pitch' : 'default'}>
                              {isAdmin ? 'ADMIN' : 'USER'}
                            </Badge>
                          </td>
                          <td style={{ padding: '12px', color: 'var(--text-secondary)' }}>
                            {account.scenario_count}
                          </td>
                          <td style={{ padding: '12px', color: 'var(--text-muted)' }}>
                            {formatDate(account.created_at)}
                          </td>
                          <td style={{ padding: '12px' }}>
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' }}>
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={isSelf || isUpdating}
                                isLoading={isUpdating}
                                icon={!isUpdating ? (isAdmin ? <UserCog size={14} /> : <ShieldCheck size={14} />) : undefined}
                                title={
                                  isSelf
                                    ? 'You cannot change your own active admin role'
                                    : isAdmin
                                      ? 'Demote to standard user'
                                      : 'Promote to admin'
                                }
                                onClick={() => void handleToggleRole(account)}
                              >
                                {isAdmin ? 'Demote' : 'Make Admin'}
                              </Button>

                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={isSelf}
                                icon={<Trash2 size={14} color={isSelf ? 'var(--text-muted)' : '#f87171'} />}
                                title={
                                  isSelf
                                    ? 'Active admin account cannot be self-deleted'
                                    : `Delete ${account.email}`
                                }
                                onClick={() => setDeleteTarget(account)}
                              >
                                Delete
                              </Button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card View (< 768px) */}
              <div className="pl-admin-mobile-cards">
                {filteredUsers.map((account) => {
                  const isSelf = account.id === currentUser?.id
                  const isAdmin = account.role === 'admin'
                  const isUpdating = updatingRoleId === account.id

                  return (
                    <div
                      key={`mobile-${account.id}`}
                      style={{
                        padding: '14px',
                        borderRadius: 'var(--radius-md)',
                        backgroundColor: 'var(--bg-canvas)',
                        border: '1px solid var(--border-default)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{account.name}</span>
                            {isSelf && <Badge variant="tactical" size="sm">You</Badge>}
                          </div>
                          <div
                            style={{
                              fontSize: '0.8125rem',
                              color: 'var(--text-secondary)',
                              wordBreak: 'break-all',
                              marginTop: '2px',
                            }}
                          >
                            {account.email}
                          </div>
                        </div>
                        <Badge variant={isAdmin ? 'pitch' : 'default'}>
                          {isAdmin ? 'ADMIN' : 'USER'}
                        </Badge>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontSize: '0.75rem',
                          color: 'var(--text-muted)',
                          paddingTop: '6px',
                          borderTop: '1px solid var(--border-subtle)',
                        }}
                      >
                        <span>{account.scenario_count} scenario(s)</span>
                        <span>Joined {formatDate(account.created_at)}</span>
                      </div>

                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          style={{ flex: '1 1 130px', minHeight: '38px' }}
                          disabled={isSelf || isUpdating}
                          isLoading={isUpdating}
                          icon={!isUpdating ? (isAdmin ? <UserCog size={14} /> : <ShieldCheck size={14} />) : undefined}
                          onClick={() => void handleToggleRole(account)}
                        >
                          {isAdmin ? 'Demote' : 'Make Admin'}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          style={{ minHeight: '38px' }}
                          disabled={isSelf}
                          icon={<Trash2 size={14} color={isSelf ? 'var(--text-muted)' : '#f87171'} />}
                          onClick={() => setDeleteTarget(account)}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={deleteTarget !== null}
        onClose={() => {
          if (!isDeleting) setDeleteTarget(null)
        }}
        title="Delete User Account"
        description="This action permanently removes the account and all of its owned tactical data."
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDeleteTarget(null)}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              isLoading={isDeleting}
              icon={!isDeleting ? <Trash2 size={14} /> : undefined}
              onClick={() => void handleConfirmDelete()}
            >
              {isDeleting ? 'Deleting...' : 'Confirm Delete'}
            </Button>
          </div>
        }
      >
        {deleteTarget && (
          <div style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            Are you sure you want to permanently delete{' '}
            <strong style={{ color: 'var(--text-primary)' }}>{deleteTarget.name}</strong> (
            <code>{deleteTarget.email}</code>)? This will delete their active sessions,{' '}
            <strong>{deleteTarget.scenario_count}</strong> owned scenario(s), and any associated
            tactical analyses.
          </div>
        )}
      </Modal>
    </div>
  )
}

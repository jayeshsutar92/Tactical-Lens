import { type FC, type FormEvent, useState } from 'react'
import { CheckCircle2, Mail, Phone, Shield, Sparkles, Trophy, User } from 'lucide-react'
import { authService } from '../../api/services/auth.ts'
import { useAuth } from '../../hooks/useAuth.ts'
import type { AuthUser, ProfileUpdatePayload } from '../../types/auth.ts'
import { Button, CustomSelect, Input, Modal } from '../common/index.ts'

export interface ProfileModalProps {
  isOpen: boolean
  onClose: () => void
}

const COACHING_ROLE_OPTIONS = [
  { value: '', label: 'Select coaching role...' },
  { value: 'Coach', label: 'Coach' },
  { value: 'Tactical Analyst', label: 'Tactical Analyst' },
  { value: 'Scout', label: 'Scout' },
  { value: 'Player', label: 'Player' },
  { value: 'Fan', label: 'Fan / Enthusiast' },
]

const TACTICAL_STYLE_OPTIONS = [
  { value: '', label: 'Select tactical style...' },
  { value: 'High Press', label: 'High Press (Gegenpress)' },
  { value: 'Possession', label: 'Positional Possession' },
  { value: 'Mid-Block', label: 'Compact Mid-Block' },
  { value: 'Low Block', label: 'Disciplined Low Block' },
  { value: 'Counter-Attacking', label: 'Direct Counter-Attacking' },
]

interface ProfileFormProps {
  user: AuthUser
  onClose: () => void
  onSaved: (updatedUser: AuthUser) => void
}

const ProfileForm: FC<ProfileFormProps> = ({ user, onClose, onSaved }) => {
  const [name, setName] = useState(user.name ?? '')
  const [mobileNumber, setMobileNumber] = useState(user.mobile_number ?? '')
  const [favoriteClub, setFavoriteClub] = useState(user.favorite_club ?? '')
  const [preferredRole, setPreferredRole] = useState(user.preferred_role ?? '')
  const [tacticalStyle, setTacticalStyle] = useState(user.tactical_style ?? '')
  const [isSaving, setIsSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setErrorMessage(null)
    setSuccessMessage(null)

    const trimmedName = name.trim()
    if (trimmedName.length < 2) {
      setErrorMessage('Full name must be at least 2 characters long.')
      return
    }

    const trimmedMobile = mobileNumber.trim()
    if (trimmedMobile && !/^[+0-9()\-\s]*$/.test(trimmedMobile)) {
      setErrorMessage('Mobile number may only contain digits, spaces, +, -, and parentheses.')
      return
    }

    const payload: ProfileUpdatePayload = {
      name: trimmedName,
      mobile_number: trimmedMobile ? trimmedMobile : null,
      favorite_club: favoriteClub.trim() ? favoriteClub.trim() : null,
      preferred_role: preferredRole.trim() ? preferredRole.trim() : null,
      tactical_style: tacticalStyle.trim() ? tacticalStyle.trim() : null,
    }

    setIsSaving(true)
    try {
      const response = await authService.updateProfile(payload)
      onSaved(response.user)
      setSuccessMessage('Profile details updated successfully.')
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save profile details.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <Input
        label="Email Address"
        type="email"
        value={user.email}
        readOnly
        disabled
        icon={<Mail size={15} />}
        helperText="Account email is verified and read-only."
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: '12px' }}>
        <Input
          label="Full Name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Pep Guardiola"
          maxLength={100}
          required
          icon={<User size={15} />}
        />

        <Input
          label="Mobile Number"
          type="tel"
          value={mobileNumber}
          onChange={(e) => setMobileNumber(e.target.value)}
          placeholder="e.g. +44 7700 900077"
          maxLength={30}
          icon={<Phone size={15} />}
        />
      </div>

      <Input
        label="Favorite Football Club / Team"
        type="text"
        value={favoriteClub}
        onChange={(e) => setFavoriteClub(e.target.value)}
        placeholder="e.g. FC Barcelona, Liverpool FC, Arsenal"
        maxLength={100}
        icon={<Trophy size={15} />}
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: '12px' }}>
        <CustomSelect
          label="Preferred Coaching Role"
          value={preferredRole}
          onChange={setPreferredRole}
          options={COACHING_ROLE_OPTIONS}
        />

        <CustomSelect
          label="Preferred Tactical Style"
          value={tacticalStyle}
          onChange={setTacticalStyle}
          options={TACTICAL_STYLE_OPTIONS}
        />
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '8px 12px',
          borderRadius: 'var(--radius-md)',
          backgroundColor: 'var(--bg-canvas)',
          border: '1px solid var(--border-default)',
          fontSize: '0.75rem',
          color: 'var(--text-muted)',
        }}
      >
        <Shield size={14} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />
        <span>
          Workspace Role: <strong style={{ color: 'var(--text-primary)', textTransform: 'capitalize' }}>{user.role}</strong>
        </span>
        <Sparkles size={13} style={{ marginLeft: 'auto', color: 'var(--text-muted)' }} />
      </div>

      {errorMessage && (
        <div
          role="alert"
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            color: '#fca5a5',
            fontSize: '0.8125rem',
          }}
        >
          {errorMessage}
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 12px',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'rgba(16, 185, 129, 0.12)',
            border: '1px solid rgba(16, 185, 129, 0.35)',
            color: '#6ee7b7',
            fontSize: '0.8125rem',
          }}
        >
          <CheckCircle2 size={15} />
          <span>{successMessage}</span>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          flexWrap: 'wrap',
          gap: '10px',
          marginTop: '6px',
          paddingTop: '12px',
          borderTop: '1px solid var(--border-default)',
        }}
      >
        <Button type="button" variant="secondary" onClick={onClose} disabled={isSaving}>
          Close
        </Button>
        <Button type="submit" variant="primary" isLoading={isSaving}>
          Save Profile
        </Button>
      </div>
    </form>
  )
}

export const ProfileModal: FC<ProfileModalProps> = ({ isOpen, onClose }) => {
  const { user, updateUser } = useAuth()

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="My Profile & Account Details"
      description="View your verified account details and save your coaching preferences."
    >
      {isOpen && user && (
        <ProfileForm
          key={`${user.id}-${user.updated_at ?? 'init'}`}
          user={user}
          onClose={onClose}
          onSaved={updateUser}
        />
      )}
    </Modal>
  )
}

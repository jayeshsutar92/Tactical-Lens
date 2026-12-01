export interface PasswordRuleItem {
  id: string
  label: string
  met: boolean
}

export function getPasswordRulesStatus(password: string): PasswordRuleItem[] {
  return [
    { id: 'length', label: '10+ characters', met: password.length >= 10 },
    { id: 'upper', label: 'Uppercase (A-Z)', met: /[A-Z]/.test(password) },
    { id: 'lower', label: 'Lowercase (a-z)', met: /[a-z]/.test(password) },
    { id: 'digit', label: 'Number (0-9)', met: /[0-9]/.test(password) },
    { id: 'special', label: 'Special symbol (!@#...)', met: /[^A-Za-z0-9]/.test(password) },
  ]
}

export function validatePasswordComplexity(password: string): string | null {
  if (password.length < 10) {
    return 'Password must be at least 10 characters long.'
  }
  if (password.length > 128) {
    return 'Password must not exceed 128 characters.'
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must contain at least one uppercase letter.'
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must contain at least one lowercase letter.'
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must contain at least one number.'
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'Password must contain at least one special character.'
  }
  return null
}

export function validateEmailAddress(email: string): string | null {
  const trimmed = email.trim()
  if (!trimmed) {
    return 'Email address is required.'
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return 'Please enter a valid email address.'
  }
  return null
}

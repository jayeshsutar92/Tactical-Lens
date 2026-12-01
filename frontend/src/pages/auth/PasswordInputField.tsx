import { type FC, type InputHTMLAttributes, useState } from 'react'
import { Eye, EyeOff, Lock } from 'lucide-react'
import { cn } from '../../utils/helpers.ts'

export interface PasswordInputFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string
  error?: string
  helperText?: string
}

export const PasswordInputField: FC<PasswordInputFieldProps> = ({
  label,
  error,
  helperText,
  id,
  className,
  ...props
}) => {
  const [visible, setVisible] = useState(false)
  const inputId = id || label.toLowerCase().replace(/\s+/g, '-')

  return (
    <div className="pl-field-group">
      <label htmlFor={inputId} className="pl-label">
        {label}
      </label>
      <div className="pl-input-wrapper tl-auth-password-wrap">
        <span
          style={{
            position: 'absolute',
            left: '12px',
            display: 'flex',
            alignItems: 'center',
            color: 'var(--text-muted)',
            pointerEvents: 'none',
          }}
        >
          <Lock size={16} />
        </span>
        <input
          id={inputId}
          type={visible ? 'text' : 'password'}
          className={cn('pl-input', error && 'pl-input-error', className)}
          style={{ paddingLeft: '38px', paddingRight: '40px' }}
          {...props}
        />
        <button
          type="button"
          className="tl-auth-password-toggle"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          tabIndex={-1}
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
      {error && <span className="pl-error-text">{error}</span>}
      {!error && helperText && <span className="pl-helper-text">{helperText}</span>}
    </div>
  )
}

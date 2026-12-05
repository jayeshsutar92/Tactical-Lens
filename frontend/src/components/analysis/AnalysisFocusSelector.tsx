import { type FC } from 'react'
import { Shield, Zap } from 'lucide-react'
import type { AnalysisFocusMode } from '../../types/analysis.ts'

export interface AnalysisFocusSelectorProps {
  value: AnalysisFocusMode
  onChange: (next: AnalysisFocusMode) => void
  disabled?: boolean
  compact?: boolean
}

const OPTIONS: Array<{
  value: AnalysisFocusMode
  label: string
  description: string
  icon: typeof Zap
}> = [
  {
    value: 'pressing_triggers',
    label: 'Pressing Triggers & Traps',
    description: 'Pressing waves, touchline locks & step-out triggers',
    icon: Zap,
  },
  {
    value: 'low_block_space_denial',
    label: 'Low-Block & Space Denial',
    description: 'Double-bank hull, 1st_BLOCKER, LANE_LOCK & Zone 14 lockdown',
    icon: Shield,
  },
]

export const AnalysisFocusSelector: FC<AnalysisFocusSelectorProps> = ({
  value,
  onChange,
  disabled = false,
  compact = false,
}) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? '4px' : '6px' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
        }}
      >
        <span
          style={{
            fontSize: compact ? '0.75rem' : '0.8125rem',
            fontWeight: 600,
            color: 'var(--text-secondary)',
          }}
        >
          Analysis Focus
        </span>
      </div>

      <div
        role="group"
        aria-label="Analysis Focus"
        style={{
          display: 'inline-flex',
          alignItems: 'stretch',
          padding: '3px',
          borderRadius: 'var(--radius-md)',
          backgroundColor: 'var(--bg-canvas)',
          border: '1px solid var(--border-default)',
          gap: '4px',
          width: compact ? 'auto' : '100%',
        }}
      >
        {OPTIONS.map((opt) => {
          const isActive = value === opt.value
          const Icon = opt.icon
          const activeColor =
            opt.value === 'low_block_space_denial'
              ? 'var(--color-pitch-light)'
              : 'var(--color-tactical-light)'
          const activeBg =
            opt.value === 'low_block_space_denial'
              ? 'rgba(16, 185, 129, 0.14)'
              : 'rgba(59, 130, 246, 0.14)'
          const activeBorder =
            opt.value === 'low_block_space_denial'
              ? 'rgba(16, 185, 129, 0.35)'
              : 'rgba(59, 130, 246, 0.35)'

          return (
            <button
              key={opt.value}
              type="button"
              disabled={disabled}
              aria-pressed={isActive}
              title={opt.description}
              onClick={() => onChange(opt.value)}
              style={{
                flex: compact ? '0 0 auto' : 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                padding: compact ? '5px 10px' : '7px 11px',
                borderRadius: 'calc(var(--radius-md) - 2px)',
                border: isActive ? `1px solid ${activeBorder}` : '1px solid transparent',
                backgroundColor: isActive ? activeBg : 'transparent',
                color: isActive ? activeColor : 'var(--text-muted)',
                fontSize: compact ? '0.75rem' : '0.8125rem',
                fontWeight: isActive ? 600 : 500,
                fontFamily: 'var(--font-sans)',
                cursor: disabled ? 'not-allowed' : 'pointer',
                whiteSpace: 'nowrap',
                transition: 'all var(--transition-fast)',
              }}
            >
              <Icon size={14} />
              <span>{opt.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

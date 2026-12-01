import { type FC } from 'react'
import { CheckCircle2, Circle } from 'lucide-react'
import { getPasswordRulesStatus } from './passwordValidation.ts'

interface PasswordRulesChecklistProps {
  password: string
}

export const PasswordRulesChecklist: FC<PasswordRulesChecklistProps> = ({ password }) => {
  const rules = getPasswordRulesStatus(password)

  return (
    <div className="tl-auth-rules" aria-label="Password strength requirements">
      {rules.map((rule) => (
        <div key={rule.id} className={`tl-auth-rule-item ${rule.met ? 'is-met' : ''}`}>
          {rule.met ? <CheckCircle2 size={13} /> : <Circle size={13} />}
          <span>{rule.label}</span>
        </div>
      ))}
    </div>
  )
}

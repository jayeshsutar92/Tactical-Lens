import { useContext } from 'react'
import {
  TacticalAgentContext,
  type TacticalAgentContextValue,
} from '../context/tacticalAgentContextValue.ts'

export function useTacticalAgent(): TacticalAgentContextValue {
  const ctx = useContext(TacticalAgentContext)
  if (!ctx) {
    throw new Error('useTacticalAgent must be used inside a TacticalAgentProvider')
  }
  return ctx
}

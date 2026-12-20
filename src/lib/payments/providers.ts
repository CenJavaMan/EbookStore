import { isDemoMode } from '@/lib/demo'

import { simulator } from './simulator'
import type { PaymentProvider } from './types'

const PROVIDERS: Record<string, PaymentProvider> = { simulator }

/**
 * The simulator is only for development and for the public demo. A real production site must configure a real
 * provider; until one exists, payments are simply unavailable there. This fails closed on purpose.
 */
export function isSimulatorEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' || isDemoMode()
}

/** Provider by name (used by the webhook URL). Null when unknown or not allowed. */
export function getProviderByName(name: string): PaymentProvider | null {
  if (name === 'simulator') return isSimulatorEnabled() ? simulator : null
  return null
}

/** The provider used for new payments, chosen by PAYMENT_PROVIDER (default: simulator). */
export function getActiveProvider(): PaymentProvider | null {
  const name = process.env.PAYMENT_PROVIDER?.trim() || 'simulator'
  return name in PROVIDERS ? getProviderByName(name) : null
}

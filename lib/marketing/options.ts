import type { Option } from '@/lib/candidates/options'

export const FEE_BANDS: Option[] = [
  { value: 'premium', label: 'Premium' },
  { value: 'high', label: 'High' },
  { value: 'mid', label: 'Mid' },
  { value: 'unknown', label: 'Not known' },
]

/** Why a photo was sent back. Picked, never typed, and the worker is sent the label. */
export const REJECT_REASONS = [
  { value: 'unclear', label: 'The photo is too dark or blurry.' },
  { value: 'no_school', label: 'The photo does not show the school.' },
  { value: 'no_flyers', label: 'The photo does not show the flyers.' },
  { value: 'wrong_school', label: 'This is a different school.' },
  { value: 'old_photo', label: 'This photo was used before.' },
] as const satisfies readonly Option[]

export type RejectReason = (typeof REJECT_REASONS)[number]['value']

export function rejectReasonLabel(value: string | null): string | null {
  return REJECT_REASONS.find((r) => r.value === value)?.label ?? value
}

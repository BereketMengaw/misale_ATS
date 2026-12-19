import type { Option } from '@/lib/candidates/options'

export const END_REASONS = [
  { value: 'tutor_left', label: 'The tutor stopped' },
  { value: 'family_stopped', label: 'The family stopped' },
  { value: 'family_unhappy', label: 'The family was not happy' },
  { value: 'finished', label: 'Lessons are finished' },
  { value: 'other', label: 'Something else' },
] as const satisfies readonly Option[]

export const CLOSE_REASONS = [
  { value: 'family_cancelled', label: 'The family cancelled' },
  { value: 'found_elsewhere', label: 'The family found a tutor' },
  { value: 'no_tutor', label: 'No suitable tutor' },
  { value: 'other', label: 'Something else' },
] as const satisfies readonly Option[]

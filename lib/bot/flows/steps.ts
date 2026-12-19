/**
 * The wizard's order, as data. Pure — the bot walks this list, so "what comes
 * next" is one lookup rather than a chain of ifs scattered across handlers.
 */
export const REGISTER_STEPS = [
  'consent',
  'name',
  'phone',
  'gender',
  'area',
  'education',
  'subjects',
  'grades',
  'days',
  'times',
  'experience',
  'rate',
  'cv',
  'documents',
] as const

export type RegisterStep = (typeof REGISTER_STEPS)[number]

/** The steps this person is asked: all of them, less what their job already answers. */
export function stepsWithout(skip: readonly RegisterStep[] = []): RegisterStep[] {
  return REGISTER_STEPS.filter((s) => !skip.includes(s))
}

export function nextStep(step: RegisterStep, skip: readonly RegisterStep[] = []): RegisterStep | null {
  const steps = stepsWithout(skip)
  const i = steps.indexOf(step)
  return i >= 0 && i < steps.length - 1 ? steps[i + 1] : null
}

export function prevStep(step: RegisterStep, skip: readonly RegisterStep[] = []): RegisterStep | null {
  const steps = stepsWithout(skip)
  const i = steps.indexOf(step)
  return i > 0 ? steps[i - 1] : null
}

/**
 * Which callback field belongs to which step.
 *
 * Every answered step used to leave its buttons live, and a tap on an old one
 * wrote its value and then advanced from wherever the wizard had got to —
 * skipping whatever step was actually on screen. A tap now has to belong to
 * the step it arrives at.
 */
export const STEP_FIELD: Record<RegisterStep, string> = {
  consent: 'consent',
  name: 'name',
  phone: 'phone',
  gender: 'gender',
  area: 'area',
  education: 'education',
  subjects: 'subject',
  grades: 'grade',
  days: 'day',
  times: 'time',
  experience: 'experience',
  rate: 'rate',
  cv: 'cv',
  documents: 'document',
}

export function ownsStep(step: RegisterStep, field: string): boolean {
  return STEP_FIELD[step] === field
}

/** The word an answered step is filed under in the transcript. */
export const STEP_LABEL: Record<RegisterStep, string> = {
  consent: 'Consent',
  name: 'Name',
  phone: 'Phone',
  gender: 'Gender',
  area: 'Area',
  education: 'Education',
  subjects: 'Subjects',
  grades: 'Grades',
  days: 'Days',
  times: 'Times',
  experience: 'Experience',
  rate: 'Rate',
  cv: 'CV',
  documents: 'Documents',
}

export function stepNumber(step: RegisterStep, skip: readonly RegisterStep[] = []): number {
  return stepsWithout(skip).indexOf(step) + 1
}

export const TOTAL_STEPS = REGISTER_STEPS.length

/** "Step 4 of 13" — an applicant who can see the end is likelier to reach it. */
export function progress(step: RegisterStep, skip: readonly RegisterStep[] = []): string {
  return `Step ${stepNumber(step, skip)} of ${stepsWithout(skip).length}`
}

/**
 * What a registered tutor may change afterwards.
 *
 * Everything except consent, which is a thing they did rather than a value they
 * hold — un-agreeing to storage is deleting the profile, not editing a field.
 */
export const EDITABLE_STEPS = REGISTER_STEPS.filter((s) => s !== 'consent')

export function isEditable(step: string): step is RegisterStep {
  return (EDITABLE_STEPS as readonly string[]).includes(step)
}

/** The word on the button that changes it. */
export const EDIT_LABEL: Record<(typeof EDITABLE_STEPS)[number], string> = {
  name: 'Name',
  phone: 'Phone number',
  gender: 'Gender',
  area: 'Area',
  education: 'Education',
  subjects: 'Subjects',
  grades: 'Grades',
  days: 'Days',
  times: 'Times',
  experience: 'Experience',
  rate: 'Expected rate',
  cv: 'CV',
  documents: 'Documents',
}

import type {
  AiProvider, Answer, CvFile, CvRead, DocumentRead, JobFields, PostDraft, Question,
} from '../types'
import { formatEtb, split, toCents } from '@/lib/money/commission'
import { ALL_SUBJECTS } from '@/lib/candidates/options'

/**
 * The no-model provider, and the fallback for every other one.
 * Pure: fields in, text out. No I/O, no network, no cost.
 */

const RATE_LABEL: Record<JobFields['ratePeriod'], string> = {
  per_hour: 'per hour',
  per_session: 'per session',
  per_month: 'per month',
}

const GENDER_LABEL: Record<JobFields['genderPref'], string | null> = {
  any: null,
  female: 'Female tutors only',
  male: 'Male tutors only',
}

/** The agency quotes a month as four weeks. The bill counts the real lessons. */
const WEEKS_QUOTED = 4

/** What the bot asks for, so nobody starts without it. */
const PAPERS = [
  'Degree or diploma certificate',
  'Grade 10 and Grade 12 exam results',
  'University transcript (if available)',
  'Teaching training certificate (if available)',
]

function humanDate(iso?: string | null): string | null {
  if (!iso) return null
  const d = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function line(label: string, value: string | null): string | null {
  return value ? `${label} ${value}` : null
}

/**
 * The channel post is read by tutors, so it advertises what a TUTOR receives —
 * the rate the operator entered is what the PARENT pays, and the commission
 * comes out of it. Advertising the parent's number and revealing the smaller
 * one at the commission step would read as bait.
 */
function payCents(fields: JobFields): number {
  const percent = fields.commissionPercent
  if (percent == null || percent <= 0) return toCents(fields.rateAmount)
  return split(fields.rateAmount, percent).netCents
}

/** Null when it cannot be worked out, or when the pay is monthly already. */
function monthlyTotal(fields: JobFields): string | null {
  const perLesson =
    fields.ratePeriod === 'per_session' ? 1
    : fields.ratePeriod === 'per_hour' ? fields.hoursPerSession ?? 0
    : 0
  if (perLesson <= 0) return null
  const cents = Math.round(payCents(fields) * perLesson * fields.daysPerWeek * WEEKS_QUOTED)
  return `about ${formatEtb(cents)} ETB (${WEEKS_QUOTED} weeks)`
}

function scheduleLine(fields: JobFields): string {
  const days = `${fields.daysPerWeek} day${fields.daysPerWeek === 1 ? '' : 's'} per week`
  const hours = fields.hoursPerSession
  return hours ? `${days}, ${hours} hour${hours === 1 ? '' : 's'} per day` : days
}

export function writePostTemplate(fields: JobFields): PostDraft {
  const notes = fields.notes?.trim() || null

  // Most posts are for a grade, not a subject. "Now hiring: All subjects"
  // buries the one thing a reader is scanning for, so the grade leads.
  const everySubject = fields.subject.trim().toLowerCase() === ALL_SUBJECTS.toLowerCase()
  const headline = everySubject ? `${fields.grade}, all subjects` : `${fields.subject}, ${fields.grade}`

  const body = [
    `📣 JOB ALERT – MISALE TUTORS${fields.jobNumber ? ` | JOB ${fields.jobNumber}` : ''}`,
    '',
    `🟢 Now hiring: ${headline}`,
    '',
    line('📍 Location:', [fields.area, fields.landmark?.trim()].filter(Boolean).join(', ')),
    line('🏫 School:', fields.school?.trim() || null),
    line('🎓 Grade:', fields.grade),
    line('📚 Subjects:', fields.subject),
    line('✅ Requirement:', fields.requirement?.trim() || null),
    line('👤 Preference:', GENDER_LABEL[fields.genderPref]),
    line('🗓 Schedule:', scheduleLine(fields)),
    line('💰 Payment:', `${formatEtb(payCents(fields))} ETB ${RATE_LABEL[fields.ratePeriod]}`),
    line('📅 Monthly total:', monthlyTotal(fields)),
    line('🚀 Starts:', humanDate(fields.startsOn)),
    '',
    notes,
    notes ? '' : null,
    '📨 How to apply',
    'Tap the button below to apply. Have photos of these ready:',
    ...PAPERS.map((p) => `• ${p}`),
  ]
    .filter((l): l is string => l !== null)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  return { body, generatedBy: 'template' }
}

/**
 * The no-model answer: the best-matching fact, sent word for word.
 *
 * This is both the answer when no model is configured and the fallback for
 * every model that fails, is rate-limited, or replies with something the
 * guards in provider.ts reject. It is never wrong, only sometimes blunt.
 */
export function answerQuestionTemplate(question: Question): Answer {
  const best = question.fallback
  if (!best) return { text: '', covered: false, generatedBy: 'template' }
  return { text: best.answer, covered: true, generatedBy: 'template' }
}

/**
 * The no-model reading: nothing was read.
 *
 * Step 5 works without a model because it has to — the wizard already collected
 * every field by button, so an unread CV costs nobody a profile. It stays what
 * it was on the day it was uploaded: a file beside the profile that a human
 * opens. `read: false` is not a failure the operator has to act on.
 */
export function parseCvTemplate(): CvRead {
  return { read: false, raw: {}, generatedBy: 'template' }
}

/**
 * The no-model check: the document was not read.
 *
 * Verification is the one part of this that has no useful fallback — there is
 * no deterministic way to tell what a scanned certificate says. So without a
 * model the documents stay what they have always been: files the operator opens
 * himself, listed beside the profile. Nothing is claimed about them either way.
 */
export function verifyDocumentTemplate(): DocumentRead {
  return { read: false, raw: {}, generatedBy: 'template' }
}

export const templateProvider: AiProvider = {
  name: 'template',
  async writePost(fields: JobFields): Promise<PostDraft> {
    return writePostTemplate(fields)
  },
  async answerQuestion(question: Question): Promise<Answer> {
    return answerQuestionTemplate(question)
  },
  async parseCv(_file: CvFile): Promise<CvRead> {
    return parseCvTemplate()
  },
  async verifyDocument(_file: CvFile): Promise<DocumentRead> {
    return verifyDocumentTemplate()
  },
}

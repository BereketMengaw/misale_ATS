import { ALL_SUBJECTS, DEFAULT_SUBJECTS } from '@/lib/candidates/options'
import type { Draft } from '@/lib/candidates/store'
import { gradeBands } from '@/lib/scoring/grades'
import type { RegisterStep } from './steps'

/**
 * What choosing a job already answers. PURE.
 *
 * The post says the subject, the grade, the schedule and the pay, and applying
 * is saying yes to them, so none of them is asked again. Where the tutor lives
 * still is: they may apply for a job across town, and distance is ranked.
 *
 * Only the subject and grade go on the profile. Which days they are free and
 * what they usually charge were never said, so those stay empty rather than
 * being made up; the ranker leaves an empty one out instead of scoring it zero.
 */
export function answeredByJob(job: { subject: string; grade: string } | null): {
  skip: RegisterStep[]
  draft: Pick<Draft, 'subjects' | 'grades'>
} {
  if (!job) return { skip: [], draft: {} }

  const skip: RegisterStep[] = ['days', 'times', 'rate']
  const draft: Pick<Draft, 'subjects' | 'grades'> = {}

  const subject = job.subject.trim()
  if (subject) {
    const listed = [ALL_SUBJECTS, ...DEFAULT_SUBJECTS].find((s) => s.toLowerCase() === subject.toLowerCase())
    draft.subjects = [listed ?? subject]
    skip.push('subjects')
  }

  // "KG" or "any" names no band we know. Then it is a real question again.
  const grades = gradeBands(job.grade)
  if (grades.length > 0) {
    draft.grades = grades
    skip.push('grades')
  }

  return { skip, draft }
}

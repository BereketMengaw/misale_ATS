import { z } from 'zod'
import { WEBSITE } from '@/lib/marketing/flyer-link'
import { leadPhone } from './to-job'

/** What the website's request form may send, checked. PURE: anybody on the internet can call it. */

export const MAX_BODY_BYTES = 4096

/** The website, and a developer's own machine. Nothing else may post from a browser. */
export function isAllowedOrigin(origin: string | null): origin is string {
  return origin === WEBSITE || (origin !== null && /^http:\/\/localhost(:\d{1,5})?$/.test(origin))
}

/** Control characters out, spaces tidied. Line breaks survive only where asked for. */
const tidy = (lines: boolean) =>
  z
    .string()
    .transform((v) => {
      const safe = v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
      return (lines ? safe : safe.replace(/\s+/g, ' ')).trim()
    })

const clean = (max: number) => tidy(false).pipe(z.string().max(max))

/** Extra words are cut rather than refused: they are not worth losing a family over. */
const extra = (max: number, lines: boolean) =>
  tidy(lines).transform((v) => v.slice(0, max)).nullish().catch(null).transform((v) => v || null)

/** Worth having, not worth losing a family over: a bad value is dropped. */
const optionalNumber = (max: number) =>
  z.coerce.number().int().min(1).max(max).nullish().catch(null).transform((v) => v ?? null)

const schema = z.object({
  parentName: clean(120).pipe(z.string().min(2)),
  phone: z.string().max(40).transform(leadPhone).pipe(z.string()),
  grade: clean(40).pipe(z.string().min(1)),
  area: clean(80).pipe(z.string().min(2)),
  school: extra(120, false),
  daysPerWeek: optionalNumber(7),
  notes: extra(1000, true),
  schoolId: optionalNumber(Number.MAX_SAFE_INTEGER),
  campaignId: optionalNumber(Number.MAX_SAFE_INTEGER),
})

export type WebsiteLead =
  | { kind: 'lead'; row: Record<string, string | number | null> }
  /** The hidden field was filled in, so a program filled the form. */
  | { kind: 'robot' }
  | { kind: 'invalid' }

export function readWebsiteLead(raw: string): WebsiteLead {
  let input: unknown
  try {
    input = JSON.parse(raw)
  } catch {
    return { kind: 'invalid' }
  }
  if (typeof input !== 'object' || input === null) return { kind: 'invalid' }

  const trap = (input as { website?: unknown }).website
  if (trap !== undefined && trap !== null && trap !== '') return { kind: 'robot' }

  const parsed = schema.safeParse(input)
  if (!parsed.success) return { kind: 'invalid' }
  const v = parsed.data
  return {
    kind: 'lead',
    row: {
      parent_name: v.parentName, phone: v.phone, grade: v.grade, area: v.area, school: v.school,
      days_per_week: v.daysPerWeek, notes: v.notes, school_id: v.schoolId, campaign_id: v.campaignId,
    },
  }
}

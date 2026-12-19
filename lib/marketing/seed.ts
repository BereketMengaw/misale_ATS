import { z } from 'zod'

/** The researched school list, checked and matched to what is already stored. PURE. */

const blank = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v)

/** Lists in the file become one readable line: ["KG", "1-8"] → "KG, 1-8". */
const line = z.preprocess(
  (v) => blank(Array.isArray(v) ? v.join(', ') : typeof v === 'number' ? String(v) : v),
  z.string().trim().nullish().transform((v) => v ?? null),
)

const coordinate = (limit: number) =>
  z.number().min(-limit).max(limit).nullish().transform((v) => v ?? null)

/** `notes` and `active` are the operator's, so they are not read even if the file has them. */
export const seedSchool = z.object({
  name: z.string().trim().min(1),
  sub_city: line,
  area: line,
  levels: line,
  curriculum: line,
  fee_band: z.enum(['premium', 'high', 'mid', 'unknown']).nullish().transform((v) => v ?? 'unknown'),
  fee_note: line,
  phone: line,
  website: line,
  lat: coordinate(90),
  lng: coordinate(180),
  priority: z.number().int().min(1).max(5),
  priority_reason: line,
  source_url: line,
  confidence: line,
})

export type SeedSchool = z.output<typeof seedSchool>

/** The same key as the unique index: lower(name), coalesce(sub_city, ''). */
export function schoolKey(s: { name: string; sub_city: string | null }): string {
  return `${s.name.toLowerCase()}|${s.sub_city ?? ''}`
}

/** Throws on a bad or repeated row, naming it, so nothing is written from a broken file. */
export function parseSeed(input: unknown): SeedSchool[] {
  if (!Array.isArray(input)) throw new Error('The file must be a list of schools.')
  const seen = new Set<string>()
  return input.map((raw, i) => {
    const parsed = seedSchool.safeParse(raw)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      throw new Error(`School ${i + 1} (${raw?.name ?? 'no name'}): ${issue.path.join('.')} ${issue.message}`)
    }
    const key = schoolKey(parsed.data)
    if (seen.has(key)) throw new Error(`School ${i + 1} (${parsed.data.name}) is in the file twice.`)
    seen.add(key)
    return parsed.data
  })
}

/**
 * The columns to write over a stored school. A blank in the file says the
 * research did not find it, not that it is gone, so it never erases a phone
 * number the operator has since typed in.
 */
export function seedUpdate(s: SeedSchool): Partial<SeedSchool> {
  return Object.fromEntries(
    Object.entries(s).filter(([k, v]) => v !== null && !(k === 'fee_band' && v === 'unknown')),
  ) as Partial<SeedSchool>
}

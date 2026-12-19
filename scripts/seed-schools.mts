/**
 * Puts supabase/seed/addis-schools.json into `schools`.
 *
 *   npm run seed:schools              show what would happen, change nothing
 *   npm run seed:schools -- --write   actually write
 *
 * Safe to run again: schools are matched on name and sub-city, and the
 * operator's own `notes` and `active` are never touched.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { supabaseAdmin } from '../lib/supabase/admin'
import { allRows } from '../lib/supabase/rows'
import { parseSeed, schoolKey, seedUpdate } from '../lib/marketing/seed'

const args = process.argv.slice(2)
const write = args.includes('--write')
const file = args.find((a) => !a.startsWith('--')) ?? join(process.cwd(), 'supabase/seed/addis-schools.json')

const schools = parseSeed(JSON.parse(readFileSync(file, 'utf8')))
const db = supabaseAdmin()

const stored = await allRows<{ id: number; name: string; sub_city: string | null }>((from, to) =>
  db.from('schools').select('id, name, sub_city').order('id').range(from, to))
const idByKey = new Map(stored.map((s) => [schoolKey(s), s.id]))

const fresh = schools.filter((s) => !idByKey.has(schoolKey(s)))
const known = schools.filter((s) => idByKey.has(schoolKey(s)))
console.log(`${schools.length} in the file: ${fresh.length} new, ${known.length} already stored.`)

if (!write) {
  console.log('Nothing written. Add -- --write to do it.')
  process.exit(0)
}

if (fresh.length > 0) {
  const { error } = await db.from('schools').insert(fresh)
  if (error) throw new Error(error.message)
}
for (const s of known) {
  const { error } = await db.from('schools').update(seedUpdate(s)).eq('id', idByKey.get(schoolKey(s))!)
  if (error) throw new Error(`${s.name}: ${error.message}`)
}
console.log(`Done: ${fresh.length} added, ${known.length} updated.`)

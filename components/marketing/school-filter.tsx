'use client'

import { useMemo, useState } from 'react'
import { inputClass } from '@/components/ui/styles'
import { FEE_BANDS } from '@/lib/marketing/options'
import type { FeeBand } from '@/lib/marketing/types'

/** One school, cut down to what a list shows. A few hundred of these go to the phone. */
export type SchoolLine = {
  id: number; name: string; subCity: string | null; area: string | null
  feeBand: FeeBand; priority: number; reason: string | null; active: boolean; pinned: boolean
}

export const feeLabel = (band: FeeBand) => FEE_BANDS.find((b) => b.value === band)?.label ?? band

/**
 * Narrows the list as he types, without asking the server: the whole list is
 * already here, and a round trip for every letter is what makes a phone feel slow.
 */
export function useSchoolFilter(schools: SchoolLine[]) {
  const [q, setQ] = useState('')
  const [subCity, setSubCity] = useState('')
  const [fee, setFee] = useState('')
  const [priority, setPriority] = useState('')

  const subCities = useMemo(
    () => [...new Set(schools.flatMap((s) => (s.subCity ? [s.subCity] : [])))].sort(), [schools])

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return schools.filter((s) =>
      (!needle || [s.name, s.area, s.subCity].some((v) => v?.toLowerCase().includes(needle))) &&
      (!subCity || s.subCity === subCity) && (!fee || s.feeBand === fee) &&
      (!priority || s.priority >= Number(priority)))
  }, [schools, q, subCity, fee, priority])

  const filtered = Boolean(q || subCity || fee || priority)
  const clear = () => { setQ(''); setSubCity(''); setFee(''); setPriority('') }

  const controls = (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
      <input
        type="search" aria-label="Search schools" placeholder="Search by name or area" value={q}
        onChange={(e) => setQ(e.target.value)} className={`col-span-2 ${inputClass}`}
        // It may sit inside a form. Enter means "search", which has already happened.
        onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }}
      />
      <select aria-label="Sub-city" value={subCity} onChange={(e) => setSubCity(e.target.value)} className={inputClass}>
        <option value="">Every sub-city</option>
        {subCities.map((s) => <option key={s}>{s}</option>)}
      </select>
      <select aria-label="Fees" value={fee} onChange={(e) => setFee(e.target.value)} className={inputClass}>
        <option value="">Any fees</option>
        {FEE_BANDS.map((b) => <option key={b.value} value={b.value}>{b.label} fees</option>)}
      </select>
      <select aria-label="Priority" value={priority} onChange={(e) => setPriority(e.target.value)} className={`col-span-2 lg:col-span-1 ${inputClass}`}>
        <option value="">Any priority</option>
        <option value="5">5 only, the best</option>
        <option value="4">4 and 5</option>
        <option value="3">3 and up</option>
      </select>
    </div>
  )

  return { shown, controls, filtered, clear }
}

export function SchoolFacts({ school: s }: { school: SchoolLine }) {
  return (
    <>
      <span className="block text-sm text-neutral-600">
        {[[s.area, s.subCity].filter(Boolean).join(', '), s.feeBand !== 'unknown' && `${feeLabel(s.feeBand)} fees`].filter(Boolean).join(' · ') || 'No address yet'}
      </span>
      {s.reason && <span className="block text-sm text-neutral-600">{s.reason}</span>}
    </>
  )
}

/** Five is best. Said in words, because a bare number could be read either way. */
export function Priority({ value }: { value: number }) {
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${value >= 4 ? 'bg-green-100 text-green-800' : 'bg-neutral-100 text-neutral-600'}`}>
      {value === 5 ? 'Best · 5' : `${value} of 5`}
    </span>
  )
}

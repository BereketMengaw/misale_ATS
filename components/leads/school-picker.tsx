'use client'

import { useState } from 'react'
import { inputClass } from '@/components/ui/styles'

export type SchoolChoice = { id: number; name: string; place: string }

/**
 * Finds one school out of hundreds in three letters. A plain select with three
 * hundred lines in it is no use with a parent on the phone.
 */
export function SchoolPicker({ schools, initialId, label }: {
  schools: SchoolChoice[]; initialId?: number | null; label: string
}) {
  const [id, setId] = useState<number | null>(initialId ?? null)
  const [q, setQ] = useState('')

  const chosen = schools.find((s) => s.id === id)
  const needle = q.trim().toLowerCase()
  const found = needle
    ? schools.filter((s) => `${s.name} ${s.place}`.toLowerCase().includes(needle)).slice(0, 6)
    : []

  return (
    <div>
      {/* Kept even when the school is no longer in the list, so editing a lead never drops it. */}
      <input type="hidden" name="schoolId" value={id ?? ''} />
      {id !== null ? (
        <>
          <span className="text-sm font-semibold">{label}</span>
          <div className="mt-1 flex min-h-11 items-center justify-between gap-3 rounded-md border border-ink bg-neutral-50 pl-3 pr-1">
            <span className="min-w-0 py-1.5 text-sm font-semibold">
              {chosen?.name ?? 'School no longer in the list'}
              {chosen?.place && <span className="block text-xs font-normal text-neutral-600">{chosen.place}</span>}
            </span>
            <button type="button" onClick={() => setId(null)} className="min-h-11 px-2 text-sm underline underline-offset-4">
              Change
            </button>
          </div>
        </>
      ) : (
        <>
          <label className="block">
            <span className="text-sm font-semibold">{label}</span>
            <input
              type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off"
              placeholder="Type part of the name"
              // Enter picks the first match instead of sending a half-filled form.
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return
                e.preventDefault()
                if (found[0]) { setId(found[0].id); setQ('') }
              }}
              className={`mt-1 ${inputClass}`}
            />
          </label>
          {needle && (
            <ul className="mt-1 divide-y divide-neutral-200 rounded-md border border-neutral-300 bg-white">
              {found.map((s) => (
                <li key={s.id}>
                  <button
                    type="button" onClick={() => { setId(s.id); setQ('') }}
                    className="block min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-neutral-100"
                  >
                    <span className="font-semibold">{s.name}</span>
                    {s.place && <span className="ml-2 text-xs text-neutral-600">{s.place}</span>}
                  </button>
                </li>
              ))}
              {found.length === 0 && (
                <li className="px-3 py-2.5 text-sm text-neutral-600">
                  No school matches. Leave it empty and write the name in the notes.
                </li>
              )}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

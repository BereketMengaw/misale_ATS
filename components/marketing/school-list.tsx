'use client'

import { useState } from 'react'
import { LinkRow } from '@/components/ui/card'
import { buttonClass } from '@/components/ui/styles'
import { Priority, SchoolFacts, useSchoolFilter, type SchoolLine } from './school-filter'

const STEP = 50

export function SchoolList({ schools }: { schools: SchoolLine[] }) {
  const [limit, setLimit] = useState(STEP)
  const { shown, controls, filtered, clear } = useSchoolFilter(schools)

  return (
    <div className="space-y-4">
      {controls}
      <p className="text-sm text-neutral-600">{shown.length} school{shown.length === 1 ? '' : 's'}, best first</p>
      {shown.length === 0 && filtered && (
        <div className="rounded-xl border border-dashed border-field bg-white p-6 text-center text-sm text-neutral-600">
          <p>No school matches these filters.</p>
          <button type="button" onClick={clear} className={`${buttonClass('secondary', 'sm')} mt-3`}>Clear the filters</button>
        </div>
      )}
      {shown.length > 0 && (
        <div className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white">
          {shown.slice(0, limit).map((s) => (
            <LinkRow key={s.id} href={`/dashboard/marketing/schools/${s.id}`}>
              <span className="min-w-0 grow basis-52">
                <span className="block font-semibold">{s.name}</span>
                <SchoolFacts school={s} />
              </span>
              {!s.active && <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-semibold text-neutral-600">Not used</span>}
              <Priority value={s.priority} />
            </LinkRow>
          ))}
        </div>
      )}
      {shown.length > limit && (
        <button type="button" onClick={() => setLimit(limit + STEP)} className={`${buttonClass('secondary')} w-full`}>
          Show {Math.min(STEP, shown.length - limit)} more
        </button>
      )}
    </div>
  )
}

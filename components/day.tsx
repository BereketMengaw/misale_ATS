/** "2026-12-19" → "Sat 19 Dec". Days are plain dates here, so never shifted by a time zone. */
export function dayLabel(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
  })
}

/** The same, for somebody who thinks in "tomorrow". */
export function nearDayLabel(day: string, today: string): string {
  const n = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000)
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  if (n === -1) return 'yesterday'
  return dayLabel(day)
}

/** A moment, as a day in Addis Ababa. */
export function momentLabel(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Addis_Ababa',
  })
}

import type { School } from '@/lib/marketing/types'
import type { SchoolLine } from './school-filter'

export const toLine = (s: School): SchoolLine => ({
  id: s.id, name: s.name, subCity: s.subCity, area: s.area, feeBand: s.feeBand,
  priority: s.priority, reason: s.priorityReason, active: s.active, pinned: s.lat !== null && s.lng !== null,
})

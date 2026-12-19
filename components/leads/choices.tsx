import { listSchools, loadMarketing } from '@/lib/marketing/service'
import type { CampaignChoice } from './lead-form'
import type { SchoolChoice } from './school-picker'

/** The schools and campaigns a lead form offers, cut down to what it shows. */
export async function leadChoices(): Promise<{ schools: SchoolChoice[]; campaigns: CampaignChoice[] }> {
  const [schools, { campaigns }] = await Promise.all([listSchools(), loadMarketing()])
  return {
    schools: schools.map((s) => ({ id: s.id, name: s.name, place: [s.area, s.subCity].filter(Boolean).join(', ') })),
    campaigns: campaigns.map((c) => ({ id: c.id, name: c.name, active: c.status === 'active' })),
  }
}

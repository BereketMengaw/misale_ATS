import { Tabs } from '@/components/ui'

export type MarketingTab = 'overview' | 'review' | 'workers' | 'schools'

/** The four rooms of Marketing. The count is photos waiting for him. */
export function MarketingTabs({ active, waiting }: { active: MarketingTab; waiting?: number }) {
  const at = '/dashboard/marketing'
  return (
    <Tabs
      label="Marketing"
      items={[
        { href: at, label: 'Campaigns', active: active === 'overview' },
        { href: `${at}/review`, label: 'Photos', active: active === 'review', count: waiting, urgent: true },
        { href: `${at}/workers`, label: 'Workers', active: active === 'workers' },
        { href: `${at}/schools`, label: 'Schools', active: active === 'schools' },
      ]}
    />
  )
}

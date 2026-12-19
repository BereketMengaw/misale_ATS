/** The few drawings the dashboard uses. Always beside a word, never instead of one. */
const PATHS = {
  today: 'M4 6h10M4 12h16M4 18h10M18 5l1.5 1.5L22 4',
  phone: 'M6 3h3l2 5-2.5 1.5a11 11 0 006 6L16 13l5 2v3a3 3 0 01-3 3A15 15 0 013 6a3 3 0 013-3z',
  job: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  flyer: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5',
  more: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M4 12.5l5.5 5.5L20 6',
  arrow: 'M9 6l6 6-6 6',
  tutors: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21v-1a7 7 0 0114 0v1M16 3.5a4 4 0 010 7M19 21v-1a7 7 0 00-3-5.7',
  parents: 'M3 11l9-7 9 7v9H3zM12 17.5s-3-1.8-3-3.6a1.5 1.5 0 013-.6 1.5 1.5 0 013 .6c0 1.8-3 3.6-3 3.6z',
  placed: 'M12 21a9 9 0 100-18 9 9 0 000 18zM8 12.5l2.7 2.7L16 9.5',
  money: 'M3 6h18v12H3zM3 10h18M7 15h3',
  plan: 'M4 5h16v15H4zM4 10h16M8 3v4M16 3v4',
  inbox: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM9 19.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  signout: 'M14 4H5v16h9M10 12h11M17 8l4 4-4 4',
  bell: 'M6 17V11a6 6 0 0112 0v6l1.5 2h-15zM10 21.5h4',
  trend: 'M4 20v-5M9.5 20v-8M15 20v-6M20 20v-9M4 10l6-5 4 3 6-5M16.5 3H20v3.5',
  camera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 16.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 20, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  )
}

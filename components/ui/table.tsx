/**
 * The one table shape. On a laptop it is a table. On a phone each row becomes a
 * small card with the column's name beside every value, because seven columns on
 * a 375px screen is a thing to scroll, not a thing to read.
 */
export function Table({ children }: { children: React.ReactNode }) {
  return (
    <div className="lg:overflow-x-auto">
      <table className="block w-full text-sm lg:table">{children}</table>
    </div>
  )
}

export function Th({
  children,
  align = 'left',
}: {
  children: React.ReactNode
  align?: 'left' | 'right'
}) {
  return (
    <th
      scope="col"
      className={`whitespace-nowrap py-2 pr-3 text-xs font-semibold text-neutral-500 ${
        align === 'right' ? 'text-right' : 'text-left'
      }`}
    >
      {children}
    </th>
  )
}

export function Td({
  children,
  align = 'left',
  className = '',
  label,
  lead = false,
}: {
  children: React.ReactNode
  align?: 'left' | 'right'
  className?: string
  /** The column's name, shown beside the value on a phone. */
  label?: string
  /** The cell that names the row. Bigger on a phone, and without a label. */
  lead?: boolean
}) {
  return (
    <td
      className={`flex items-baseline justify-between gap-4 py-1 lg:table-cell lg:py-2.5 lg:pr-3 ${
        align === 'right' ? 'tabular-nums lg:text-right' : ''
      } ${lead ? 'pb-1 text-base font-semibold lg:text-sm' : ''} ${className}`}
    >
      {label && <span className="shrink-0 text-xs font-normal text-neutral-500 lg:hidden">{label}</span>}
      <span className={`min-w-0 break-words ${label ? 'text-right lg:[text-align:inherit]' : 'grow'}`}>{children}</span>
    </td>
  )
}

export function Thead({ children }: { children: React.ReactNode }) {
  return (
    <thead className="hidden lg:table-header-group">
      <tr className="border-b border-neutral-200">{children}</tr>
    </thead>
  )
}

export function Tr({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <tr id={id} className="block scroll-mt-4 border-b border-neutral-200 target:bg-amber-50 py-3 first:pt-0 last:border-0 lg:table-row lg:py-0">{children}</tr>
  )
}

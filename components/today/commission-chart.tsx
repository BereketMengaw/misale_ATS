'use client'

import { useId, useState } from 'react'
import { axisTop, type MonthPoint } from '@/lib/dashboard/charts'

const H = 250
const LEFT = 52
const RIGHT = 14
const TOP = 14
const BOTTOM = 30

const name = (period: string, style: 'short' | 'long') =>
  new Date(`${period}-01T00:00:00Z`).toLocaleDateString('en-GB', {
    month: style, ...(style === 'long' ? { year: 'numeric' } : {}), timeZone: 'UTC',
  })
const etb = (cents: number) => `${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })} ETB`
const tick = (birr: number) => (birr >= 10_000 ? `${birr / 1000}K` : birr.toLocaleString('en-US'))

/** Commission paid, month by month. Point at a month, tap it, or use the arrow keys to read it. */
export function CommissionChart({ points }: { points: MonthPoint[] }) {
  // Drawn twice, because one drawing shrunk to a phone has labels nobody can read.
  return (
    <>
      <div className="hidden sm:block"><Chart points={points} width={640} every={1} /></div>
      <div className="sm:hidden"><Chart points={points} width={330} every={3} /></div>
    </>
  )
}

/** `every` is how many months share one label. The month being read always has its own. */
function Chart({ points, width: W, every }: { points: MonthPoint[]; width: number; every: number }) {
  const fill = useId()
  const last = points.length - 1
  const [at, setAt] = useState(last)

  const top = axisTop(Math.max(...points.map((p) => p.cents / 100)))
  const step = (W - LEFT - RIGHT) / last
  const x = (i: number) => LEFT + i * step
  const y = (birr: number) => TOP + (H - TOP - BOTTOM) * (1 - birr / top)
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(p.cents / 100).toFixed(1)}`).join(' ')
  const shown = points[at]
  const tipLeft = Math.min(W - RIGHT - 128, Math.max(LEFT, x(at) - 64))
  const tipTop = Math.max(0, y(shown.cents / 100) - 58)

  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`} className="h-auto w-full touch-pan-y select-none" role="slider" tabIndex={0}
        aria-label="Commission paid, by month" aria-valuemin={0} aria-valuemax={last} aria-valuenow={at}
        aria-valuetext={`${name(shown.period, 'long')}, ${etb(shown.cents)}`}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          const i = Math.round((((e.clientX - box.left) / box.width) * W - LEFT) / step)
          setAt(Math.max(0, Math.min(last, i)))
        }}
        onPointerLeave={() => setAt(last)}
        onKeyDown={(e) => {
          const move = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]
          if (!move) return
          e.preventDefault()
          setAt((i) => Math.max(0, Math.min(last, i + move)))
        }}
      >
        <defs>
          <linearGradient id={fill} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" className="[stop-color:theme(colors.green.600)]" stopOpacity="0.35" />
            <stop offset="1" className="[stop-color:theme(colors.green.600)]" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((n) => (
          <g key={n}>
            <line x1={LEFT} x2={W - RIGHT} y1={y((top / 4) * n)} y2={y((top / 4) * n)} className="stroke-neutral-200" />
            <text x={LEFT - 10} y={y((top / 4) * n) + 4} textAnchor="end" className="fill-neutral-600 text-[12px] tabular-nums">
              {tick((top / 4) * n)}
            </text>
          </g>
        ))}
        {points.map((p, i) => (i === at || ((last - i) % every === 0 && Math.abs(i - at) >= Math.min(2, every))) && (
          <text
            key={p.period} x={x(i)} y={H - 8} textAnchor="middle"
            className={`text-[12px] ${i === at ? 'fill-green-700 font-bold' : 'fill-neutral-600'}`}
          >
            {name(p.period, 'short')}
          </text>
        ))}
        <path d={`${line} L${x(last)} ${y(0)} L${LEFT} ${y(0)} Z`} fill={`url(#${fill})`} />
        <path d={line} fill="none" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" className="stroke-green-600" />
        <line x1={x(at)} x2={x(at)} y1={TOP} y2={y(0)} className="stroke-neutral-300" />
        <circle cx={x(at)} cy={y(shown.cents / 100)} r="5" strokeWidth="2" className="fill-green-600 stroke-white" />
        <g transform={`translate(${tipLeft} ${tipTop})`}>
          <rect width="128" height="44" rx="6" className="fill-green-100" />
          <text x="10" y="18" className="fill-neutral-700 text-[12px]">{name(shown.period, 'long')}</text>
          <text x="10" y="35" className="fill-ink text-[13px] font-bold">{etb(shown.cents)}</text>
        </g>
      </svg>
      <table className="sr-only">
        <caption>Commission paid, by month</caption>
        <tbody>
          {points.map((p) => (
            <tr key={p.period}><th scope="row">{name(p.period, 'long')}</th><td>{etb(p.cents)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

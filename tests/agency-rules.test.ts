import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { jobState, type JobTally } from '@/lib/dashboard/job-state'
import { cancelledPost, filledPost } from '@/lib/hiring/messages'
import { phoneKey } from '@/lib/leads/to-job'
import { senderHash } from '@/lib/leads/sender'
import { isAllowedOrigin, readWebsiteLead } from '@/lib/leads/website'
import { flyerLink } from '@/lib/marketing/flyer-link'
import { billingDecision, type PlacementDates } from '@/lib/money/invoice'
import { monthBounds, sumCents } from '@/lib/money/month'

describe('which months a placement is billed for', () => {
  const p: PlacementDates = { status: 'active', startsOn: '2026-10-01', hiredOn: '2026-09-28', endsOn: null }
  const ended = { ...p, status: 'ended', endsOn: '2026-12-10' }

  it('bills a running placement with nothing to check', () => {
    expect(billingDecision(p, '2026-12')).toEqual({ bill: true, check: null, part: null })
  })

  it('bills the month of the last day, marked, and no month after it', () => {
    expect(billingDecision(ended, '2026-11')).toEqual({ bill: true, check: null, part: null })
    expect(billingDecision(ended, '2026-12')).toEqual({
      bill: true, check: 'lessons ended on 2026-12-10', part: { from: '2026-12-01', to: '2026-12-10' },
    })
    expect(billingDecision(ended, '2027-01')).toEqual({ bill: false, reason: 'lessons ended on 2026-12-10' })
  })

  it('does not mark a month that ran to its last day', () => {
    expect(billingDecision({ ...ended, endsOn: '2026-12-31' }, '2026-12')).toEqual({ bill: true, check: null, part: null })
    expect(billingDecision({ ...ended, endsOn: '2028-02-29' }, '2028-02')).toEqual({ bill: true, check: null, part: null })
    expect(billingDecision({ ...ended, endsOn: '2028-02-28' }, '2028-02')).toMatchObject({ bill: true, check: expect.any(String) })
  })

  it('never bills a month before lessons began', () => {
    expect(billingDecision(p, '2026-09').bill).toBe(false)
    expect(billingDecision({ ...p, startsOn: null }, '2026-08').bill).toBe(false)
    // The hire stands in for a missing start date, so it marks a part month too.
    expect(billingDecision({ ...p, startsOn: null }, '2026-09')).toEqual({
      bill: true, check: 'the tutor was hired on 2026-09-28 and no start date is set',
      part: { from: '2026-09-28', to: '2026-09-30' },
    })
    expect(billingDecision({ ...p, startsOn: null, hiredOn: '2026-09-01' }, '2026-09')).toEqual({ bill: true, check: null, part: null })
    expect(billingDecision({ ...p, startsOn: null }, '2026-10')).toEqual({ bill: true, check: null, part: null })
    // Entered late: the written start date wins over the day of the hire.
    expect(billingDecision({ ...p, startsOn: '2026-08-20' }, '2026-08')).toEqual({
      bill: true, check: 'lessons started on 2026-08-20', part: { from: '2026-08-20', to: '2026-08-31' },
    })
  })

  it('still bills one past its agreed end that nobody ended, and says so', () => {
    expect(billingDecision({ ...p, endsOn: '2026-11-30' }, '2026-12')).toMatchObject({ bill: true, check: expect.stringContaining('never ended') })
  })

  it('counts nothing from dates the wrong way round', () => {
    expect(billingDecision({ ...p, startsOn: '2026-12-19', endsOn: '2026-12-11' }, '2026-12'))
      .toMatchObject({ bill: true, check: expect.any(String), part: null })
  })

  it('charges only the days between, when one month holds both the start and the end', () => {
    expect(billingDecision({ ...ended, startsOn: '2026-12-03' }, '2026-12'))
      .toMatchObject({ part: { from: '2026-12-03', to: '2026-12-10' } })
  })

  it('does not bill a paused one, or an ended one with no last day', () => {
    expect(billingDecision({ ...p, status: 'paused' }, '2026-12').bill).toBe(false)
    expect(billingDecision({ ...ended, endsOn: null }, '2026-12').bill).toBe(false)
  })
})

describe('where a live job is stuck', () => {
  const now = new Date('2026-12-19T12:00:00Z')
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString()
  const t: JobTally = {
    total: 0, eligible: 0, asked: 0, declined: 0, accepted: 0, lastAskedAt: null, postedAt: ago(24), expiresAt: ago(-240),
  }

  it('waits a day for an answer, then says nobody said yes', () => {
    const asked = { ...t, total: 5, eligible: 2, asked: 2, declined: 1 }
    expect(jobState({ ...asked, lastAskedAt: ago(23.9) }, now)).toBeNull()
    expect(jobState({ ...asked, lastAskedAt: ago(24) }, now)).toBe('nobody-said-yes')
  })
  it('does not call it new when everybody asked has declined', () => {
    expect(jobState({ ...t, total: 4, eligible: 1, declined: 3, lastAskedAt: ago(30) }, now)).toBe('nobody-said-yes')
  })
  it('is quiet once somebody accepts, even on an expired job', () => {
    expect(jobState({ ...t, total: 3, accepted: 1, asked: 2, lastAskedAt: ago(99), expiresAt: ago(1) }, now)).toBeNull()
  })
  it('finds quiet and expired jobs', () => {
    expect(jobState({ ...t, postedAt: ago(24 * 7 - 1) }, now)).toBeNull()
    expect(jobState({ ...t, postedAt: ago(24 * 7) }, now)).toBe('no-applicants')
    expect(jobState({ ...t, postedAt: ago(24 * 40), expiresAt: ago(1) }, now)).toBe('expired-job')
    expect(jobState({ ...t, total: 2, eligible: 2 }, now)).toBe('present')
    expect(jobState({ ...t, total: 2 }, now)).toBe('blocked')
  })
})

describe('a month of money', () => {
  it('starts and ends at midnight in Addis, across a year', () => {
    expect(monthBounds(2026, 12)).toEqual({ from: '2026-11-30T21:00:00.000Z', to: '2026-12-31T21:00:00.000Z' })
  })
  it('adds whole cents only', () => {
    expect(sumCents([10_001, '20002', 0])).toBe(30_003)
    expect(() => sumCents([1.5])).toThrow()
  })
})

describe('one number, however it is written', () => {
  it('matches', () => {
    for (const v of ['0911234567', '+251 911 23 45 67', '251911234567', '00251911234567', '911234567', '0911-234-567'])
      expect(phoneKey(v), v).toBe('911234567')
  })
  it('never matches two blanks', () => {
    for (const v of [null, '', '09', 'none', '+12025550100']) expect(phoneKey(v), String(v)).toBeNull()
  })
})

describe('the website form', () => {
  const ok = { parentName: ' Almaz  Bekele ', phone: '0911 234 567', grade: 'KG (1–3)', area: 'Bole' }
  const read = (o: object) => readWebsiteLead(JSON.stringify(o))
  const row = (o: object) => {
    const r = read(o)
    if (r.kind !== 'lead') throw new Error(r.kind)
    return r.row
  }

  it('reads what the website sends', () => {
    expect(row({ ...ok, school: 'Lycee', daysPerWeek: 3, notes: 'a\nb', schoolId: 4, campaignId: 2, website: '' })).toEqual({
      parent_name: 'Almaz Bekele', phone: '+251911234567', grade: 'KG (1–3)', area: 'Bole', school: 'Lycee',
      days_per_week: 3, notes: 'a\nb', school_id: 4, campaign_id: 2,
    })
  })
  it('refuses one without a required answer', () => {
    for (const k of Object.keys(ok)) expect(read({ ...ok, [k]: undefined }).kind, k).toBe('invalid')
    for (const bad of [{ phone: '12' }, { parentName: 5 }, { grade: 'x'.repeat(41) }, { area: ' ' }]) expect(read({ ...ok, ...bad }).kind).toBe('invalid')
    for (const raw of ['', '[]', 'null', '"x"', '{']) expect(readWebsiteLead(raw).kind, raw).toBe('invalid')
  })
  it('drops a bad optional answer instead of the family', () => {
    expect(row({ ...ok, daysPerWeek: 99, schoolId: 'x', campaignId: -1, notes: 7, school: null })).toMatchObject({
      days_per_week: null, school_id: null, campaign_id: null, notes: null, school: null,
    })
    expect(String(row({ ...ok, notes: 'ሀ'.repeat(1500) }).notes)).toHaveLength(1000)
  })
  it('cleans out characters that could hide text', () => {
    expect(row({ ...ok, parentName: 'Al\u0000maz\u202e\nX' }).parent_name).toBe('Al maz X')
  })
  it('knows a robot', () => {
    expect(read({ website: 'http://spam' }).kind).toBe('robot')
  })
  it('allows the website and localhost only', () => {
    for (const o of ['https://misaletutors.netlify.app', 'http://localhost:3000', 'http://localhost']) expect(isAllowedOrigin(o), o).toBe(true)
    for (const o of [null, 'null', 'https://misaletutors.netlify.app.evil.com', 'http://misaletutors.netlify.app', 'http://localhost.evil.com', 'http://localhost:3000.evil.com', 'https://x--misaletutors.netlify.app'])
      expect(isAllowedOrigin(o), String(o)).toBe(false)
  })
  it('is where the flyer link points', () => {
    expect(flyerLink(12, 3)).toBe('https://misaletutors.netlify.app/am?school=12&campaign=3')
  })
})

describe('who sent a website request', () => {
  const hash = (ip: string | null) => senderHash(ip, 'secret')
  it('is the same for one sender and different for two', () => {
    expect(hash('203.0.113.7')).toMatch(/^[0-9a-f]{64}$/)
    expect(hash('203.0.113.7, 10.0.0.1')).toBe(hash('203.0.113.7'))
    expect(hash('::ffff:203.0.113.7')).toBe(hash('203.0.113.7'))
    expect(hash('203.0.113.8')).not.toBe(hash('203.0.113.7'))
    expect(senderHash('203.0.113.7', 'other')).not.toBe(hash('203.0.113.7'))
  })
  it('counts one IPv6 customer once, whichever address they use', () => {
    expect(hash('2001:db8:1:2::1')).toBe(hash('2001:0db8:0001:0002:ffff:1:2:3'))
    expect(hash('2001:db8::1')).toBe(hash('2001:db8:0:0:9::'))
    expect(hash('2001:db8:1:3::1')).not.toBe(hash('2001:db8:1:2::1'))
  })
  it('is nothing when the address is missing or not one', () => {
    for (const bad of [null, '', 'unknown', '999.1.1.1']) expect(hash(bad), String(bad)).toBeNull()
  })
})

/**
 * applications and job_posts point at each other, so an embed that does not name
 * its foreign key is refused, and for months nobody saw the refusal.
 */
describe('embeds between applications and job_posts', () => {
  const sources = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const path = join(dir, f)
      return statSync(path).isDirectory() ? sources(path) : /\.tsx?$/.test(f) ? [path] : []
    })
  it('always name the foreign key', () => {
    for (const path of ['lib', 'app', 'components'].flatMap((d) => sources(join(process.cwd(), d)))) {
      const queries = readFileSync(path, 'utf8').split(/\.from\(/).slice(1)
      for (const query of queries) {
        const select = query.slice(0, 600).split(/\.(eq|in|order|insert|update)\(/)[0]
        if (query.startsWith("'applications'")) expect(select, path).not.toMatch(/job_posts\(/)
        if (query.startsWith("'job_posts'")) expect(select, path).not.toMatch(/applications\(/)
      }
    }
  })
})

describe('a closed channel post', () => {
  it('does not claim a tutor was found', () => {
    const post = cancelledPost('Maths tutor\nBole')
    expect(post).toContain('JOB CLOSED')
    expect(post).toContain('Maths tutor — no longer accepting applications\nBole')
    expect(post).not.toContain('TUTOR ASSIGNED')
    expect(filledPost('x')).toContain('TUTOR ASSIGNED')
  })
})

/** Middleware only proves somebody signed in. Every action has to ask who, and first. */
describe('every dashboard action', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const path = join(dir, f)
      return statSync(path).isDirectory() ? files(path) : f === 'actions.ts' ? [path] : []
    })

  it('checks the operator before anything else', () => {
    const found = files(join(process.cwd(), 'app/(dash)'))
    expect(found.length).toBeGreaterThanOrEqual(9)
    let actions = 0
    for (const path of found) {
      const bodies = readFileSync(path, 'utf8').split(/^export async function /m).slice(1)
      for (const body of bodies) {
        actions += 1
        const first = body.slice(body.search(/\): Promise<\w+> \{\n/)).split('\n')[1]
        expect(first, `${path} ${body.slice(0, 40)}`).toContain('await currentOperator()')
      }
    }
    expect(actions).toBeGreaterThan(40)
  })
})

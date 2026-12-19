import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  clean, cleanUsers, DATABASE, db, form, insert, newApplicant, newInvoice, newJob, newParent, newPlacement,
  phone, row, signIn, sql, telegramId, toldTo, world,
} from './setup'
import { POST as websiteRequest } from '@/app/api/leads/route'
import { GET as keepalive } from '@/app/api/keepalive/route'
import { generateInvoices, queueAllInvoices, queueInvoice } from '@/app/(dash)/dashboard/money/actions'
import { createJob, endPlacement, hire, presentTop, setSchedule } from '@/app/(dash)/dashboard/jobs/actions'
import * as leadActions from '@/app/(dash)/dashboard/leads/actions'
import * as settingsActions from '@/app/(dash)/dashboard/settings/actions'
import { getBot } from '@/lib/bot/bot'
import { standingOf } from '@/lib/bot/answers/standing'
import { botHealth } from '@/lib/bot/health'
import { listThreads, loadThread } from '@/lib/conversations/service'
import { loadToday, todayCount } from '@/lib/dashboard/today'
import { planMonths } from '@/lib/invoices/service'
import { parentBotCopy } from '@/lib/messaging/parent-bot'
import { openQuitNotices } from '@/lib/notices/service'
import { ingestSms } from '@/lib/payments/service'
import { endPlacementOn, replacementJob } from '@/lib/placements/service'
import { applicantsFor } from '@/lib/scoring/board'
import { previewPool } from '@/lib/talent/service'
import { discoveredChats } from '@/lib/telegram/discovered'
import { manualPackFor } from '@/lib/telegram/publish'

let operator: { client: SupabaseClient; id: string }
let stranger: { client: SupabaseClient; id: string }

beforeAll(async () => {
  await clean()
  operator = await signIn('dbtest-operator@test.local', true)
  stranger = await signIn('dbtest-stranger@test.local', false)
})
afterAll(async () => {
  await clean()
  await cleanUsers()
  await sql.end()
})
beforeEach(() => {
  Object.assign(world, { session: operator.client, calls: [], answer: null, stranger: false, delay: 0, slowWrites: null, broken: null })
})

let update = 1
/** Somebody typing to the bot. Nobody is signed in, as on the real webhook. */
async function says(from: number, message: Record<string, unknown>) {
  world.session = null
  const bot = await getBot()
  const text = message.text as string | undefined
  await bot.handleUpdate({
    update_id: ++update,
    message: {
      message_id: update, date: 0, chat: { id: from, type: 'private' }, from: { id: from, is_bot: false, first_name: 'Z' },
      ...(text?.startsWith('/') ? { entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0].length }] } : {}),
      ...message,
    },
  } as never)
  world.session = operator.client
}
const opens = (from: number, payload: string) => says(from, { text: `/start ${payload}` })

describe('1. a tutor who accepted', () => {
  it('is on Today, and the bot knows it', async () => {
    const jobId = await newJob()
    const tutor = await newApplicant(jobId, 'commission_agreed')

    const today = await loadToday()
    expect(today.decisions.find((d) => d.kind === 'hire' && d.jobId === jobId)).toMatchObject({
      applicationId: tutor.applicationId, firstName: 'ZZR', detail: 'Maths · Grade 5 · ZZR-TEST',
    })
    expect((await standingOf(tutor.telegram))?.text).toContain('They accepted the terms')
  })
})

describe('2. loaders', () => {
  const loaders: Record<string, () => Promise<unknown>> = {
    loadToday, todayCount, openQuitNotices, discoveredChats, botHealth,
    listThreads: () => listThreads({}), loadThread: () => loadThread(1), previewPool: () => previewPool(1),
    applicantsFor: () => applicantsFor(1), manualPackFor: () => manualPackFor(1),
    planMonths: () => planMonths(['2019-03']),
  }
  for (const [name, load] of Object.entries(loaders)) {
    it(`${name} refuses a signed-in stranger and a visitor`, async () => {
      world.session = stranger.client
      await expect(load()).rejects.toThrow('Not an operator')
      world.session = null
      await expect(load()).rejects.toThrow('Not an operator')
      world.session = operator.client
      await load()
    })
  }

  it('a bank SMS still settles a bill with nobody signed in', async () => {
    const p = await newPlacement()
    const invoiceId = await newInvoice(p, '2019-03', { reference: 'MIS-ZZR2', status: 'sent' })
    const sms = 'Dear ZZR, You have received ETB 4,500.00 from ZZR PARENT on 29/03/2019 at 14:32. ' +
      'Your Account 1000123456789 has been Credited. Reason: MIS-ZZR2. Ref FT2624ZZRTEST.'
    world.session = null
    expect(await ingestSms(sms, 'CBE')).toMatchObject({ outcome: 'matched', invoiceId })
    expect(await row('select net_cents from payouts where invoice_id = $1', [invoiceId])).toEqual({ net_cents: '360000' })

    // The first try stored the payment and died before settling the bill.
    await sql.query('delete from payouts where invoice_id = $1', [invoiceId])
    await sql.query(`update invoices set status = 'sent', paid_at = null where id = $1`, [invoiceId])
    expect(await ingestSms(sms, 'CBE')).toEqual({ outcome: 'duplicate' })
    expect((await row('select status from invoices where id = $1', [invoiceId])).status).toBe('paid')
    expect(await row('select net_cents from payouts where invoice_id = $1', [invoiceId])).toEqual({ net_cents: '360000' })
  })
})

describe('3. Telegram links', () => {
  const linked = async (id: number) => Number((await row('select telegram_id from clients where id = $1', [id])).telegram_id)

  it('the old numbered link does nothing and answers in Amharic', async () => {
    const id = await newParent()
    const guesser = telegramId()
    await opens(guesser, `parent_${id}`)
    expect(toldTo(guesser)).toEqual([parentBotCopy.notFound])
    expect(await linked(id)).toBe(0)
  })

  it('the first account keeps it, until the operator unlinks', async () => {
    const { parentLinkFor } = await import('@/lib/messaging/parent-link')
    const id = await newParent()
    const [link, again] = await Promise.all([parentLinkFor(id), parentLinkFor(id)])
    expect(link).toMatch(/^https:\/\/t\.me\/testbot\?start=parent_[0-9a-f]{48}$/)
    expect(again).toBe(link)
    const payload = link!.split('start=')[1]

    const parent = telegramId()
    const other = telegramId()
    await opens(parent, payload)
    expect(await linked(id)).toBe(parent)
    await opens(parent, payload)
    expect(toldTo(parent)).toEqual([parentBotCopy.connected('ZZR Parent'), parentBotCopy.alreadyConnected])
    await opens(other, payload)
    expect(toldTo(other)).toEqual([parentBotCopy.notFound])
    expect(await linked(id)).toBe(parent)
    expect(await parentLinkFor(id)).toBeNull()

    expect((await leadActions.unlinkParent({}, form({ clientId: id }))).ok).toMatch(/Unlinked/)
    await opens(other, payload)
    expect(await linked(id)).toBe(0)
    const fresh = (await parentLinkFor(id))!.split('start=')[1]
    expect(fresh).not.toBe(payload)
    await opens(other, fresh)
    expect(await linked(id)).toBe(other)
  })

  it('a parent linked before this stays linked', async () => {
    const parent = telegramId()
    const id = await newParent({ telegram_id: parent })
    await opens(telegramId(), `parent_${id}`)
    expect(await linked(id)).toBe(parent)
  })

  it('an operator link does not replace a linked phone', async () => {
    const mine = telegramId()
    const other = telegramId()
    const now = async () => Number((await row('select telegram_id from operators where id = $1', [operator.id])).telegram_id)
    await opens(mine, `admin_${operator.id}`)
    await opens(other, `admin_${operator.id}`)
    expect(await now()).toBe(mine)
    expect(toldTo(other)[0]).toContain('did not work')
    await settingsActions.unlinkMyTelegram({}, form({}))
    expect(await now()).toBe(0)
    await opens(other, `admin_${operator.id}`)
    expect(await now()).toBe(other)
  })

  it('a flyer link does not replace a linked worker', async () => {
    const token = 'abcdef01'.repeat(6)
    const id = await insert('flyer_workers', { full_name: 'ZZR Worker', invite_token: token })
    const worker = telegramId()
    await opens(worker, `flyer_${token}`)
    await opens(telegramId(), `flyer_${token}`)
    expect(Number((await row('select telegram_id from flyer_workers where id = $1', [id])).telegram_id)).toBe(worker)
  })
})

describe('4. part months', () => {
  const draft = (id: number, period: string) =>
    row('select status, part_month from invoices where placement_id = $1 and period = $2', [id, period])

  it('a tutor hired inside the month, with no start date, is left for the operator', async () => {
    const p = await newPlacement({ created_at: '2019-03-12T09:00:00Z' })
    const made = await generateInvoices({}, form({ period: '2019-03' }))
    expect(made.flagged?.find((f) => f.placementId === p.id)?.reason).toContain('hired on 2019-03-12')
    expect(await draft(p.id, '2019-03')).toEqual({ status: 'draft', part_month: true })
    const sent = await queueAllInvoices({}, form({ period: '2019-03' }))
    expect(sent.left?.map((l) => l.reason)).toContainEqual(expect.stringContaining('hired on 2019-03-12'))
    expect((await draft(p.id, '2019-03')).status).toBe('draft')
  })

  it('a draft made before the placement ended is marked, and left', async () => {
    const p = await newPlacement({ starts_on: '2019-01-01' })
    await newInvoice(p, '2019-05')
    expect(await endPlacementOn(p.id, '2019-05-10', 'tutor_left', operator.id)).toMatchObject({ ok: true, toCheck: 1 })
    expect(await draft(p.id, '2019-05')).toEqual({ status: 'draft', part_month: true })
    const sent = await queueAllInvoices({}, form({ period: '2019-05' }))
    expect(sent.left).toHaveLength(1)
    expect((await draft(p.id, '2019-05')).status).toBe('draft')
  })

  // May 2019 holds 14 Mon/Wed/Fri lessons, and 5 of them fall by the 10th.
  const mwf = JSON.stringify({ days: ['mon', 'wed', 'fri'], time: '17:00', hours: 2 })
  const price = (id: number, period: string) =>
    row('select status, gross_cents::int, commission_cents::int, net_cents::int, description from invoices where placement_id = $1 and period = $2', [id, period])

  it('a draft follows the last day, by the lesson, and is sent once he taps it', async () => {
    const p = await newPlacement({ starts_on: '2019-01-01', schedule: mwf })
    const id = await newInvoice(p, '2019-05')
    const ended = await endPlacement({}, form({ placementId: p.id, lastDay: '2019-05-10', reason: 'tutor_left' }))
    expect(ended.error).toContain('year')
    await endPlacementOn(p.id, '2019-05-10', 'tutor_left', operator.id)
    // Sent before it was worked out again: refused once, with the new amount.
    expect((await queueInvoice({}, form({ invoiceId: id }))).error).toContain('1,607.14')
    expect(await price(p.id, '2019-05')).toEqual({
      status: 'draft', gross_cents: 160714, commission_cents: 32143, net_cents: 128571, description: '5 of 14 lessons',
    })
    expect((await queueInvoice({}, form({ invoiceId: id }))).ok).toBe('Added to To send.')
  })

  it('a new start date changes the draft, and never an invoice already sent', async () => {
    const p = await newPlacement({ starts_on: '2019-01-01', schedule: mwf })
    await newInvoice(p, '2019-04', { status: 'sent' })
    await newInvoice(p, '2019-05')
    const saved = new FormData()
    for (const [k, v] of [['id', p.id], ['days', 'mon'], ['days', 'wed'], ['days', 'fri'], ['time', '17:00'], ['hours', 2], ['startsOn', '2019-05-13']] as const) saved.append(k, String(v))
    expect((await setSchedule({}, saved)).ok).toBe('Saved. 1 draft invoice has a new amount.')
    expect(await price(p.id, '2019-05')).toMatchObject({ gross_cents: 289286, description: '9 of 14 lessons' })
    expect(await price(p.id, '2019-04')).toMatchObject({ gross_cents: 450000 })
  })

  it('leaving before the first lesson of the month cancels its draft', async () => {
    const p = await newPlacement({ starts_on: '2019-01-01', schedule: mwf })
    await newInvoice(p, '2019-09')
    await endPlacementOn(p.id, '2019-09-01', 'tutor_left', operator.id)
    await queueAllInvoices({}, form({ period: '2019-09' }))
    expect((await price(p.id, '2019-09')).status).toBe('cancelled')
  })

  it('a month that ran to its last day is not marked, and is sent', async () => {
    const p = await newPlacement({ starts_on: '2019-01-01' })
    await newInvoice(p, '2019-06')
    expect(await endPlacementOn(p.id, '2019-06-30', 'finished', operator.id)).toMatchObject({ toCheck: 0 })
    expect((await queueAllInvoices({}, form({ period: '2019-06' }))).left).toEqual([])
    expect(await draft(p.id, '2019-06')).toEqual({ status: 'sent', part_month: false })
  })

  it('a draft from before the mark existed is still left', async () => {
    const p = await newPlacement({ created_at: '2019-07-20T09:00:00Z' })
    await newInvoice(p, '2019-07')
    expect((await queueAllInvoices({}, form({ period: '2019-07' }))).left).toHaveLength(1)
    expect((await draft(p.id, '2019-07')).status).toBe('draft')
  })
})

describe('job posts', () => {
  it('a call priced by the hour becomes an hourly job with its hours', async () => {
    const call = {
      phone: phone(), parentName: 'ZZR Parent', area: 'ZZR-TEST', grade: 'Grade 4', subject: 'All subjects',
      daysPerWeek: 3, hoursPerDay: 2, budget: '400', budgetPeriod: 'per_hour',
    }
    expect((await leadActions.createLead({}, form({ ...call, budget: '4500' }))).error).toContain('Is it per month?')
    const lead = await leadActions.createLead({}, form(call))
    expect((await leadActions.leadToJob({}, form({ leadId: lead.id }))).error).toBeUndefined()
    const job = await row(
      'select j.rate_amount::float, j.rate_period, j.hours_per_session::float, j.body from job_posts j join leads l on l.job_post_id = j.id where l.id = $1',
      [lead.id])
    expect(job).toMatchObject({ rate_amount: 400, rate_period: 'per_hour', hours_per_session: 2 })
    expect(job.body).toContain('3 days per week, 2 hours per day')
    expect(job.body).toContain('Monthly total: about 7,680 ETB')
  })

  it('carry the new answers and the number, and a replacement job keeps them', async () => {
    await createJob({}, form({
      subject: 'All subjects', grade: 'Grade 1 and Grade 4', area: 'ZZR-TEST', landmark: 'ZZR behind the office',
      school: 'International school', requirement: 'Teaching education', daysPerWeek: 3, hoursPerSession: 2,
      rateAmount: 400, ratePeriod: 'per_hour', genderPref: 'female', commissionPercent: 0,
    }))
    const job = await row('select id::int, body, landmark, school, requirement from job_posts where landmark = $1', ['ZZR behind the office'])
    expect(job).toMatchObject({ school: 'International school', requirement: 'Teaching education' })
    expect(job.body).toContain(`| JOB ${job.id}\n`)
    expect(job.body).toContain('Location: ZZR-TEST, ZZR behind the office')

    const p = await newPlacement()
    await sql.query('update placements set job_post_id = $1 where id = $2', [job.id, p.id])
    const made = await replacementJob(p.id, operator.id)
    if (!made.ok) throw new Error(made.error)
    const copy = await row('select body, landmark, school, requirement from job_posts where id = $1', [made.jobId])
    expect(copy).toMatchObject({ landmark: job.landmark, school: job.school, requirement: job.requirement })
    expect(copy.body).toContain(`| JOB ${made.jobId}\n`)
  })
})

describe('5. asking tutors', () => {
  for (const gap of [0, 25, 200, 400]) {
    it(`two taps ${gap} ms apart ask three tutors`, async () => {
      const jobId = await newJob()
      const tutors = await Promise.all(Array.from({ length: 8 }, () => newApplicant(jobId)))
      world.delay = 15
      // Between marking the first three and recording that they were asked.
      world.slowWrites = 'presentation_batches'
      const tap = () => presentTop({}, form({ id: jobId, size: 3 }))
      const first = tap()
      await new Promise((r) => setTimeout(r, gap))
      const results = await Promise.all([first, tap()])

      expect(tutors.flatMap((t) => toldTo(t.telegram))).toHaveLength(3)
      expect(results.filter((r) => r.ok)).toHaveLength(1)
      expect(await row('select count(*)::int as n, sum(size)::int as size from presentation_batches where job_post_id = $1', [jobId]))
        .toEqual({ n: 1, size: 3 })
      expect((await row(`select count(*)::int as n from applications where job_post_id = $1 and status = 'shortlisted' and commission_percent = 20 and score is not null`, [jobId])).n).toBe(3)
    })
  }
})

describe('6. Today when something is broken', () => {
  const broken: [string, string][] = [
    ['outbox', 'Could not load messages to send.'], ['applications', 'Could not load applicants.'],
    ['leads', 'Could not load leads.'], ['invoices', 'Could not load unpaid invoices.'],
    ['quit_notices', 'Could not load tutors who are stopping.'], ['payouts', 'Could not load tutor payments to send.'],
    ['prepayments', 'Could not load tutor pre-payments.'], ['tasks', 'Could not load your tasks.'],
    ['payments', 'Could not load unmatched payments.'], ['candidates', 'Could not load the totals.'],
  ]
  for (const [table, problem] of broken) {
    it(`${table}: says so, and shows the rest`, async () => {
      const draftId = await newJob({ status: 'draft' })
      world.broken = table
      const today = await loadToday()
      expect(today.problems).toContain(problem)
      expect(today.error).toContain(problem)
      expect(today.decisions.some((d) => d.kind === 'draft-job' && d.jobId === draftId)).toBe(true)
    })
  }

  it('does not call a job empty because its applicants could not be read', async () => {
    const jobId = await newJob({ created_at: new Date(Date.now() - 9 * 86_400_000).toISOString() })
    await newApplicant(jobId)
    world.broken = 'applications'
    expect((await loadToday()).decisions.filter((d) => 'jobId' in d && d.jobId === jobId)).toEqual([])
  })

  it('says nothing when all is well', async () => {
    expect(await loadToday()).toMatchObject({ problems: [], error: null })
  })
})

describe('7. website requests', () => {
  beforeEach(() => sql.query(`delete from lead_requests where phone_key like '9980%'`))

  const send = async (ip: string, from = phone()) =>
    (await websiteRequest(new Request('http://localhost/api/leads', {
      method: 'POST',
      headers: { origin: 'https://misaletutors.netlify.app', 'content-type': 'application/json', 'x-forwarded-for': ip },
      body: JSON.stringify({ parentName: 'ZZR Web', phone: from, grade: 'Grade 9', area: 'Bole' }),
    }))).status

  it('one sender with invented numbers stops, and real parents still get through', async () => {
    const statuses: number[] = []
    for (let i = 0; i < 40; i++) statuses.push(await send('203.0.113.7'))
    expect(statuses.filter((s) => s === 200)).toHaveLength(30)
    expect(await send('198.51.100.9')).toBe(200)
    expect(await send('2001:db8:1:2::1')).toBe(200)
  })

  it('keeps a hash and never the address, for a day', async () => {
    const from = phone()
    await send('203.0.113.8', from)
    const stored = await row('select * from lead_requests where phone_key = phone_key($1)', [from])
    expect(stored.ip_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(stored)).not.toContain('203.0.113.8')

    await sql.query(`update lead_requests set created_at = now() - interval '25 hours' where id = $1`, [stored.id])
    await keepalive()
    expect(await row('select id from lead_requests where id = $1', [stored.id])).toBeUndefined()
  })
})

describe('8. words while a flyer photo is awaited', () => {
  it('a notice is filed, and the photo is still taken', async () => {
    const p = await newPlacement({ starts_on: '2019-01-01' })
    const me = p.tutor.telegram
    const worker = await insert('flyer_workers', { full_name: 'ZZR Both', invite_token: 'f'.repeat(40) + me, telegram_id: me })
    const school = await insert('schools', { name: 'ZZR School' })
    const campaign = await insert('campaigns', { name: 'ZZR C', starts_on: '2019-01-01', pay_per_school_cents: 100 })
    const assignment = await insert('flyer_assignments', {
      campaign_id: campaign, school_id: school, worker_id: worker, flyers_planned: 10, planned_on: '2019-01-02',
      pay_cents: 100, status: 'sent',
    })
    await sql.query(
      `insert into bot_sessions (telegram_id, chat_id, flow, step, data) values ($1, $1, 'flyer', 'photo', $2)`,
      [me, { flyer: { assignmentId: assignment, resume: { flow: null, step: null } } }])

    await says(me, { text: 'I quit' })
    expect((await row('select message from quit_notices where placement_id = $1', [p.id]))?.message).toBe('I quit')
    expect(toldTo(me).join()).not.toContain('Please send a photo')

    await says(me, { sticker: { file_id: 's', width: 1, height: 1 } })
    expect(toldTo(me).at(-1)).toBe('Please send a photo.')
    await says(me, { photo: [{ file_id: 'p', file_size: 10, width: 1, height: 1 }] })
    const done = await row('select status, photo_path from flyer_assignments where id = $1', [assignment])
    expect(done.status).toBe('submitted')
    await db.storage.from('cvs').remove([done.photo_path])
  })
})

describe('9. the migration runner', () => {
  it('gives up on a busy table instead of making everybody wait', async () => {
    const name = `dbtest_migrate_${process.pid}`
    await sql.query(`create database ${name}`)
    const url = DATABASE.replace(/postgres$/, name)
    const holder = new pg.Client({ connectionString: url })
    const dir = mkdtempSync(join(tmpdir(), 'migrate-'))
    try {
      await holder.connect()
      await holder.query('create table busy (id int)')
      await holder.query('begin')
      await holder.query('select * from busy')
      mkdirSync(join(dir, 'supabase/migrations'), { recursive: true })
      writeFileSync(join(dir, 'supabase/migrations/0001_x.sql'), 'alter table busy add column x int;')

      const root = process.env.APP_ROOT ?? process.cwd()
      const run = spawn(join(process.cwd(), 'node_modules/.bin/tsx'), [join(root, 'scripts/migrate.mts')], {
        cwd: dir, env: { ...process.env, DATABASE_URL: url }, timeout: 15_000,
      })
      let out = ''
      run.stdout.on('data', (d) => (out += d))
      run.stderr.on('data', (d) => (out += d))
      const code = await new Promise((r) => run.on('close', r))
      expect(out).toContain('lock timeout')
      expect(code).toBe(1)
    } finally {
      await holder.end()
      await sql.query(`drop database ${name} with (force)`)
      rmSync(dir, { recursive: true, force: true })
    }
  }, 30_000)
})

describe('a failed step after the hire', () => {
  it('does not stop the others, and is named', async () => {
    const jobId = await newJob({ client_id: await newParent() })
    const chosen = await newApplicant(jobId, 'commission_agreed')
    const other = await newApplicant(jobId, 'shortlisted')
    world.broken = 'prepayments'
    const result = await hire({}, form({ id: jobId, applicationId: chosen.applicationId }))
    expect(result.error).toContain('The pre-payment was not raised')
    expect(toldTo(chosen.telegram).join()).toContain('You got the job')
    expect(toldTo(other.telegram)).toHaveLength(1)
  })
})

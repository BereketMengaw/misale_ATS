import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  clean, cleanUsers, form, insert, newApplicant, newInvoice, newJob, newParent, newPlacement,
  phone, row, signIn, sql, telegramId, toldTo, world,
} from './setup'
import { POST as websiteRequest } from '@/app/api/leads/route'
import * as jobs from '@/app/(dash)/dashboard/jobs/actions'
import { createLead } from '@/app/(dash)/dashboard/leads/actions'
import * as marketing from '@/app/(dash)/dashboard/marketing/actions'
import * as money from '@/app/(dash)/dashboard/money/actions'
import { loadToday } from '@/lib/dashboard/today'
import { closeJobWithReason, recordCommissionDecision } from '@/lib/hiring/service'
import { applicantsFor } from '@/lib/scoring/board'

/** Stubbed, because the real setting is shared with whoever is using this database. */
const payInto = vi.hoisted(() => ({ account: '1000123456789' }))
vi.mock('@/lib/settings/payment-details', async (original) => ({
  ...(await original<object>()),
  paymentDetails: async () => ({ accountName: 'ZZR', cbeAccount: payInto.account, telebirr: '' }),
}))

/** The app never says somebody was told, or something is posted, when it was not. */

let operator: { client: SupabaseClient; id: string }
let remembered: Record<string, unknown> | undefined

beforeAll(async () => {
  await clean()
  operator = await signIn('dbtest-operator@test.local', true)
  remembered = await row(`select value from settings where key = 'bot_info'`)
})
afterAll(async () => {
  await clean()
  await cleanUsers()
  await sql.query(`delete from settings where key = 'bot_info'`)
  if (remembered) await sql.query(`insert into settings (key, value) values ('bot_info', $1)`, [remembered.value])
  await sql.end()
})
beforeEach(() => {
  Object.assign(world, {
    session: operator.client, calls: [], answer: null, stranger: false, delay: 0, slowWrites: null, broken: null,
  })
})

/** Telegram does `what` to every message for these chats. */
const fails = (what: 'refuse' | 'lost' | 'hang', ...chats: number[]) => {
  world.answer = (method, chat) => (method === 'sendMessage' && chats.includes(chat) ? what : undefined)
}

describe('1. channel posts', () => {
  const draft = () => newJob({ status: 'draft', approved_at: new Date() })
  const newChannel = async (title: string) => {
    const chat = -telegramId()
    return { chat, title, id: await insert('channels', { title, chat_id: chat, kind: 'bot_admin' }) }
  }
  const post = (jobId: number, ...channels: { id: number }[]) => {
    const data = form({ id: jobId })
    for (const c of channels) data.append('channelIds', String(c.id))
    return jobs.approveAndPost({}, data)
  }
  const status = async (jobId: number) => (await row('select status from job_posts where id = $1', [jobId])).status
  const onToday = async (jobId: number) =>
    (await loadToday()).decisions.filter((d) => 'jobId' in d && d.jobId === jobId) as Record<string, any>[]

  it('a refused post is named on Today, and two taps send it once, to its channel only', async () => {
    const jobId = await draft()
    const [good, bad] = [await newChannel('ZZR Good'), await newChannel('ZZR Bad')]
    fails('refuse', bad.chat)
    expect((await post(jobId, bad)).error).toContain('ZZR Bad')
    expect(await status(jobId)).toBe('draft')
    expect(await onToday(jobId)).toMatchObject([
      { kind: 'post-failed', channelId: bad.id, channel: 'ZZR Bad', unsure: false, reason: expect.stringContaining('blocked') },
    ])
    await post(jobId, good)
    expect(await status(jobId)).toBe('open')

    Object.assign(world, { answer: null, calls: [], delay: 100 })
    const retry = () => jobs.retryPost({}, form({ id: jobId, channelId: bad.id }))
    const results = await Promise.all([retry(), retry()])
    expect(results.some((r) => r.ok === 'Posted to ZZR Bad.')).toBe(true)
    expect(toldTo(bad.chat)).toHaveLength(1)
    expect(toldTo(good.chat)).toHaveLength(0)
    expect((await retry()).ok).toContain('already')
    expect(toldTo(bad.chat)).toHaveLength(1)
    expect((await onToday(jobId)).filter((d) => d.kind === 'post-failed')).toEqual([])
  })

  it('an unanswered post is not sent again until he says it is not there', async () => {
    const jobId = await draft()
    const channel = await newChannel('ZZR Lost')
    fails('lost', channel.chat)
    expect((await post(jobId, channel)).error).toContain('may or may not be there')
    expect(await status(jobId)).toBe('draft')
    world.answer = null

    expect((await post(jobId, channel)).error).toContain('may or may not be there')
    expect((await jobs.retryPost({}, form({ id: jobId, channelId: channel.id }))).error).toContain('mark it as posted')
    expect(toldTo(channel.chat)).toHaveLength(1)

    const [{ attempt, unsure }] = await onToday(jobId)
    expect(unsure).toBe(true)
    const again = () => jobs.retryPost({}, form({ id: jobId, channelId: channel.id, attempt }))
    // Lost a second time: his word was about the first, so the second tap must not send.
    fails('lost', channel.chat)
    await again()
    await again()
    expect(toldTo(channel.chat)).toHaveLength(2)
  })

  it('"it is there" marks it posted, opens the job, and closing says to change it by hand', async () => {
    const jobId = await draft()
    const channel = await newChannel('ZZR There')
    fails('lost', channel.chat)
    await post(jobId, channel)
    const there = () => jobs.markPostThere({}, form({ id: jobId, channelId: channel.id }))
    expect((await there()).ok).toBe('Marked as posted in ZZR There.')
    expect((await there()).ok).toContain('Already')
    expect(await status(jobId)).toBe('open')
    world.answer = null
    expect((await jobs.retryPost({}, form({ id: jobId, channelId: channel.id }))).ok).toContain('already')
    expect(toldTo(channel.chat)).toHaveLength(1)
    expect(await closeJobWithReason(jobId, 'other')).toMatchObject({ ok: true, byHand: 1 })
  })

  it('a refused post cannot be marked as there', async () => {
    const jobId = await draft()
    const channel = await newChannel('ZZR No')
    fails('refuse', channel.chat)
    await post(jobId, channel)
    expect((await jobs.markPostThere({}, form({ id: jobId, channelId: channel.id }))).error).toContain('not there')
  })

  it('a run that died while posting is not posted again by itself', async () => {
    const jobId = await draft()
    const channel = await newChannel('ZZR Died')
    await insert('post_publications', {
      job_post_id: jobId, channel_id: channel.id, method: 'bot', sending_at: new Date(Date.now() - 300_000),
    })
    expect((await post(jobId, channel)).error).toContain('may or may not be there')
    expect(toldTo(channel.chat)).toHaveLength(0)
    expect(await onToday(jobId)).toMatchObject([{ kind: 'post-failed', unsure: true }])
  })
})

describe('2. Telegram does not answer', () => {
  const freshApp = async () => {
    vi.resetModules()
    return { bot: await import('@/lib/bot/bot'), publish: await import('@/lib/telegram/publish') }
  }
  const seconds = async (work: () => Promise<unknown>) => {
    const start = performance.now()
    await work().catch(() => {})
    return (performance.now() - start) / 1000
  }

  it('a page gives up on the bot name in two seconds, once, and then uses the remembered one', async () => {
    await sql.query(`delete from settings where key = 'bot_info'`)
    const jobId = await newJob()
    const channelId = await insert('channels', { title: 'ZZR Hand', kind: 'manual' })
    const publicationId = await insert('post_publications', { job_post_id: jobId, channel_id: channelId, method: 'manual' })
    Object.assign(world, { stranger: true, answer: (m: string) => (m === 'getMe' ? 'hang' : undefined) })

    const down = await freshApp()
    expect(await seconds(() => down.publish.manualPackFor(publicationId))).toBeLessThan(3)
    expect(await seconds(() => down.publish.manualPackFor(publicationId))).toBeLessThan(0.5)

    world.answer = null
    expect(await (await freshApp()).publish.manualPackFor(publicationId)).toContain('t.me/testbot')
    world.answer = () => 'hang'
    const next = await freshApp()
    expect(await seconds(async () => {
      expect(await next.publish.manualPackFor(publicationId)).toContain('t.me/testbot')
    })).toBeLessThan(1)
  }, 15_000)

  it('a message is given up on after ten seconds, five tutors included', async () => {
    const jobId = await newJob()
    const tutors = await Promise.all(Array.from({ length: 5 }, () => newApplicant(jobId)))
    fails('hang', ...tutors.map((t) => t.telegram))
    expect(await seconds(() => jobs.presentTop({}, form({ id: jobId, size: 5 })))).toBeLessThan(12)
  }, 20_000)
})

describe('3. who was not reached', () => {
  const name = (id: number, full: string) => sql.query('update candidates set full_name = $1 where id = $2', [full, id])

  it('is not shown as asked, and only they are asked again, once', async () => {
    const jobId = await newJob()
    const [a, b, c, d] = await Promise.all(Array.from({ length: 4 }, () => newApplicant(jobId)))
    await name(a.id, 'ZZR Abel'); await name(b.id, 'ZZR Beza'); await name(c.id, 'ZZR Chala'); await name(d.id, 'ZZR Dawit')
    fails('refuse', b.telegram)

    const first = await jobs.presentTop({}, form({ id: jobId, size: 4 }))
    expect(first.reached?.sort()).toEqual(['ZZR Abel', 'ZZR Chala', 'ZZR Dawit'])
    expect(first.notReached).toEqual([{ name: 'ZZR Beza', reason: 'blocked the bot' }])
    expect(first.ok).toContain('Could not reach ZZR Beza (blocked the bot)')
    const beza = async () => (await applicantsFor(jobId)).find((x) => x.candidateId === b.id)
    expect(await beza()).toMatchObject({ status: 'applied', notReached: true })
    await sql.query(`update presentation_batches set created_at = now() - interval '1 hour' where job_post_id = $1`, [jobId])
    expect((await jobs.presentTop({}, form({ id: jobId, size: 3 }))).error).toContain('could not be reached')

    await sql.query(`update applications set not_reached_at = now() - interval '1 minute' where id = $1`, [b.applicationId])
    Object.assign(world, { answer: null, calls: [], delay: 100 })
    const again = () => jobs.askAgain({}, form({ id: jobId }))
    const results = await Promise.all([again(), again()])
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    expect(toldTo(b.telegram)).toHaveLength(1)
    expect(world.calls.filter((x) => x.method === 'sendMessage')).toHaveLength(1)
    expect(await beza()).toMatchObject({ status: 'shortlisted', notReached: false })
  })

  it('nobody reached is an error, and Today says so', async () => {
    const jobId = await newJob()
    const t = await newApplicant(jobId)
    fails('refuse', t.telegram)
    const result = await jobs.presentTop({}, form({ id: jobId, size: 3 }))
    expect(result.error).toContain('Nobody was asked')
    const card = (await loadToday()).decisions.find((d) => 'jobId' in d && d.jobId === jobId)
    expect(card).toMatchObject({ kind: 'blocked', detail: expect.stringContaining('1 could not be reached on Telegram') })
  })

  it('a message that arrived after all can still be accepted', async () => {
    const jobId = await newJob()
    const t = await newApplicant(jobId)
    fails('lost', t.telegram)
    await jobs.presentTop({}, form({ id: jobId, size: 3 }))
    expect(await recordCommissionDecision(t.applicationId, true)).toBeTruthy()
    expect(await applicantsFor(jobId)).toMatchObject([{ status: 'commission_agreed', notReached: false }])
  })

  it('a hire names the hired tutor and the others', async () => {
    const jobId = await newJob({ client_id: await newParent() })
    const chosen = await newApplicant(jobId, 'commission_agreed')
    const other = await newApplicant(jobId, 'shortlisted')
    const fine = await newApplicant(jobId)
    await name(chosen.id, 'ZZR Chosen'); await name(other.id, 'ZZR Other'); await name(fine.id, 'ZZR Fine')
    fails('refuse', chosen.telegram, other.telegram)
    const result = await jobs.hire({}, form({ id: jobId, applicationId: chosen.applicationId }))
    expect(result.notReached?.map((n) => n.name)).toEqual(['ZZR Chosen', 'ZZR Other'])
    expect(result.reached).toEqual(['ZZR Fine'])
    expect(result.error).toMatch(/^Hired.*ZZR Chosen was not told.*ZZR Other/)
  })

  it('work that did not reach a flyer worker says who, and stays to be sent', async () => {
    const chat = telegramId()
    const worker = await insert('flyer_workers', { full_name: 'ZZR Flyer', invite_token: 'e'.repeat(40) + chat, telegram_id: chat })
    const campaign = await insert('campaigns', { name: 'ZZR W', starts_on: '2019-01-01', pay_per_school_cents: 100 })
    for (const s of ['ZZR S1', 'ZZR S2']) {
      await insert('flyer_assignments', {
        campaign_id: campaign, school_id: await insert('schools', { name: s }), worker_id: worker,
        flyers_planned: 10, planned_on: '2019-01-02', pay_cents: 100,
      })
    }
    const go = () => marketing.sendWork({}, form({ campaignId: campaign, workerId: worker }))
    fails('refuse', chat)
    const result = await go()
    expect(result.notReached).toEqual([{ name: 'ZZR Flyer', reason: 'blocked the bot' }])
    expect(result.error).toContain('2 schools not sent')
    world.answer = null
    expect((await go()).ok).toBe('2 schools sent to ZZR Flyer.')
  })
})

describe('4. a payout', () => {
  const account = `update candidates set payout_provider = 'cbe', payout_account = '1000123456789', payout_name = 'ZZR' where id = $1`
  async function newPayout() {
    const p = await newPlacement()
    const invoice = await newInvoice(p, '2019-03', { status: 'paid' })
    const id = await insert('payouts', {
      invoice_id: invoice, placement_id: p.id, candidate_id: p.tutor.id,
      gross_cents: 450_000, commission_cents: 90_000, net_cents: 360_000,
    })
    return { id, tutor: p.tutor, status: async () => (await row('select status from payouts where id = $1', [id])).status }
  }

  it('is not marked paid while there is no account', async () => {
    const payout = await newPayout()
    await money.payTutor(form({ payoutId: payout.id }))
    expect(await payout.status()).toBe('due')
    expect(toldTo(payout.tutor.telegram)).toEqual([])
    expect((await money.settlePayout({}, form({ payoutId: payout.id }))).error).toMatch(/no account saved.*Add the account/)
    await sql.query(account, [payout.tutor.id])
    expect((await money.settlePayout({}, form({ payoutId: payout.id }))).ok).toContain('was told')
    expect(await payout.status()).toBe('paid')
  })

  it('says when the tutor was not told', async () => {
    const payout = await newPayout()
    await sql.query(account, [payout.tutor.id])
    fails('refuse', payout.tutor.telegram)
    const result = await money.settlePayout({}, form({ payoutId: payout.id }))
    expect(result.notReached).toEqual([{ name: 'ZZR Tutor', reason: 'blocked the bot' }])
    expect(result.ok).toContain('Marked paid. Could not reach ZZR Tutor')
  })
})

describe('money buttons say what happened', () => {
  const twice = (tap: () => Promise<any>) => Promise.all([tap(), tap()])
  const waiting = async (invoice: number) =>
    (await row('select count(*)::int as n from outbox where invoice_id = $1', [invoice])).n

  it('a bill goes to To send once, and says so', async () => {
    const id = await newInvoice(await newPlacement(), '2019-03')
    const tap = (chase = 0) => money.queueInvoice({}, form({ invoiceId: id, chase }))
    const results = await twice(tap)
    expect(results.filter((r) => r.ok === 'Added to To send.')).toHaveLength(1)
    expect(await waiting(id)).toBe(1)
    expect((await tap()).ok).toBe('Already in To send.')
    expect((await tap(1)).ok).toBe('Added to To send.')
  })

  it('a bill goes on Telegram once, and to To send when Telegram refuses', async () => {
    const p = await newPlacement()
    const chat = telegramId()
    await sql.query('update clients set telegram_id = $1 where id = $2', [chat, p.clientId])
    const id = await newInvoice(p, '2019-03')
    world.delay = 100
    const tap = (chase = 0) => money.queueInvoice({}, form({ invoiceId: id, chase }))
    expect((await twice(tap)).map((r) => r.ok).sort()).toEqual(['Sent on Telegram.', 'You already did this a moment ago.'])
    expect(toldTo(chat)).toHaveLength(1)
    expect((await tap(1)).ok).toBe('Sent on Telegram.')
    expect((await tap(1)).ok).toContain('in the last hour')
    fails('refuse', chat)
    expect((await money.queueInvoice({}, form({ invoiceId: await newInvoice(p, '2019-04') }))).ok).toBe('Added to To send.')
  })

  it('a bill that cannot go says why', async () => {
    const p = await newPlacement()
    const send = (invoiceId: number) => money.queueInvoice({}, form({ invoiceId }))
    expect((await send(await newInvoice(p, '2019-03', { status: 'paid' }))).error).toBe('It is already paid.')
    expect((await send(await newInvoice(p, '2019-04', { status: 'cancelled' }))).error).toBe('It was cancelled.')
    expect((await send(999_999_999)).error).toContain('not found')
    const draft = await newInvoice(p, '2019-05')
    world.broken = 'clients'
    expect((await send(draft)).error).toBe('It could not be queued. Try again.')
    expect((await row('select status from invoices where id = $1', [draft])).status).toBe('draft')
  })

  it('Mark paid pays and releases once, and says who was told', async () => {
    const p = await newPlacement()
    const id = await newInvoice(p, '2019-03', { status: 'sent' })
    const results = await twice(() => money.settleInvoice({}, form({ invoiceId: id })))
    expect(results.every((r) => r.ok)).toBe(true)
    expect(results.flatMap((r) => r.reached)).toEqual(['ZZR Tutor'])
    expect(results.map((r) => r.ok).join()).toContain("ZZR Tutor was sent the family's contacts. The tutor's contacts for the family are in To send.")
    expect(toldTo(p.tutor.telegram)).toHaveLength(1)
    expect((await row('select count(*)::int as n from payouts where invoice_id = $1', [id])).n).toBe(1)
    expect((await row('select count(*)::int as n from outbox where client_id = $1', [p.clientId])).n).toBe(1)
    // The second month: nothing left to release.
    const second = await newInvoice(p, '2019-04', { status: 'sent' })
    expect((await money.settleInvoice({}, form({ invoiceId: second }))).ok).toBe('Marked paid.')
  })

  it('Mark paid says when the tutor was not told, when it is cancelled, and when it stopped', async () => {
    const p = await newPlacement()
    const id = await newInvoice(p, '2019-03', { status: 'sent' })
    const settle = (invoiceId: number) => money.settleInvoice({}, form({ invoiceId }))
    expect((await settle(await newInvoice(p, '2019-04', { status: 'cancelled' }))).error).toContain('cancelled')
    world.broken = 'placements'
    expect((await settle(id)).error).toContain('Tap Mark paid again')
    world.broken = null
    fails('refuse', p.tutor.telegram)
    const result = await settle(id)
    expect(result.notReached).toEqual([{ name: 'ZZR Tutor', reason: 'blocked the bot' }])
    expect(result.ok).toContain("Give them the family's contacts yourself.")

    const silent = await newPlacement()
    await sql.query('update clients set phone = null where id = $1', [silent.clientId])
    expect((await settle(await newInvoice(silent, '2019-03', { status: 'sent' }))).ok).toContain('none is saved')
  })

  describe('a pre-payment', () => {
    const raise = async () => {
      const p = await newPlacement()
      const id = await insert('prepayments', {
        candidate_id: p.tutor.id, placement_id: p.id, amount_cents: 90_000, commission_percent: 20,
        reference: `TUT-Z${p.id}`, due_on: '2019-04-01',
      })
      return { id, chat: p.tutor.telegram, tap: (chase = 0) => money.requestPrepayment({}, form({ prepaymentId: id, chase })) }
    }
    const later = (id: number) => sql.query(`update prepayments set created_at = now() where id = $1`, [id])

    it('is asked for once', async () => {
      const pre = await raise()
      world.delay = 100
      const results = await twice(pre.tap)
      expect(results.filter((r) => r.ok === 'ZZR Tutor was asked.')).toHaveLength(1)
      expect(results.filter((r) => r.error?.includes('a moment ago'))).toHaveLength(1)
      expect((await pre.tap()).error).toContain('a moment ago')
      expect(toldTo(pre.chat)).toHaveLength(1)
      await later(pre.id)
      const chased = await twice(() => pre.tap(1))
      expect(chased.filter((r) => r.ok === 'ZZR Tutor was reminded.')).toHaveLength(1)
      expect(toldTo(pre.chat)).toHaveLength(2)
    })

    it('says why it was not asked', async () => {
      const pre = await raise()
      payInto.account = ''
      expect((await pre.tap()).error).toContain('Add one in Settings')
      payInto.account = '1000123456789'
      await later(pre.id)
      fails('refuse', pre.chat)
      expect(await pre.tap()).toEqual({
        error: 'Could not reach ZZR Tutor (blocked the bot).', reached: [],
        notReached: [{ name: 'ZZR Tutor', reason: 'blocked the bot' }],
      })
      expect((await row('select notified_at from prepayments where id = $1', [pre.id])).notified_at).toBeNull()
      await sql.query(`update prepayments set status = 'waived' where id = $1`, [pre.id])
      expect((await pre.tap()).error).toContain('Nothing is owed')
    })
  })

  it('refuse a visitor', async () => {
    world.session = null
    for (const action of [money.queueInvoice, money.settleInvoice, money.requestPrepayment]) {
      expect((await action({}, form({ invoiceId: 1, prepaymentId: 1 }))).error).toContain('operator')
    }
  })
})

describe('5. leads, campaigns and workers', () => {
  it('return the new id', async () => {
    const from = phone()
    const lead = await createLead({}, form({ phone: from }))
    expect(await row('select id::int from leads where phone_key(phone) = phone_key($1)', [from])).toEqual({ id: lead.id })
    const campaign = await marketing.createCampaign({}, form({ name: 'ZZR New', startsOn: '2019-01-01', payPerSchool: '150' }))
    expect(await row(`select id::int from campaigns where name = 'ZZR New'`)).toEqual({ id: campaign.id })
  })

  it('a worker can be corrected, and one who is inactive gets no new work', async () => {
    const chat = telegramId()
    const worker = await insert('flyer_workers', { full_name: 'ZZR Old', phone: '+251911000000', invite_token: 'd'.repeat(40) + chat, telegram_id: chat })
    const campaign = await insert('campaigns', { name: 'ZZR Z', starts_on: '2019-01-01', pay_per_school_cents: 100 })
    const school = await insert('schools', { name: 'ZZR Z1' })
    const assign = (id: number) =>
      marketing.assignSchools({}, form({ campaignId: campaign, workerId: worker, plannedOn: '2019-01-02', schoolIds: id }))
    expect((await assign(school)).ok).toBeTruthy()

    const update = (values: Record<string, unknown>) => marketing.updateWorker({}, form({ workerId: worker, ...values }))
    expect((await update({ fullName: 'ZZR Newname', phone: '0911234567' })).ok).toBe('ZZR Newname saved.')
    expect((await update({ phone: '123' })).error).toBeTruthy()
    expect((await update({ active: 0 })).ok).toContain('1 school not sent yet')
    expect(await row('select full_name, phone, active from flyer_workers where id = $1', [worker]))
      .toEqual({ full_name: 'ZZR Newname', phone: '+251911234567', active: false })

    expect((await assign(await insert('schools', { name: 'ZZR Z2' }))).error).toContain('active worker')
    expect((await marketing.sendWork({}, form({ campaignId: campaign, workerId: worker }))).error).toContain('not active')
    expect(toldTo(chat)).toEqual([])
  })
})

describe('6. one shared address', () => {
  const send = async (from: string) =>
    (await websiteRequest(new Request('http://localhost/api/leads', {
      method: 'POST',
      headers: { origin: 'https://misaletutors.netlify.app', 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.50' },
      body: JSON.stringify({ parentName: 'ZZR Web', phone: from, grade: 'Grade 9', area: 'Bole' }),
    }))).status

  it('sends 30 an hour and 100 a day, and one phone 5 a day', async () => {
    await sql.query(`delete from lead_requests where phone_key like '9980%'`)
    for (let i = 0; i < 30; i++) expect(await send(phone())).toBe(200)
    expect(await send(phone())).toBe(429)

    const age = () => sql.query(`update lead_requests set created_at = now() - interval '2 hours' where phone_key like '9980%'`)
    await age()
    const mine = phone()
    for (let i = 0; i < 5; i++) expect(await send(mine)).toBe(200)
    expect(await send(mine)).toBe(429)
    await age()
    await sql.query(
      `insert into lead_requests (phone_key, ip_hash, created_at)
       select '998099999', ip_hash, now() - interval '2 hours' from lead_requests, generate_series(1, 64)
       where phone_key = phone_key($1) and id = (select min(id) from lead_requests where phone_key = phone_key($1))`, [mine])
    expect(await send(phone())).toBe(200)
    expect(await send(phone())).toBe(429)
  })
})

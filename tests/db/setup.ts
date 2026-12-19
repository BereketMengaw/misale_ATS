import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import pg from 'pg'
import { vi } from 'vitest'

/**
 * Tests against a real LOCAL Supabase: `npm run test:db`, with the local
 * values in the environment. They create their own rows and delete only those,
 * so they can share the database with somebody working in it. Nothing reaches
 * Telegram: the bot and fetch are both replaced.
 */
const API = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
export const DATABASE = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
if (!API.startsWith('http://127.0.0.1:')) throw new Error('These tests run on a local Supabase only.')
if (process.env.TELEGRAM_BOT_TOKEN !== '1:FAKE') throw new Error('Set TELEGRAM_BOT_TOKEN=1:FAKE.')

const ME = { id: 1, is_bot: true, first_name: 'T', username: 'testbot' }

type Call = { method: string; payload: Record<string, unknown> }

export const world = {
  /** Who is signed in. Null means nobody, as for the bot and the webhooks. */
  session: null as SupabaseClient | null,
  calls: [] as Call[],
  /**
   * What Telegram does instead of accepting a call. 'refuse' says no, 'lost'
   * takes it and its answer never arrives, 'hang' never answers.
   */
  answer: null as ((method: string, chatId: number) => 'refuse' | 'lost' | 'hang' | undefined) | null,
  /** The app does not know the bot's name yet and has to ask. */
  stranger: false,
  /** Milliseconds each Telegram call takes. */
  delay: 0,
  /** Table whose direct writes take half a second, to hold a race open. */
  slowWrites: null as string | null,
  /** Table whose reads are made to fail. */
  broken: null as string | null,
}

export const toldTo = (telegramId: number) =>
  world.calls.filter((c) => c.method === 'sendMessage' && Number(c.payload.chat_id) === telegramId)
    .map((c) => String(c.payload.text))

vi.mock('react', async (original) => ({ ...(await original<object>()), cache: (f: unknown) => f }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/navigation', () => ({ redirect: () => {} }))
vi.mock('@/lib/supabase/server', () => ({
  supabaseServer: async () =>
    world.session ?? { auth: { getUser: async () => ({ data: { user: null } }) } },
}))
vi.mock('grammy', async (original) => {
  const real = await original<typeof import('grammy')>()
  class Bot extends real.Bot {
    constructor(token: string, config?: { botInfo?: never }) {
      super(token, { botInfo: config?.botInfo ?? (world.stranger ? undefined : (ME as never)) })
      this.api.config.use((async (_prev: unknown, method: string, payload: Record<string, unknown>, signal?: AbortSignal) => {
        world.calls.push({ method, payload })
        const answer = world.answer?.(method, Number(payload?.chat_id))
        if (answer === 'refuse') return { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' }
        if (answer === 'lost') throw new real.HttpError('lost', new Error('socket hang up'))
        if (answer === 'hang') {
          await new Promise((_, no) => signal?.addEventListener('abort', () => no(new real.HttpError('gave up', new Error('aborted')))))
        }
        if (world.delay) await new Promise((r) => setTimeout(r, world.delay))
        return {
          ok: true,
          result:
            method === 'sendMessage' ? { message_id: 1, chat: { id: payload.chat_id }, date: 0 }
            : method === 'getMe' ? ME
            : method === 'getFile' ? { file_id: 'f', file_path: 'photos/x.jpg' }
            : true,
        }
      }) as never)
    }
  }
  return { ...real, Bot }
})

const realFetch = globalThis.fetch
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = input instanceof Request ? input.url : String(input)
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
  if (url.startsWith('https://api.telegram.org/file/')) return new Response(new Uint8Array([0xff, 0xd8, 0xff]))
  if (!url.startsWith('http://127.0.0.1:')) throw new Error('A test tried to leave this computer.')
  if (world.broken && (method === 'GET' || method === 'HEAD') && url.includes(`/rest/v1/${world.broken}?`)) {
    return Response.json({ message: 'broken for the test', code: 'XX000' }, { status: 400 })
  }
  if (world.slowWrites && method === 'POST' && url.includes(`/rest/v1/${world.slowWrites}`)) {
    await new Promise((r) => setTimeout(r, 500))
  }
  return realFetch(input, init)
}) as typeof fetch

const options = { auth: { persistSession: false, autoRefreshToken: false } }
export const db = createClient(API, process.env.SUPABASE_SECRET_KEY!, options)
export const sql = new pg.Pool({ connectionString: DATABASE })

export async function row<T = Record<string, any>>(query: string, values: unknown[] = []): Promise<T> {
  return (await sql.query(query, values)).rows[0] as T
}
export async function insert(table: string, values: Record<string, unknown>): Promise<number> {
  const keys = Object.keys(values)
  const found = await row(
    `insert into ${table} (${keys}) values (${keys.map((_, i) => `$${i + 1}`)}) returning id`,
    Object.values(values),
  )
  return Number(found.id)
}

const PASSWORD = 'local-only-pass'
async function removeUser(email: string) {
  const { data } = await db.auth.admin.listUsers()
  const old = data.users.find((u) => u.email === email)
  if (old) await db.auth.admin.deleteUser(old.id)
}
export async function signIn(email: string, operator: boolean): Promise<{ client: SupabaseClient; id: string }> {
  await removeUser(email)
  const { data, error } = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
  if (error) throw error
  if (operator) await sql.query('insert into operators (id, email) values ($1, $2)', [data.user.id, email])
  const client = createClient(API, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, options)
  const signedIn = await client.auth.signInWithPassword({ email, password: PASSWORD })
  if (signedIn.error) throw signedIn.error
  return { client, id: data.user.id }
}

// --- Rows, all recognisable: area, names, phones and Telegram ids are ours ---

const AREA = 'ZZR-TEST'
let next = Date.now() % 1_000_000
export const telegramId = () => 980_000_000_000 + ++next * 100
export const phone = () => `09980${String(++next).slice(-5).padStart(5, '0')}`

export const newJob = (extra: Record<string, unknown> = {}) =>
  insert('job_posts', {
    subject: 'Maths', grade: 'Grade 5', area: AREA, days_per_week: 3, rate_amount: 4500,
    rate_period: 'per_month', commission_percent: 20, body: 'Maths\nBole', status: 'open', ...extra,
  })
export async function newTutor() {
  const telegram = telegramId()
  const id = await insert('candidates', {
    telegram_id: telegram, chat_id: telegram, full_name: 'ZZR Tutor', phone: '0912345678', status: 'active',
    subjects: ['Maths'], grades: ['5-8'], completeness: 80,
  })
  return { id, telegram }
}
export async function newApplicant(jobId: number, status = 'applied') {
  const tutor = await newTutor()
  return {
    ...tutor,
    applicationId: await insert('applications', { job_post_id: jobId, candidate_id: tutor.id, status }),
  }
}
export const newParent = (extra: Record<string, unknown> = {}) =>
  insert('clients', { full_name: 'ZZR Parent', phone: phone(), ...extra })
export async function newPlacement(extra: Record<string, unknown> = {}) {
  const tutor = await newTutor()
  const clientId = await newParent()
  const jobId = await newJob({ status: 'closed_filled', client_id: clientId })
  const id = await insert('placements', {
    job_post_id: jobId, candidate_id: tutor.id, client_id: clientId, rate_amount: 4500,
    rate_period: 'per_month', commission_percent: 20, status: 'active', ...extra,
  })
  return { id, jobId, clientId, tutor }
}
export const newInvoice = (p: { id: number; clientId: number }, period: string, extra: Record<string, unknown> = {}) =>
  insert('invoices', {
    client_id: p.clientId, placement_id: p.id, period, gross_cents: 450_000, commission_cents: 90_000,
    net_cents: 360_000, commission_percent: 20, reference: `ZZR-${++next}`, due_on: '2019-04-01', ...extra,
  })

export async function clean(): Promise<void> {
  const jobs = `(select id from job_posts where area = '${AREA}')`
  const placements = `(select id from placements where job_post_id in ${jobs})`
  const clients = `(select id from clients where full_name like 'ZZR%')`
  for (const statement of [
    `delete from payouts where placement_id in ${placements}`,
    `delete from outbox where placement_id in ${placements} or client_id in ${clients}`,
    `delete from payments where raw_body like '%ZZR%'`,
    `delete from invoices where placement_id in ${placements}`,
    `delete from prepayments where placement_id in ${placements}`,
    `delete from quit_notices where placement_id in ${placements}`,
    `delete from leads where phone_key(phone) like '9980%'`,
    `delete from lead_requests where phone_key like '9980%'`,
    `delete from flyer_assignments where campaign_id in (select id from campaigns where name like 'ZZR%')`,
    `delete from campaigns where name like 'ZZR%'`,
    `delete from channels where title like 'ZZR%'`,
    `delete from schools where name like 'ZZR%'`,
    `delete from flyer_workers where full_name like 'ZZR%'`,
    `delete from job_posts where area = '${AREA}'`,
    `delete from candidates where full_name like 'ZZR%'`,
    `delete from clients where full_name like 'ZZR%'`,
    ...['message_log', 'conversations', 'bot_sessions', 'bot_answers'].map(
      (t) => `delete from ${t} where telegram_id between 980000000000 and 980999999999
        or chat_id between 980000000000 and 980999999999`),
  ]) await sql.query(statement)
}
export async function cleanUsers(): Promise<void> {
  await removeUser('dbtest-operator@test.local')
  await removeUser('dbtest-stranger@test.local')
}

export function form(values: Record<string, unknown>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(values)) data.append(key, String(value))
  return data
}

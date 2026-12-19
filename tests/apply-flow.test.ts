import { beforeEach, describe, expect, it, vi } from 'vitest'

/** The whole wizard, tap by tap, with the database and Telegram replaced by memory. */
const db = vi.hoisted(() => ({
  session: null as null | { flow: string | null; step: string | null; data: Record<string, unknown> },
  job: null as unknown,
  saved: [] as Record<string, unknown>[],
  applied: [] as number[],
}))
vi.mock('@/lib/bot/session', () => ({
  getSession: async () => structuredClone(db.session),
  // Merges and drops undefined, as the real one does through JSON.
  saveSession: async (_t: number, _c: number, patch: { flow?: string | null; step?: string | null; data?: object }) => {
    const now = db.session ?? { flow: null, step: null, data: {} }
    db.session = JSON.parse(JSON.stringify({
      flow: patch.flow !== undefined ? patch.flow : now.flow,
      step: patch.step !== undefined ? patch.step : now.step,
      data: { ...now.data, ...patch.data },
    }))
  },
}))
vi.mock('@/lib/bot/log', () => ({ logMessage: async () => {} }))
vi.mock('@/lib/bot/jobs', () => ({ getJob: async () => db.job }))
vi.mock('@/lib/talent/service', () => ({ markTalentApplied: async () => {} }))
vi.mock('@/lib/env', () => ({ env: { telegramBotToken: 'x' } }))
vi.mock('@/lib/candidates/store', () => ({
  saveCandidate: async (_t: number, _c: number, draft: Record<string, unknown>) => { db.saved.push(draft); return { id: 5, completeness: 75 } },
  saveDocuments: async () => {}, loadDraft: async () => null,
  applyToJob: async (_c: number, jobId: number) => { db.applied.push(jobId); return 'created' },
  storeCv: async () => 'cv/path', storeDocument: async () => 'doc/path',
}))

import { beginRegistration, handleRegisterCallback, handleRegisterMessage } from '@/lib/bot/flows/register'

const said: string[] = []
const ctx = (message?: object) => ({
  from: { id: 1, first_name: 'Abel', last_name: 'Bekele' }, chat: { id: 1 }, message, callbackQuery: message ? undefined : {},
  reply: async (t: string) => { said.push(t) }, answerCallbackQuery: async () => {},
  editMessageText: async () => {}, editMessageReplyMarkup: async () => {},
  api: { getFile: async () => ({ file_path: 'x' }) },
}) as never
const tap = (field: string, value: string) => handleRegisterCallback(ctx(), field, value)
const step = () => db.session?.step

beforeEach(() => {
  Object.assign(db, { session: null, job: { subject: 'All subjects', grade: 'Grade 9', area: 'Bole' }, saved: [], applied: [] })
  said.length = 0
  vi.stubGlobal('fetch', async () => ({ arrayBuffer: async () => new ArrayBuffer(1) }))
})

async function upToCv() {
  await tap('consent', 'yes'); await tap('name', 'keep')
  await handleRegisterMessage(ctx({ text: '0911234567' }))
  await tap('gender', 'female'); await tap('area', 'Yeka'); await tap('education', 'degree')
}

describe('applying for a job as somebody new', () => {
  it('goes from education to experience to the CV, then documents, then applies', async () => {
    await beginRegistration(ctx(), 7, 3)
    expect(said[0]).toContain('Step 1 of 9')
    await upToCv()
    expect(step()).toBe('experience')
    await tap('experience', '1_2')
    expect(step()).toBe('cv')

    await handleRegisterMessage(ctx({ document: { file_id: 'f', file_name: 'cv.pdf', mime_type: 'application/pdf', file_size: 10 } }))
    expect(step()).toBe('documents')
    expect(db.saved).toHaveLength(0)

    await tap('document', '__done')
    expect(db.saved[0]).toMatchObject({ subjects: ['All subjects'], grades: ['9-10'], area: 'Yeka', cvPath: 'cv/path' })
    expect(db.saved[0].days).toBeUndefined()
    expect(db.applied).toEqual([7])
  })

  it('goes back over the questions it left out', async () => {
    await beginRegistration(ctx(), 7)
    await upToCv()
    await tap('nav', 'back')
    expect(step()).toBe('education')
  })

  it('asks all fourteen without a job, and forgets a job left half way', async () => {
    await beginRegistration(ctx(), 7)
    await beginRegistration(ctx())
    expect(said.at(-1)).toContain('Step 1 of 14')
    expect(db.session?.data.jobId).toBeUndefined()
    await upToCv()
    expect(step()).toBe('subjects')
  })
})

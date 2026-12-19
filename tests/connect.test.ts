import { describe, expect, it } from 'vitest'
import {
  adminConnectLink, adminPayload, isParentPayload, parentConnectLink, parentPayload,
  parseAdminPayload, parseParentPayload,
} from '@/lib/messaging/connect'
import { parseApplyPayload } from '@/lib/jobs/apply-link'
import { parentBotCopy } from '@/lib/messaging/parent-bot'

const token = 'a1b2c3d4'.repeat(6)

describe('the parent connect link', () => {
  it('builds a link a parent can tap once', () => {
    expect(parentConnectLink('misaletutoragentbot', token))
      .toBe(`https://t.me/misaletutoragentbot?start=parent_${token}`)
    expect(parentConnectLink('@misaletutoragentbot', token))
      .toBe(`https://t.me/misaletutoragentbot?start=parent_${token}`)
  })

  it('round-trips', () => {
    for (const t of [token, '0'.repeat(48), 'f'.repeat(48)]) {
      expect(parseParentPayload(parentPayload(t))).toBe(t)
    }
  })

  it('refuses anything it does not recognise', () => {
    for (const bad of ['', 'parent_', 'parent_abc', 'parents_1', 'job_1', undefined, null]) {
      expect(parseParentPayload(bad), String(bad)).toBeNull()
    }
  })

  // A client's id was the link once, so anybody could type one in.
  it('no longer reads a client id, but still knows it was a parent', () => {
    for (const old of ['parent_7', 'parent_999999', `parent_${token}0`, `parent_${token.slice(1)}`]) {
      expect(parseParentPayload(old), old).toBeNull()
      expect(isParentPayload(old), old).toBe(true)
    }
    for (const other of ['job_7_1', adminPayload('x'), 'parents_1', '', undefined, null]) {
      expect(isParentPayload(other), String(other)).toBe(false)
    }
  })

  // The two deep links share one /start handler, so they must never collide.
  it('cannot be confused with a tutor apply link', () => {
    expect(parseApplyPayload('parent_7')).toBeNull()
    expect(parseApplyPayload(parentPayload(token))).toBeNull()
    expect(parseParentPayload('job_7_1')).toBeNull()
  })

  it('fits Telegram\'s 64-character start payload', () => {
    expect(parentPayload(token).length).toBeLessThanOrEqual(64)
  })
})

describe('the operator connect link', () => {
  const uuid = 'cdbcd741-0c25-43db-b8d2-111ad3bc9536'

  it('round-trips the operator uuid', () => {
    expect(parseAdminPayload(adminPayload(uuid))).toBe(uuid)
    expect(adminConnectLink('bot', uuid)).toBe(`https://t.me/bot?start=admin_${uuid}`)
  })

  it('refuses a guessable id — anyone who guessed it would get the operator\'s messages', () => {
    for (const bad of ['admin_1', 'admin_', 'admin', 'admin_notauuid', '']) {
      expect(parseAdminPayload(bad), bad).toBeNull()
    }
  })

  it('fits Telegram\'s payload limit', () => {
    expect(adminPayload(uuid).length).toBeLessThanOrEqual(64)
  })

  it('cannot be confused with the other two deep links', () => {
    expect(parseParentPayload(adminPayload(uuid))).toBeNull()
    expect(parseAdminPayload('parent_1')).toBeNull()
    expect(parseAdminPayload('job_2_1')).toBeNull()
  })
})

describe('what a parent is told', () => {
  it('is Amharic', () => {
    for (const m of [parentBotCopy.connected('ማሪቱ'), parentBotCopy.alreadyConnected, parentBotCopy.notFound]) {
      expect(m).toMatch(/[ሀ-፿]/)
    }
  })

  it('says plainly that nobody reads a reply', () => {
    expect(parentBotCopy.connected('ማሪቱ')).toContain('መልስ መስጠት አያስፈልግም')
    expect(parentBotCopy.nothingToReply).toContain('መልስ አይነበብም')
  })
})

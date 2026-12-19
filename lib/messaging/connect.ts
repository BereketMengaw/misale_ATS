/**
 * The parent's one-time connect link. PURE.
 *
 * A bot cannot message someone who has never started it (docs/01-overview.md),
 * so a parent has to tap once. After that tap everything reaches them
 * automatically and free — and Amharic stops costing 70 characters a segment,
 * because Telegram has no segments.
 *
 *   t.me/<bot>?start=parent_<token>
 *
 * The token is random. It used to be the client's id, and anybody who typed a
 * number received that family's bills. Those links no longer work.
 */

export function parentPayload(token: string): string {
  return `parent_${token}`
}

export function parentConnectLink(botUsername: string, token: string): string {
  return `https://t.me/${botUsername.replace(/^@/, '')}?start=${parentPayload(token)}`
}

/** A parent's link, good or bad. A bad one still gets an answer in Amharic. */
export function isParentPayload(payload: string | undefined | null): boolean {
  return Boolean(payload?.trim().startsWith('parent_'))
}

/** Reads what /start hands back. Null for anything unrecognised. */
export function parseParentPayload(payload: string | undefined | null): string | null {
  if (!payload) return null
  const match = /^parent_([0-9a-f]{48})$/.exec(payload.trim())
  return match ? match[1] : null
}

/**
 * The operator's own connect link.
 *
 * The dashboard is used on a laptop, but messages are sent from a phone. Once
 * the operator has tapped this, any message can be pushed to their own Telegram
 * in one click and copied there — no retyping between devices.
 *
 * The payload is the operator's uuid rather than a guessable id: anyone who
 * could guess it would start receiving the operator's messages.
 */
export function adminPayload(operatorId: string): string {
  return `admin_${operatorId}`
}

export function adminConnectLink(botUsername: string, operatorId: string): string {
  return `https://t.me/${botUsername.replace(/^@/, '')}?start=${adminPayload(operatorId)}`
}

export function parseAdminPayload(payload: string | undefined | null): string | null {
  if (!payload) return null
  const match = /^admin_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i
    .exec(payload.trim())
  return match ? match[1].toLowerCase() : null
}

/**
 * A flyer worker's one-time link, shared by the operator.
 *
 * The token is random rather than the worker's id: whoever opens the link is
 * who gets the work and the pay, so it must not be possible to guess one.
 */
export function flyerPayload(token: string): string {
  return `flyer_${token}`
}

export function flyerConnectLink(botUsername: string, token: string): string {
  return `https://t.me/${botUsername.replace(/^@/, '')}?start=${flyerPayload(token)}`
}

export function parseFlyerPayload(payload: string | undefined | null): string | null {
  if (!payload) return null
  const match = /^flyer_([0-9a-f]{48})$/.exec(payload.trim())
  return match ? match[1] : null
}

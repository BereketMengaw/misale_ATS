import { createHmac } from 'node:crypto'
import { isIP } from 'node:net'

/**
 * Who sent a website request, as something that can be counted and not read.
 *
 * Keyed with a secret, because there are few enough addresses to hash them all
 * and look one up. Null when the platform did not say.
 */
export function senderHash(forwardedFor: string | null, secret: string): string | null {
  // Vercel writes this header itself, so the first address is the real one.
  const network = networkOf(forwardedFor?.split(',')[0].trim() ?? '')
  return network && createHmac('sha256', `lead-sender:${secret}`).update(network).digest('hex')
}

/** One IPv6 customer holds a whole /64, so each address in it is the same sender. */
function networkOf(ip: string): string | null {
  const plain = ip.replace(/^::ffff:(?=\d+\.)/i, '')
  if (isIP(plain) === 4) return plain
  if (isIP(plain) !== 6) return null

  const [head, tail] = plain.toLowerCase().split('%')[0].split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const gap = tail === undefined ? [] : Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0')
  return [...left, ...gap, ...right].slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')
}

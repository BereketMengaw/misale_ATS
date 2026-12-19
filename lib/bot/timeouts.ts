import type { Api } from 'grammy'

/** Asked while a page loads. The page is worth more than the answer. */
const READ_MS = 2_000
const SEND_MS = 10_000

const READS = new Set(['getMe', 'getWebhookInfo'])
/** A file takes as long as it takes. */
const UPLOADS = /^(send|edit|set).*(Photo|Document|Video|Audio|Voice|Animation|Media|MediaGroup|Sticker|VideoNote)$/

/** grammY waits 500 seconds by default, which is a page that never loads. */
export function addTimeouts(api: Api): void {
  api.config.use((prev, method, payload, signal) => {
    if (signal || UPLOADS.test(method)) return prev(method, payload, signal)
    const limit = AbortSignal.timeout(READS.has(method) ? READ_MS : SEND_MS)
    return prev(method, payload, limit as unknown as typeof signal)
  })
}

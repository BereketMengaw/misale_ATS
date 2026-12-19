import { cache } from 'react'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { supabaseServer } from '@/lib/supabase/server'

/**
 * Who is asking, if they are allowed to.
 *
 * Middleware only checks that somebody is signed in. The operators table is the
 * allowlist, and the secret-key client ignores row-level security, so anything
 * that uses it on a person's behalf has to check here first.
 */
export const currentOperator = cache(async function currentOperator(): Promise<string | null> {
  const supabase = await supabaseServer()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data } = await supabaseAdmin()
    .from('operators').select('id').eq('id', user.id).maybeSingle()
    .throwOnError()
  return data?.id ?? null
})

/** What an action returns to somebody who is not one. */
export const NOT_OPERATOR = { error: 'Only an operator can do this. Sign in again.' }

/**
 * For pages and loaders, which have nowhere to return an error to. A page can
 * await it on its first line: the answer is kept for the request, so the loaders
 * under it ask again for free. Never call it from the bot, a webhook or the
 * website form. Nobody is signed in there.
 */
export async function requireOperator(): Promise<string> {
  const id = await currentOperator()
  if (!id) throw new Error('Not an operator.')
  return id
}

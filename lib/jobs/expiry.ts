import { supabaseAdmin } from '@/lib/supabase/admin'

/** When a job opened or extended now stops taking applications. */
export async function newExpiry(): Promise<string> {
  const { data } = await supabaseAdmin()
    .from('settings').select('value').eq('key', 'post_expiry_days').maybeSingle()
    .throwOnError()
  const days = Number(data?.value)
  return new Date(Date.now() + (days > 0 ? days : 30) * 86_400_000).toISOString()
}

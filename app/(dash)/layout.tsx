import Link from '@/components/link'
import { redirect } from 'next/navigation'
import { supabaseServer } from '@/lib/supabase/server'
import { signOut } from '@/app/login/actions'
import { todayCount } from '@/lib/dashboard/today'
import { LoadError } from '@/components/ui'
import { ResultsProvider } from '@/components/results'
import { BottomNav, TopNav } from './nav'

export default async function DashLayout({ children }: { children: React.ReactNode }) {
  const supabase = await supabaseServer()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  // Being an auth user is not enough — the operators table is the allowlist.
  const { data: operator, error } = await supabase
    .from('operators')
    .select('email, full_name')
    .eq('id', user.id)
    .maybeSingle()

  const waiting = operator ? await todayCount().catch(() => 0) : 0

  const name = operator?.full_name ?? operator?.email ?? user.email

  return (
    <div className="min-h-screen">
      <header className="bg-ink text-paper print:hidden">
        <div className="mx-auto flex min-h-14 max-w-[1168px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link
              href="/dashboard"
              className="flex min-h-11 items-center font-display text-xl font-bold tracking-tight focus-visible:outline-paper"
            >
              Misale
            </Link>
            {operator && <TopNav waiting={waiting} />}
          </div>
          <div className={operator ? 'hidden lg:block' : ''}>
            <Account name={name} dark />
          </div>
        </div>
      </header>

      <main className="px-4 pb-28 pt-5 sm:px-6 lg:pb-12 lg:pt-8">
        {operator ? (
          <ResultsProvider>{children}</ResultsProvider>
        ) : error ? (
          <div className="mx-auto max-w-[900px]"><LoadError what="your account" /></div>
        ) : (
          <div className="mx-auto max-w-[900px] rounded-md border border-amber-300 bg-amber-50 p-4 text-sm">
            <p className="font-semibold">This account is not an operator.</p>
            <p className="mt-1 break-words text-neutral-600">
              Add a row to <code>operators</code> with this user&rsquo;s id ({user.id}) to grant
              access.
            </p>
          </div>
        )}
      </main>

      {operator && <BottomNav waiting={waiting} account={<Account name={name} />} />}
    </div>
  )
}

function Account({ name, dark = false }: { name: string | undefined; dark?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-4 text-sm ${dark ? 'text-neutral-200' : 'text-neutral-600'}`}>
      <span className="truncate">{name}</span>
      <form action={signOut}>
        <button
          className={`min-h-11 whitespace-nowrap underline underline-offset-4 ${dark ? 'hover:text-white focus-visible:outline-paper' : 'hover:text-ink'}`}
        >
          Sign out
        </button>
      </form>
    </div>
  )
}

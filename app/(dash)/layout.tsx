import Link from '@/components/link'
import { redirect } from 'next/navigation'
import { supabaseServer } from '@/lib/supabase/server'
import { signOut } from '@/app/login/actions'
import { todayCount } from '@/lib/dashboard/today'
import { LoadError } from '@/components/ui'
import { ResultsProvider } from '@/components/results'
import { Icon } from '@/components/icon'
import { BottomNav, SideNav } from './nav'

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

  // The columns only exist for an operator; anyone else has nowhere to go.
  const beside = operator ? 'lg:pl-60 print:pl-0' : ''

  return (
    <div className="min-h-screen">
      {operator && (
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-neutral-200 bg-white lg:flex print:hidden">
          <div className="flex h-[4.5rem] shrink-0 items-center border-b border-neutral-200 px-5"><Brand /></div>
          <SideNav
            waiting={waiting}
            signOut={
              <form action={signOut}>
                <button className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm font-semibold text-neutral-700 transition-colors hover:bg-green-50 hover:text-ink">
                  <Icon name="signout" /> Sign out
                </button>
              </form>
            }
          />
        </aside>
      )}

      <header className={`border-b border-neutral-200 bg-white print:hidden ${beside}`}>
        <div className="flex min-h-14 items-center justify-between gap-4 px-4 sm:px-6 lg:h-[4.5rem] lg:px-8">
          <div className={operator ? 'lg:hidden' : ''}><Brand /></div>
          {operator && <p className="hidden text-xl font-bold lg:block">Hello, {firstName(name)}</p>}
          {operator ? (
            <div className="flex items-center gap-4">
              <Link
                href="/dashboard"
                className="relative flex size-11 items-center justify-center rounded-full text-neutral-700 hover:bg-green-50"
              >
                <Icon name="bell" size={22} />
                {waiting > 0 && <span className="absolute right-2.5 top-2.5 size-2.5 rounded-full bg-red-600 ring-2 ring-white" />}
                <span className="sr-only">{waiting > 0 ? `${waiting} things need you. Open Today` : 'Nothing is waiting. Open Today'}</span>
              </Link>
              <div className="hidden items-center gap-3 lg:flex">
                <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-full bg-green-100 font-bold text-green-800">
                  {firstName(name).charAt(0).toUpperCase()}
                </span>
                <span className="max-w-[14rem] truncate text-sm font-semibold">{name}</span>
              </div>
            </div>
          ) : (
            <Account name={name} />
          )}
        </div>
      </header>

      <main className={`print:p-0 ${beside}`}>
        <div className="px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-7">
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
        </div>
      </main>

      {operator && <BottomNav waiting={waiting} account={<Account name={name} />} />}
    </div>
  )
}

function Brand() {
  return (
    <Link href="/dashboard" className="flex min-h-11 items-center gap-2 text-xl font-bold tracking-tight">
      <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-full bg-brand text-lg text-white">M</span>
      Misale
    </Link>
  )
}

/** "Bella" from "Bella Chao" or from an email address, which is what there is until a name is set. */
function firstName(name: string | undefined): string {
  return name?.split('@')[0].trim().split(/\s+/)[0] || 'there'
}

function Account({ name }: { name: string | undefined }) {
  return (
    <div className="flex items-center justify-between gap-4 text-sm text-neutral-600">
      <span className="truncate">{name}</span>
      <form action={signOut}>
        <button className="min-h-11 whitespace-nowrap underline underline-offset-4 hover:text-ink">Sign out</button>
      </form>
    </div>
  )
}

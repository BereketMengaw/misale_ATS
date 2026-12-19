import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * A Suspense boundary around a dashboard page leaves buttons on "Saving…"
 * after the work is done: the React bundled with Next 15.5 can lose its
 * wake-up there. A loading.tsx is a Suspense boundary too.
 *
 * Before removing this test, check the buttons in a production build.
 */
const root = join(process.cwd(), 'app/(dash)')
const files = [root, join(process.cwd(), 'components')].flatMap((dir) =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx')).map((f) => join(dir, f)),
)

/** Comments may name it; code may not use it. */
function usesSuspense(source: string): boolean {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  return /\bSuspense\b/.test(code)
}

describe('dashboard pages', () => {
  it('finds the dashboard files', () => {
    expect(files.length).toBeGreaterThan(50)
  })
  it('have no loading.tsx', () => {
    expect(files.filter((f) => /[\\/]loading\.tsx$/.test(f))).toEqual([])
  })
  it('have no Suspense boundary', () => {
    expect(files.filter((f) => usesSuspense(readFileSync(f, 'utf8')))).toEqual([])
  })
  it('tells a real boundary from a comment about one', () => {
    expect(usesSuspense("import { Suspense } from 'react'")).toBe(true)
    expect(usesSuspense('return <React.Suspense fallback={null}>{children}</React.Suspense>')).toBe(true)
    expect(usesSuspense('/**\n * never <Suspense> here\n */\nexport const a = 1')).toBe(false)
    expect(usesSuspense('  // no <Suspense>\nexport const a = 1')).toBe(false)
  })
})

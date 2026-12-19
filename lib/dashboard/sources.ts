/**
 * Reads several things that do not depend on each other. One that fails says so
 * in plain words and leaves the rest alone. PURE.
 */
export function collectSources() {
  const problems: string[] = []

  async function load<T>(what: string, read: () => Promise<T>, fallback: T): Promise<T> {
    try {
      return await read()
    } catch (err) {
      console.error(`could not load ${what}:`, err instanceof Error ? err.message : err)
      problems.push(`Could not load ${what}.`)
      return fallback
    }
  }

  return { problems, load }
}

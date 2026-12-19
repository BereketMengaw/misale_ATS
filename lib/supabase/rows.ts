type Page = PromiseLike<{ data: unknown; error: { message: string } | null }>

const SIZE = 1000

/**
 * Every row, not the first thousand. PostgREST stops at 1,000 without saying
 * so, and a total that quietly leaves rows out is a wrong amount of money.
 * The query must have a stable order.
 */
export async function allRows<T>(query: (from: number, to: number) => Page): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += SIZE) {
    const { data, error } = await query(from, from + SIZE - 1)
    if (error) throw new Error(error.message)
    const page = (data ?? []) as T[]
    rows.push(...page)
    if (page.length < SIZE) return rows
  }
}

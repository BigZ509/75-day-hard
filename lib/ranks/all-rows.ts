/** The API returns at most this many rows per request (supabase/config.jsonc, max_rows) and doesn't say when it cut some off. */
export const PAGE_ROWS = 1000

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>

/** Reads every row, page by page. `page` must sort by a unique key, or rows could repeat or go missing between pages. */
export async function allRows<T>(what: string, page: (from: number, to: number) => Page<T>): Promise<T[]> {
  const rows: T[] = []
  while (true) {
    const { data, error } = await page(rows.length, rows.length + PAGE_ROWS - 1)
    if (error) throw new Error(`${what}: ${error.message}`) // a failed read must never look like zero progress
    rows.push(...(data ?? []))
    if ((data ?? []).length < PAGE_ROWS) return rows
  }
}

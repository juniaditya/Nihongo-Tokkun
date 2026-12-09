/**
 * PostgREST (Supabase) returns at most `max-rows` rows per request (1000 by
 * default) and silently truncates the rest. Use this for any read whose row
 * count can grow past that: it requests consecutive `.range(from, to)` pages
 * until a short page arrives.
 *
 * The query passed in MUST have a deterministic order (end it with a unique
 * column such as `.order('id')`), otherwise rows can repeat or go missing
 * between pages.
 */
export const PAGE_SIZE = 1000;

export type PageResult<T> = { data: T[] | null; error: { message: string } | null };

export async function fetchAllPages<T>(
  page: (from: number, to: number) => PromiseLike<PageResult<T>>,
  pageSize = PAGE_SIZE,
): Promise<PageResult<T>> {
  const all: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await page(from, from + pageSize - 1);
    if (error) return { data: null, error };
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < pageSize) return { data: all, error: null };
  }
}

/** Concurrent requests per batch of `.in()` chunks: fast, without flooding PostgREST. */
export const CHUNK_CONCURRENCY = 6;

/**
 * Runs `fn` over `items` with at most `limit` calls in flight.
 * Results keep the input order (like Promise.all). Rejects on the first failure.
 */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  };
  const workers = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker);
  await Promise.all(workers);
  return results;
}

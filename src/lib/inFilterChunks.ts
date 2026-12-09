/**
 * Split values for a PostgREST `.in(column, values)` filter into request-sized groups.
 *
 * Supabase's gateway echoes the request URL in its response headers, so a long
 * `in.(...)` list can push the response headers past Node fetch's (undici) 16 KB
 * limit and fail with `TypeError: fetch failed` (UND_ERR_HEADERS_OVERFLOW).
 * Source ids such as `Kotoba_独特な_どくとくな:arti` are 3x longer once
 * percent-encoded, so counting items alone is not enough: groups are also capped
 * by their encoded length.
 */
export const IN_FILTER_MAX_ITEMS = 100;
export const IN_FILTER_MAX_ENCODED_CHARS = 3000;

export function inFilterChunks<T extends string>(
  values: readonly T[],
  maxItems = IN_FILTER_MAX_ITEMS,
  maxEncodedChars = IN_FILTER_MAX_ENCODED_CHARS,
): T[][] {
  const out: T[][] = [];
  let group: T[] = [];
  let groupChars = 0;
  for (const value of values) {
    // `"value",` as PostgREST receives it, percent-encoded.
    const cost = encodeURIComponent(`"${value}",`).length;
    if (group.length && (group.length >= maxItems || groupChars + cost > maxEncodedChars)) {
      out.push(group);
      group = [];
      groupChars = 0;
    }
    group.push(value);
    groupChars += cost;
  }
  if (group.length) out.push(group);
  return out;
}

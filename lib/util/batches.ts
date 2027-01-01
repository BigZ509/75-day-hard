/** Splits a list so ids fit in one request: long `in (...)` filters exceed the URL limit, and one function takes 50. */
export function batches<T>(items: T[], size = 50): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size))
}

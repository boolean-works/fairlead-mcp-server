/** Requests per address per minute, in memory, so per serverless instance. */
const hits = new Map<string, { n: number; reset: number }>()
export function overLimit(key: string, max = 90, windowMs = 60_000): boolean {
  const now = Date.now()
  const e = hits.get(key)
  if (!e || e.reset < now) {
    hits.set(key, { n: 1, reset: now + windowMs })
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k)
    return false
  }
  return ++e.n > max
}

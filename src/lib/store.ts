import "server-only"
import { getCache } from "@vercel/functions"

/**
 * Where bookings and pending confirmations live, per namespace (one per demo
 * key, plus "live" for real keys). By default this is Vercel's Runtime Cache
 * (shared by the deployment's instances in a region, entries expire; an
 * in-memory cache when run locally). Set UPSTASH_REDIS_REST_URL and
 * UPSTASH_REDIS_REST_TOKEN for durable storage.
 */
export interface Booking {
  reference: string
  slot_id: string
  service_id: string
  practitioner_id: string
  date: string
  start: string
  end: string
  price_pence: number
  patient: { name: string; email: string; phone: string | null }
  notes: string | null
  status: "confirmed" | "cancelled"
  created_at: string
  cancelled_at: string | null
  cancellation_fee_pence: number | null
}

export type PendingAction =
  | { kind: "create"; slot_id: string; patient: Booking["patient"]; notes: string | null }
  | { kind: "cancel"; reference: string; fee_pence: number }

export interface Store {
  bookings(ns: string): Promise<Booking[]>
  saveBookings(ns: string, bookings: Booking[]): Promise<void>
  putPending(ns: string, code: string, action: PendingAction, ttlSeconds: number): Promise<void>
  /** Returns the action once; a second call gets null. */
  takePending(ns: string, code: string): Promise<PendingAction | null>
}

const DAY = 24 * 3600

/**
 * Bookings are never deleted and a cancellation is final, so two lists can
 * always be merged safely: union by reference, and cancelled wins.
 */
export function mergeBookings(a: Booking[], b: Booking[]): Booking[] {
  const out = new Map<string, Booking>()
  for (const x of [...a, ...b]) {
    const prev = out.get(x.reference)
    out.set(x.reference, prev && prev.status === "cancelled" && x.status !== "cancelled" ? prev : x)
  }
  return [...out.values()].sort((x, y) => x.created_at.localeCompare(y.created_at))
}

/**
 * Vercel's Runtime Cache is fast but not a database: a read that lands on
 * another instance within a few hundred milliseconds of a write can miss it.
 * So this store remembers its own recent writes, merges on every read and
 * write, and callers retry lookups that should succeed (see bookings.ts).
 */
const RECENT_MS = 120_000
class CacheStore implements Store {
  private cache = getCache({ namespace: "fairlead" })
  private recent = new Map<string, { at: number; list: Booking[] }>()
  private mine(ns: string) {
    const r = this.recent.get(ns)
    if (!r) return []
    if (Date.now() - r.at > RECENT_MS) {
      this.recent.delete(ns)
      return []
    }
    return r.list
  }
  async bookings(ns: string) {
    const stored = ((await this.cache.get(`b:${ns}`)) as Booking[] | null) ?? []
    return mergeBookings(stored, this.mine(ns))
  }
  async saveBookings(ns: string, bookings: Booking[]) {
    const merged = mergeBookings(await this.bookings(ns), bookings)
    this.recent.set(ns, { at: Date.now(), list: merged })
    if (this.recent.size > 500) for (const [k, v] of this.recent) if (Date.now() - v.at > RECENT_MS) this.recent.delete(k)
    await this.cache.set(`b:${ns}`, merged, { ttl: ns === "live" ? 30 * DAY : DAY, name: "bookings" })
  }
  async putPending(ns: string, code: string, action: PendingAction, ttlSeconds: number) {
    await this.cache.set(`p:${ns}:${code}`, action, { ttl: ttlSeconds, name: "pending confirmation" })
  }
  async takePending(ns: string, code: string) {
    const key = `p:${ns}:${code}`
    const action = (await this.cache.get(key)) as PendingAction | null
    if (action) await this.cache.delete(key)
    return action
  }
}

/** Upstash Redis over its REST API. Not exercised by this deployment (no account); same contract as above. */
class UpstashStore implements Store {
  constructor(private url: string, private token: string) {}
  private async cmd(...args: (string | number)[]): Promise<unknown> {
    const res = await fetch(this.url, { method: "POST", headers: { authorization: `Bearer ${this.token}` }, body: JSON.stringify(args), signal: AbortSignal.timeout(5000) })
    if (!res.ok) throw new Error(`Upstash returned ${res.status}`)
    return ((await res.json()) as { result: unknown }).result
  }
  async bookings(ns: string) {
    const raw = (await this.cmd("GET", `fairlead:b:${ns}`)) as string | null
    return raw ? (JSON.parse(raw) as Booking[]) : []
  }
  async saveBookings(ns: string, bookings: Booking[]) {
    await this.cmd("SET", `fairlead:b:${ns}`, JSON.stringify(bookings), "EX", ns === "live" ? 365 * DAY : DAY)
  }
  async putPending(ns: string, code: string, action: PendingAction, ttlSeconds: number) {
    await this.cmd("SET", `fairlead:p:${ns}:${code}`, JSON.stringify(action), "EX", ttlSeconds)
  }
  async takePending(ns: string, code: string) {
    const raw = (await this.cmd("GETDEL", `fairlead:p:${ns}:${code}`)) as string | null
    return raw ? (JSON.parse(raw) as PendingAction) : null
  }
}

let store: Store | null = null
export function getStore(): Store {
  if (!store) {
    const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token } = process.env
    store = url && token ? new UpstashStore(url, token) : new CacheStore()
  }
  return store
}

export const storeKind = () => (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN ? "upstash" : "runtime-cache")

import { randomInt } from "node:crypto"
import type { Booking, PendingAction, Store } from "../store"
import { CLINIC, money, practitionerById, serviceById } from "./data"
import { findSlots, parseSlotId, unavailableReason, type Busy, type SlotQuery } from "./schedule"
import { londonToInstant, prettyDate, toHHMM, toMinutes } from "./time"

/**
 * Everything the tools do, without the protocol. Writes are two steps: a
 * propose call returns a summary and a short confirmation code, and only
 * confirm() changes anything — so an assistant has to show the person what
 * will happen before it happens.
 */
export interface Ctx {
  store: Store
  /** null when the caller has no key: read-only. */
  ns: string | null
  now: Date
  /** Pause between read retries; tests pass a fake. */
  wait?: (ms: number) => Promise<void>
}

/**
 * The default store can briefly miss a write made by another instance, so a
 * lookup that finds nothing tries again, about 1.5 seconds in all, before it
 * says no.
 */
const RETRIES_MS = [250, 500, 750]
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
async function readUntil(ctx: Ctx, found: (b: Booking[]) => boolean): Promise<Booking[]> {
  const wait = ctx.wait ?? sleep
  let list = await ctx.store.bookings(ctx.ns!)
  for (const ms of RETRIES_MS) {
    if (found(list)) break
    await wait(ms)
    list = await ctx.store.bookings(ctx.ns!)
  }
  return list
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string }
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
const code = (prefix: string, n = 6) => prefix + Array.from({ length: n }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")
export const CONFIRM_TTL_MINUTES = 10
const MAX_BOOKINGS = 40

const busyFrom = (bookings: Booking[]): Busy[] =>
  bookings.filter((b) => b.status === "confirmed").map((b) => ({ practitionerId: b.practitioner_id, date: b.date, start: toMinutes(b.start), end: toMinutes(b.end) }))

export async function slots(ctx: Ctx, q: SlotQuery) {
  const extra = ctx.ns ? busyFrom(await ctx.store.bookings(ctx.ns)) : []
  return findSlots(q, extra, ctx.now)
}

export interface PatientInput {
  patient_name: string
  patient_email: string
  patient_phone?: string
  notes?: string
}

export interface Proposal {
  confirmation_code: string
  expires_in_minutes: number
  summary: string
  details: Record<string, string>
}

function describe(slotIdValue: string) {
  const parsed = parseSlotId(slotIdValue)
  if (!parsed) return null
  const { practitioner, service, date, start } = parsed
  return {
    parsed,
    text: `${service.name} with ${practitioner.name} on ${prettyDate(date)} at ${toHHMM(start)}–${toHHMM(start + service.minutes)}, ${money(service.pricePence)}`,
  }
}

export async function proposeBooking(ctx: Ctx, slotIdValue: string, input: PatientInput): Promise<Result<Proposal>> {
  if (!ctx.ns) return fail("Booking needs an API key. Without one this server is read-only.")
  const d = describe(slotIdValue)
  if (!d) return fail("That slot_id isn't valid. Take one from find_slots.")
  const { practitioner, service, date, start } = d.parsed
  const bookings = await ctx.store.bookings(ctx.ns)
  if (bookings.filter((b) => b.status === "confirmed").length >= MAX_BOOKINGS) return fail(`This demo key already holds ${MAX_BOOKINGS} bookings. Use a new key.`)
  const why = unavailableReason(practitioner, service, date, start, busyFrom(bookings), ctx.now)
  if (why) return fail(`${why} Call find_slots again for current times.`)
  const action: PendingAction = {
    kind: "create",
    slot_id: slotIdValue,
    patient: { name: input.patient_name.trim(), email: input.patient_email.trim().toLowerCase(), phone: input.patient_phone?.trim() || null },
    notes: input.notes?.trim() || null,
  }
  const c = code("C-")
  await ctx.store.putPending(ctx.ns, c, action, CONFIRM_TTL_MINUTES * 60)
  return {
    ok: true,
    value: {
      confirmation_code: c,
      expires_in_minutes: CONFIRM_TTL_MINUTES,
      summary: `Not booked yet. ${d.text}, for ${action.patient.name} (${action.patient.email}). Show this to the person and call confirm with ${c} only if they agree.`,
      details: { service: service.name, practitioner: practitioner.name, date, start: toHHMM(start), end: toHHMM(start + service.minutes), price: money(service.pricePence), patient: action.patient.name, email: action.patient.email },
    },
  }
}

export async function proposeCancellation(ctx: Ctx, reference: string, email: string): Promise<Result<Proposal>> {
  if (!ctx.ns) return fail("Cancelling needs an API key. Without one this server is read-only.")
  const b = await findOwn(ctx, reference, email)
  if (!b) return fail("No booking with that reference and email. Check both, or use get_booking.")
  if (b.status === "cancelled") return fail(`${b.reference} is already cancelled.`)
  const startsAt = londonToInstant(b.date, b.start).getTime()
  if (startsAt <= ctx.now.getTime()) return fail(`${b.reference} has already started or taken place, so it can't be cancelled.`)
  const late = startsAt - ctx.now.getTime() < CLINIC.policies.freeCancellationHours * 3600_000
  const fee = late ? Math.round(b.price_pence * CLINIC.policies.lateCancellationShare) : 0
  const c = code("X-")
  await ctx.store.putPending(ctx.ns, c, { kind: "cancel", reference: b.reference, fee_pence: fee }, CONFIRM_TTL_MINUTES * 60)
  const service = serviceById(b.service_id)?.name ?? b.service_id
  const what = `${service} on ${prettyDate(b.date)} at ${b.start}`
  return {
    ok: true,
    value: {
      confirmation_code: c,
      expires_in_minutes: CONFIRM_TTL_MINUTES,
      summary: late
        ? `Not cancelled yet. ${what} is less than ${CLINIC.policies.freeCancellationHours} hours away, so cancelling costs ${money(fee)}. Tell the person and call confirm with ${c} only if they agree.`
        : `Not cancelled yet. ${what} can be cancelled at no charge. Call confirm with ${c} if the person agrees.`,
      details: { reference: b.reference, appointment: what, fee: money(fee) },
    },
  }
}

export type Confirmed = { action: "booked" | "cancelled"; booking: PublicBooking; message: string }

export async function confirm(ctx: Ctx, confirmationCode: string): Promise<Result<Confirmed>> {
  if (!ctx.ns) return fail("Confirming needs an API key.")
  const action = await ctx.store.takePending(ctx.ns, confirmationCode.trim().toUpperCase())
  if (!action) return fail(`No pending action for ${confirmationCode}. Codes work once and expire after ${CONFIRM_TTL_MINUTES} minutes; propose again.`)
  const bookings = await ctx.store.bookings(ctx.ns)

  if (action.kind === "create") {
    const parsed = parseSlotId(action.slot_id)
    if (!parsed) return fail("That slot is no longer valid.")
    const { practitioner, service, date, start } = parsed
    const why = unavailableReason(practitioner, service, date, start, busyFrom(bookings), ctx.now)
    if (why) return fail(`${why} Nothing was booked. Call find_slots and propose a new time.`)
    let reference = code("TB-")
    while (bookings.some((b) => b.reference === reference)) reference = code("TB-")
    const booking: Booking = {
      reference, slot_id: action.slot_id, service_id: service.id, practitioner_id: practitioner.id, date,
      start: toHHMM(start), end: toHHMM(start + service.minutes), price_pence: service.pricePence,
      patient: action.patient, notes: action.notes, status: "confirmed", created_at: ctx.now.toISOString(), cancelled_at: null, cancellation_fee_pence: null,
    }
    await ctx.store.saveBookings(ctx.ns, [...bookings, booking])
    return { ok: true, value: { action: "booked", booking: publicBooking(booking), message: `Booked. Reference ${reference}: ${service.name} with ${practitioner.name} on ${prettyDate(date)} at ${booking.start}.` } }
  }

  const all = bookings.some((x) => x.reference === action.reference) ? bookings : await readUntil(ctx, (l) => l.some((x) => x.reference === action.reference))
  const b = all.find((x) => x.reference === action.reference)
  if (!b) return fail("That booking no longer exists.")
  if (b.status === "cancelled") return { ok: true, value: { action: "cancelled", booking: publicBooking(b), message: `${b.reference} was already cancelled.` } }
  const updated: Booking = { ...b, status: "cancelled", cancelled_at: ctx.now.toISOString(), cancellation_fee_pence: action.fee_pence }
  await ctx.store.saveBookings(ctx.ns, all.map((x) => (x.reference === b.reference ? updated : x)))
  return { ok: true, value: { action: "cancelled", booking: publicBooking(updated), message: action.fee_pence ? `Cancelled ${b.reference}. A late-cancellation fee of ${money(action.fee_pence)} applies.` : `Cancelled ${b.reference} at no charge.` } }
}

async function findOwn(ctx: Ctx, reference: string, email: string) {
  if (!ctx.ns) return null
  const ref = reference.trim().toUpperCase()
  const e = email.trim().toLowerCase()
  const match = (b: Booking) => b.reference === ref && b.patient.email === e
  return (await readUntil(ctx, (l) => l.some(match))).find(match) ?? null
}

export async function getBooking(ctx: Ctx, reference: string, email: string): Promise<Result<PublicBooking>> {
  if (!ctx.ns) return fail("Looking up a booking needs an API key.")
  const b = await findOwn(ctx, reference, email)
  return b ? { ok: true, value: publicBooking(b) } : fail("No booking with that reference and email.")
}

export interface PublicBooking {
  reference: string
  status: "confirmed" | "cancelled"
  service: string
  practitioner: string
  date: string
  start: string
  end: string
  price: string
  patient_name: string
  cancellation_fee: string | null
}

export function publicBooking(b: Booking): PublicBooking {
  return {
    reference: b.reference, status: b.status,
    service: serviceById(b.service_id)?.name ?? b.service_id,
    practitioner: practitionerById(b.practitioner_id)?.name ?? b.practitioner_id,
    date: b.date, start: b.start, end: b.end, price: money(b.price_pence), patient_name: b.patient.name,
    cancellation_fee: b.cancellation_fee_pence === null ? null : money(b.cancellation_fee_pence),
  }
}

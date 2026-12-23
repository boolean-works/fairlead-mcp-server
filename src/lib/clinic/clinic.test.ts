import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { mergeBookings, type Booking, type PendingAction, type Store } from "../store"
import { confirm, getBooking, proposeBooking, proposeCancellation, slots, type Ctx } from "./bookings"
import { existingDiary, findSlots, parseSlotId, slotId, unavailableReason } from "./schedule"
import { addDays, bankHolidays, londonDate, londonToInstant, prettyDate, weekday } from "./time"
import { practitionerById, serviceById } from "./data"

/** Monday 4 January 2027, 09:00 in London (GMT). */
const NOW = new Date("2027-01-04T09:00:00Z")

class MemoryStore implements Store {
  b = new Map<string, Booking[]>()
  p = new Map<string, PendingAction>()
  async bookings(ns: string) { return structuredClone(this.b.get(ns) ?? []) }
  async saveBookings(ns: string, bookings: Booking[]) { this.b.set(ns, structuredClone(bookings)) }
  async putPending(ns: string, code: string, action: PendingAction) { this.p.set(`${ns}:${code}`, action) }
  async takePending(ns: string, code: string) { const a = this.p.get(`${ns}:${code}`) ?? null; this.p.delete(`${ns}:${code}`); return a }
}
/** Like another server instance: the first reads after a write still return the old list. */
class LaggyStore extends MemoryStore {
  stale = 0
  old: Booking[] = []
  override async bookings(ns: string) {
    if (this.stale > 0) { this.stale--; return structuredClone(this.old) }
    return super.bookings(ns)
  }
  override async saveBookings(ns: string, bookings: Booking[]) {
    this.old = await super.bookings(ns)
    await super.saveBookings(ns, bookings)
    this.stale = 2
  }
}
const noWait = async () => {}
const ctx = (over: Partial<Ctx> = {}): Ctx => ({ store: new MemoryStore(), ns: "demo:test", now: NOW, wait: noWait, ...over })
const patient = { patient_name: "Sam Carter", patient_email: "Sam.Carter@example.com" }

describe("London time", () => {
  it("handles GMT and BST", () => {
    assert.equal(londonToInstant("2027-01-04", "09:00").toISOString(), "2027-01-04T09:00:00.000Z")
    assert.equal(londonToInstant("2027-07-05", "09:00").toISOString(), "2027-07-05T08:00:00.000Z")
    assert.equal(londonDate(new Date("2027-07-05T23:30:00Z")), "2027-07-06")
  })
  it("counts days and weekdays", () => {
    assert.equal(weekday("2027-01-04"), 1)
    assert.equal(weekday("2027-01-10"), 7)
    assert.equal(addDays("2027-01-31", 1), "2027-02-01")
    assert.equal(prettyDate("2027-01-04"), "Monday 4 January")
  })
})

describe("bank holidays", () => {
  it("matches the published England and Wales dates, substitutes included", () => {
    assert.deepEqual([...bankHolidays(2025).keys()], ["2025-01-01", "2025-04-18", "2025-04-21", "2025-05-05", "2025-05-26", "2025-08-25", "2025-12-25", "2025-12-26"])
    assert.deepEqual([...bankHolidays(2027).keys()], ["2027-01-01", "2027-03-26", "2027-03-29", "2027-05-03", "2027-05-31", "2027-08-30", "2027-12-27", "2027-12-28"])
    assert.deepEqual([...bankHolidays(2022).keys()].slice(-2).sort(), ["2022-12-26", "2022-12-27"])
    assert.equal([...bankHolidays(2022).keys()][0], "2022-01-03")
    assert.ok(bankHolidays(2026).has("2026-12-28"), "Boxing Day 2026 falls on a Saturday")
  })
  it("closes the diary", () => {
    const r = findSlots({ service_id: "follow-up", from_date: "2027-03-26", to_date: "2027-03-29", limit: 20 }, [], new Date("2027-03-20T09:00:00Z"))
    assert.ok(r.ok)
    assert.ok(r.slots.length > 0)
    assert.ok(r.slots.every((s) => s.date === "2027-03-27"), "only Saturday is open between Good Friday and Easter Monday")
    const why = unavailableReason(practitionerById("amara")!, serviceById("follow-up")!, "2027-05-03", 600, [], new Date("2027-04-20T09:00:00Z"))
    assert.match(why ?? "", /closed on Early May bank holiday/)
  })
})

describe("diary", () => {
  it("is deterministic, so every server instance agrees", () => {
    const amara = practitionerById("amara")!
    assert.deepEqual(existingDiary(amara, "2027-01-05"), existingDiary(amara, "2027-01-05"))
    assert.ok(existingDiary(amara, "2027-01-05").length > 0)
  })
  it("round-trips slot ids and rejects junk", () => {
    const id = slotId("ellis", "2027-01-07", 17 * 60 + 30, "sports-massage")
    assert.equal(id, "ellis~2027-01-07~1730~sports-massage")
    const parsed = parseSlotId(id)!
    assert.equal(parsed.practitioner.id, "ellis")
    assert.equal(parsed.start, 1050)
    for (const bad of ["", "lewis~2027-01-05", "nobody~2027-01-07~1730~sports-massage", "ellis~2027-02-30~1730~sports-massage", "ellis~2027-01-07~2575~sports-massage", "ellis~2027-01-07~1775~sports-massage"]) {
      assert.equal(parseSlotId(bad), null, bad)
    }
  })
})

describe("findSlots", () => {
  it("returns free, bookable times in order", () => {
    const r = findSlots({ service_id: "initial-assessment", limit: 20 }, [], NOW)
    assert.ok(r.ok)
    assert.equal(r.slots.length, 20)
    assert.equal(r.more_available, true)
    const keys = r.slots.map((s) => `${s.date} ${s.start}`)
    assert.deepEqual(keys, [...keys].sort())
    for (const s of r.slots) {
      const p = parseSlotId(s.slot_id)!
      assert.equal(unavailableReason(p.practitioner, p.service, p.date, p.start, [], NOW), null)
      assert.ok(londonToInstant(s.date, s.start).getTime() >= NOW.getTime() + 2 * 3600_000, "two hours' notice")
    }
  })
  it("filters by practitioner and part of day", () => {
    const r = findSlots({ service_id: "sports-massage", practitioner_id: "ellis", part_of_day: "evening" }, [], NOW)
    assert.ok(r.ok)
    assert.ok(r.slots.length > 0)
    assert.ok(r.slots.every((s) => s.practitioner_id === "ellis" && s.start >= "17:00"))
  })
  it("explains bad input instead of guessing", () => {
    const cases: [object, RegExp][] = [
      [{ service_id: "acupuncture" }, /Unknown service/],
      [{ service_id: "follow-up", from_date: "2027-01-10", to_date: "2027-01-09" }, /before from_date/],
      [{ service_id: "follow-up", from_date: "2027-01-04", to_date: "2027-01-30" }, /14 days/],
      [{ service_id: "follow-up", from_date: "2027-03-01" }, /28 days ahead/],
      [{ service_id: "pelvic-health", practitioner_id: "lewis" }, /doesn't offer/],
      [{ service_id: "follow-up", from_date: "2027-13-01" }, /from_date/],
    ]
    for (const [q, re] of cases) {
      const r = findSlots(q as never, [], NOW)
      assert.equal(r.ok, false)
      assert.match((r as { error: string }).error, re)
    }
  })
  it("never offers Sundays or a practitioner's day off", () => {
    const r = findSlots({ service_id: "follow-up", from_date: "2027-01-04", to_date: "2027-01-17", limit: 20, practitioner_id: "noor" }, [], NOW)
    assert.ok(r.ok)
    assert.ok(r.slots.every((s) => [1, 3, 5].includes(weekday(s.date))))
    const sunday = findSlots({ service_id: "follow-up", from_date: "2027-01-10", to_date: "2027-01-10" }, [], NOW)
    assert.ok(sunday.ok && sunday.slots.length === 0)
  })
})

describe("booking", () => {
  it("is read-only without a key", async () => {
    const c = ctx({ ns: null })
    const r = await proposeBooking(c, "ellis~2027-01-07~1730~sports-massage", patient)
    assert.equal(r.ok, false)
    assert.equal((await confirm(c, "C-AAAAAA")).ok, false)
    assert.equal((await getBooking(c, "TB-AAAAAA", "a@example.com")).ok, false)
  })

  it("books only after confirm, and the slot disappears", async () => {
    const c = ctx()
    const first = await slots(c, { service_id: "sports-massage", part_of_day: "evening", limit: 1 })
    assert.ok(first.ok)
    const slot = first.slots[0]
    const p = await proposeBooking(c, slot.slot_id, patient)
    assert.ok(p.ok)
    assert.match(p.value.confirmation_code, /^C-[A-Z2-9]{6}$/)
    assert.match(p.value.summary, /^Not booked yet\./)
    assert.equal((await c.store.bookings("demo:test")).length, 0, "nothing booked before confirm")

    const done = await confirm(c, p.value.confirmation_code.toLowerCase())
    assert.ok(done.ok)
    assert.equal(done.value.action, "booked")
    assert.match(done.value.booking.reference, /^TB-[A-Z2-9]{6}$/)
    assert.equal(done.value.booking.patient_name, "Sam Carter")

    const again = await confirm(c, p.value.confirmation_code)
    assert.equal(again.ok, false, "codes work once")

    const after = await slots(c, { service_id: "sports-massage", part_of_day: "evening", limit: 20 })
    assert.ok(after.ok)
    assert.ok(!after.slots.some((s) => s.date === slot.date && s.start === slot.start && s.practitioner_id === slot.practitioner_id))

    const looked = await getBooking(c, done.value.booking.reference.toLowerCase(), "sam.carter@EXAMPLE.com")
    assert.ok(looked.ok)
    assert.equal(looked.value.status, "confirmed")
  })

  it("re-checks the slot at confirm time", async () => {
    const c = ctx()
    const s = await slots(c, { service_id: "initial-assessment", limit: 1 })
    assert.ok(s.ok)
    const a = await proposeBooking(c, s.slots[0].slot_id, patient)
    const b = await proposeBooking(c, s.slots[0].slot_id, { patient_name: "Alex Moor", patient_email: "alex@example.com" })
    assert.ok(a.ok && b.ok)
    assert.ok((await confirm(c, a.value.confirmation_code)).ok)
    const second = await confirm(c, b.value.confirmation_code)
    assert.equal(second.ok, false)
    assert.match((second as { error: string }).error, /just been taken/)
  })

  it("keeps sandboxes apart", async () => {
    const store = new MemoryStore()
    const mine = ctx({ store, ns: "demo:a" })
    const theirs = ctx({ store, ns: "demo:b" })
    const s = await slots(mine, { service_id: "follow-up", limit: 1 })
    assert.ok(s.ok)
    const p = await proposeBooking(mine, s.slots[0].slot_id, patient)
    assert.ok(p.ok)
    assert.equal((await confirm(theirs, p.value.confirmation_code)).ok, false, "another key can't confirm my code")
    const done = await confirm(mine, p.value.confirmation_code)
    assert.ok(done.ok)
    assert.equal((await getBooking(theirs, done.value.booking.reference, patient.patient_email)).ok, false)
    const theirSlots = await slots(theirs, { service_id: "follow-up", limit: 1 })
    assert.ok(theirSlots.ok)
    assert.equal(theirSlots.slots[0].slot_id, s.slots[0].slot_id, "my booking doesn't take their slot")
  })

  it("rejects slots that break the rules", async () => {
    const c = ctx()
    const cases: [string, RegExp][] = [
      ["garbage", /isn't valid/],
      ["ellis~2027-01-04~0930~sports-massage", /doesn't work on that day/],
      ["noor~2027-01-06~0930~sports-massage", /doesn't offer/],
      ["amara~2027-01-04~0915~initial-assessment", /less than 2 hours/],
      ["amara~2027-01-04~1230~initial-assessment", /outside opening hours/],
      ["amara~2027-02-08~0900~initial-assessment", /28 days ahead/],
    ]
    for (const [id, re] of cases) {
      const r = await proposeBooking(c, id, patient)
      assert.equal(r.ok, false, id)
      assert.match((r as { error: string }).error, re, id)
    }
  })
})

describe("a store that lags behind its writes", () => {
  it("still finds a booking made a moment ago, and can cancel it", async () => {
    const store = new LaggyStore()
    const waits: number[] = []
    const c = ctx({ store, wait: async (ms) => { waits.push(ms) } })
    const s = await slots(c, { service_id: "follow-up", limit: 1, from_date: "2027-01-08" })
    assert.ok(s.ok)
    const p = await proposeBooking(c, s.slots[0].slot_id, patient)
    assert.ok(p.ok)
    const done = await confirm(c, p.value.confirmation_code)
    assert.ok(done.ok)
    const found = await getBooking(c, done.value.booking.reference, patient.patient_email)
    assert.ok(found.ok, "found after retrying")
    assert.deepEqual(waits, [250, 500])
    const cancel = await proposeCancellation(c, done.value.booking.reference, patient.patient_email)
    assert.ok(cancel.ok)
    const cancelled = await confirm(c, cancel.value.confirmation_code)
    assert.ok(cancelled.ok)
    assert.equal(cancelled.value.booking.status, "cancelled")
  })

  it("merges lists without losing bookings, and a cancellation is final", () => {
    const base = { slot_id: "s", service_id: "follow-up", practitioner_id: "amara", date: "2027-01-08", start: "09:00", end: "09:30", price_pence: 5500, patient: { name: "A", email: "a@example.com", phone: null }, notes: null, cancelled_at: null, cancellation_fee_pence: null }
    const a: Booking = { ...base, reference: "TB-AAAAAA", status: "confirmed", created_at: "2027-01-04T09:00:00Z" }
    const b: Booking = { ...base, reference: "TB-BBBBBB", status: "confirmed", created_at: "2027-01-04T09:01:00Z" }
    const aCancelled: Booking = { ...a, status: "cancelled", cancelled_at: "2027-01-04T09:02:00Z", cancellation_fee_pence: 0 }
    assert.deepEqual(mergeBookings([a], [b]).map((x) => x.reference), ["TB-AAAAAA", "TB-BBBBBB"])
    assert.equal(mergeBookings([aCancelled], [a])[0].status, "cancelled")
    assert.equal(mergeBookings([a], [aCancelled])[0].status, "cancelled")
  })
})

describe("cancelling", () => {
  async function booked(c: Ctx, from_date?: string) {
    const s = await slots(c, { service_id: "follow-up", limit: 1, from_date })
    assert.ok(s.ok)
    const p = await proposeBooking(c, s.slots[0].slot_id, patient)
    assert.ok(p.ok)
    const d = await confirm(c, p.value.confirmation_code)
    assert.ok(d.ok)
    return d.value.booking
  }

  it("is free more than 24 hours ahead", async () => {
    const c = ctx()
    const b = await booked(c, "2027-01-08")
    const p = await proposeCancellation(c, b.reference, patient.patient_email)
    assert.ok(p.ok)
    assert.match(p.value.summary, /no charge/)
    assert.equal((await c.store.bookings("demo:test"))[0].status, "confirmed", "not cancelled until confirm")
    const d = await confirm(c, p.value.confirmation_code)
    assert.ok(d.ok)
    assert.equal(d.value.booking.status, "cancelled")
    assert.equal(d.value.booking.cancellation_fee, "£0")
    assert.equal((await proposeCancellation(c, b.reference, patient.patient_email)).ok, false, "already cancelled")
  })

  it("charges half the price inside 24 hours", async () => {
    const c = ctx()
    const b = await booked(c)
    const p = await proposeCancellation(c, b.reference, patient.patient_email)
    assert.ok(p.ok)
    assert.match(p.value.summary, /costs £27\.50/)
    const d = await confirm(c, p.value.confirmation_code)
    assert.ok(d.ok)
    assert.equal(d.value.booking.cancellation_fee, "£27.50")
    assert.equal(serviceById("follow-up")!.pricePence, 5500)
  })

  it("needs the matching email", async () => {
    const c = ctx()
    const b = await booked(c)
    assert.equal((await proposeCancellation(c, b.reference, "someone@example.com")).ok, false)
  })

  it("refuses appointments that have started", async () => {
    const c = ctx()
    const b = await booked(c)
    const later = { ...c, now: new Date(londonToInstant(b.date, b.start).getTime() + 60_000) }
    const r = await proposeCancellation(later, b.reference, patient.patient_email)
    assert.equal(r.ok, false)
    assert.match((r as { error: string }).error, /already started/)
  })
})

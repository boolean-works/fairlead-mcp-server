import { CLINIC, money, PRACTITIONERS, practitionerById, serviceById, SERVICES, type Practitioner, type Service } from "./data"
import { addDays, holidayName, isDate, londonDate, londonToInstant, toHHMM, toMinutes, weekday } from "./time"

/**
 * Availability. The clinic's existing diary is generated deterministically
 * from the date and practitioner, so every server instance agrees on it
 * without a database; bookings made through the MCP server are added on top.
 */
export interface Busy {
  practitionerId: string
  date: string
  start: number
  end: number
}

export interface Slot {
  slot_id: string
  service_id: string
  service: string
  practitioner_id: string
  practitioner: string
  date: string
  start: string
  end: string
  price: string
}

const STEP = 15

/** Opening blocks in minutes after midnight, London time. */
export function blocksFor(date: string): [number, number][] {
  const day = weekday(date)
  if (day === 7 || holidayName(date)) return []
  if (day === 6) return [[toMinutes("09:00"), toMinutes("14:00")]]
  return [[toMinutes("08:00"), toMinutes("13:00")], [toMinutes("14:00"), toMinutes("20:00")]]
}

function seed(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return () => {
    h = (h + 0x6d2b79f5) | 0
    let t = Math.imul(h ^ (h >>> 15), 1 | h)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The clinic's own appointments for a practitioner on a day: about half the diary. */
export function existingDiary(p: Practitioner, date: string): Busy[] {
  if (!p.days.includes(weekday(date))) return []
  const rand = seed(`${p.id}|${date}`)
  const busy: Busy[] = []
  for (const [open, close] of blocksFor(date)) {
    let t = open
    while (t < close) {
      const r = rand()
      if (r < 0.48) {
        const len = [30, 45, 60][Math.floor(rand() * 3)]
        busy.push({ practitionerId: p.id, date, start: t, end: Math.min(close, t + len) })
        t += len
      } else t += 30
    }
  }
  return busy
}

export function slotId(p: string, date: string, start: number, service: string) {
  return `${p}~${date}~${toHHMM(start).replace(":", "")}~${service}`
}

export function parseSlotId(id: string): { practitioner: Practitioner; service: Service; date: string; start: number } | null {
  const m = /^([a-z]+)~(\d{4}-\d{2}-\d{2})~(\d{4})~([a-z-]+)$/.exec(id.trim())
  if (!m || !isDate(m[2])) return null
  const practitioner = practitionerById(m[1])
  const service = serviceById(m[4])
  const start = toMinutes(`${m[3].slice(0, 2)}:${m[3].slice(2)}`)
  if (!practitioner || !service || Number(m[3].slice(0, 2)) > 23 || Number(m[3].slice(2)) > 59 || start % STEP !== 0) return null
  return { practitioner, service, date: m[2], start }
}

const overlaps = (a: number, b: number, c: number, d: number) => a < d && c < b

export interface SlotQuery {
  service_id: string
  from_date?: string
  to_date?: string
  practitioner_id?: string
  part_of_day?: "morning" | "afternoon" | "evening"
  limit?: number
}

export type SlotResult = { ok: true; slots: Slot[]; more_available: boolean; from_date: string; to_date: string } | { ok: false; error: string }

/** Why a specific start isn't bookable, or null if it is. */
export function unavailableReason(p: Practitioner, s: Service, date: string, start: number, extra: Busy[], now: Date): string | null {
  if (!p.services.includes(s.id)) return `${p.name} doesn't offer ${s.name.toLowerCase()}.`
  const holiday = holidayName(date)
  if (holiday) return `The clinic is closed on ${holiday}.`
  if (!p.days.includes(weekday(date))) return `${p.name} doesn't work on that day.`
  const end = start + s.minutes
  if (!blocksFor(date).some(([o, c]) => start >= o && end <= c)) return "That time is outside opening hours."
  const today = londonDate(now)
  if (date > addDays(today, CLINIC.policies.bookingWindowDays)) return `Bookings open ${CLINIC.policies.bookingWindowDays} days ahead.`
  if (londonToInstant(date, toHHMM(start)).getTime() < now.getTime() + CLINIC.policies.minimumNoticeHours * 3600_000) {
    return `That's less than ${CLINIC.policies.minimumNoticeHours} hours from now, or in the past.`
  }
  const busy = [...existingDiary(p, date), ...extra.filter((b) => b.practitionerId === p.id && b.date === date)]
  if (busy.some((b) => overlaps(start, end, b.start, b.end))) return "That time has just been taken."
  return null
}

export function findSlots(q: SlotQuery, extra: Busy[], now: Date): SlotResult {
  const service = serviceById(q.service_id)
  if (!service) return { ok: false, error: `Unknown service "${q.service_id}". Use one of: ${SERVICES.map((s) => s.id).join(", ")}.` }
  const today = londonDate(now)
  const from = q.from_date ?? today
  if (!isDate(from)) return { ok: false, error: "from_date must be a date like 2027-01-04." }
  const to = q.to_date ?? addDays(from, 6)
  if (!isDate(to)) return { ok: false, error: "to_date must be a date like 2027-01-10." }
  if (to < from) return { ok: false, error: "to_date is before from_date." }
  if (to > addDays(from, 13)) return { ok: false, error: "Search at most 14 days at a time." }
  const last = addDays(today, CLINIC.policies.bookingWindowDays)
  if (from > last) return { ok: false, error: `Bookings open ${CLINIC.policies.bookingWindowDays} days ahead, so the latest date is ${last}.` }

  let people = PRACTITIONERS.filter((p) => p.services.includes(service.id))
  if (q.practitioner_id) {
    const p = practitionerById(q.practitioner_id)
    if (!p) return { ok: false, error: `Unknown practitioner "${q.practitioner_id}". Use one of: ${PRACTITIONERS.map((x) => x.id).join(", ")}.` }
    if (!p.services.includes(service.id)) return { ok: false, error: `${p.name} doesn't offer ${service.name.toLowerCase()}. Try: ${people.map((x) => x.id).join(", ")}.` }
    people = [p]
  }
  const window = { morning: [0, 720], afternoon: [720, 1020], evening: [1020, 1440] }[q.part_of_day ?? "morning"]
  const limit = Math.min(Math.max(q.limit ?? 10, 1), 20)

  const slots: Slot[] = []
  let more = false
  for (let date = from < today ? today : from; date <= to && date <= last; date = addDays(date, 1)) {
    const dayStarts: { p: Practitioner; start: number }[] = []
    for (const p of people) {
      for (const [open, close] of blocksFor(date)) {
        for (let t = open; t + service.minutes <= close; t += STEP) {
          if (q.part_of_day && (t < window[0] || t >= window[1])) continue
          if (!unavailableReason(p, service, date, t, extra, now)) dayStarts.push({ p, start: t })
        }
      }
    }
    dayStarts.sort((a, b) => a.start - b.start || a.p.id.localeCompare(b.p.id))
    for (const { p, start } of dayStarts) {
      if (slots.length >= limit) {
        more = true
        break
      }
      slots.push({
        slot_id: slotId(p.id, date, start, service.id), service_id: service.id, service: service.name,
        practitioner_id: p.id, practitioner: p.name, date, start: toHHMM(start), end: toHHMM(start + service.minutes),
        price: money(service.pricePence),
      })
    }
    if (more) break
  }
  return { ok: true, slots, more_available: more, from_date: from, to_date: to }
}

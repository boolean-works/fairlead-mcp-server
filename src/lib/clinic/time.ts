/**
 * London wall-clock time without a date library. Slots are named in local
 * time ("2027-01-04 09:15"); conversion to an instant goes through Intl so
 * British Summer Time is handled.
 */
const TZ = "Europe/London"

const parts = (d: Date) => {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" })
  const o = Object.fromEntries(f.formatToParts(d).map((p) => [p.type, p.value]))
  return o as Record<"year" | "month" | "day" | "hour" | "minute" | "weekday", string>
}

/** Today's date in London, as YYYY-MM-DD. */
export function londonDate(now: Date): string {
  const p = parts(now)
  return `${p.year}-${p.month}-${p.day}`
}

/** The instant a London wall-clock time refers to. */
export function londonToInstant(date: string, hhmm: string): Date {
  const [y, m, d] = date.split("-").map(Number)
  const [h, min] = hhmm.split(":").map(Number)
  const guess = Date.UTC(y, m - 1, d, h, min)
  // Offset of London from UTC at that moment (0 or +60 minutes).
  const p = parts(new Date(guess))
  const asIfUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute))
  return new Date(guess - (asIfUtc - guess))
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return t.toISOString().slice(0, 10)
}

/** 1 = Monday … 7 = Sunday */
export function weekday(date: string): number {
  const [y, m, d] = date.split("-").map(Number)
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return day === 0 ? 7 : day
}

export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number)
  return h * 60 + m
}
export const toHHMM = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`

export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s

export function prettyDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
}

/** Easter Sunday (Gregorian), as YYYY-MM-DD. */
function easter(y: number): string {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1
  return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
function nthMonday(y: number, m: number, n: number) {
  let d = ymd(y, m, 1)
  while (weekday(d) !== 1) d = addDays(d, 1)
  return addDays(d, 7 * (n - 1))
}
function lastMonday(y: number, m: number) {
  let d = addDays(ymd(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 1), -1)
  while (weekday(d) !== 1) d = addDays(d, -1)
  return d
}

/** Bank holidays in England and Wales, with weekend substitutes. One-off extra holidays aren't included. */
export function bankHolidays(y: number): Map<string, string> {
  const out = new Map<string, string>()
  const newYear = ymd(y, 1, 1)
  out.set(weekday(newYear) === 6 ? addDays(newYear, 2) : weekday(newYear) === 7 ? addDays(newYear, 1) : newYear, "New Year's Day")
  const e = easter(y)
  out.set(addDays(e, -2), "Good Friday")
  out.set(addDays(e, 1), "Easter Monday")
  out.set(nthMonday(y, 5, 1), "Early May bank holiday")
  out.set(lastMonday(y, 5), "Spring bank holiday")
  out.set(lastMonday(y, 8), "Summer bank holiday")
  const xmas = ymd(y, 12, 25), xw = weekday(xmas)
  // Christmas on Sat: Mon 27 and Tue 28. On Sun: Boxing Day Mon 26, Christmas Tue 27. On Fri: Boxing Day Mon 28.
  const [c, b] = xw === 6 ? [ymd(y, 12, 27), ymd(y, 12, 28)] : xw === 7 ? [ymd(y, 12, 27), ymd(y, 12, 26)] : xw === 5 ? [xmas, ymd(y, 12, 28)] : [xmas, ymd(y, 12, 26)]
  out.set(c, "Christmas Day")
  out.set(b, "Boxing Day")
  return out
}

export const holidayName = (date: string) => bankHolidays(Number(date.slice(0, 4))).get(date) ?? null

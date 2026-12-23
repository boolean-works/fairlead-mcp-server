/**
 * Thornbeck Physiotherapy: a fictional clinic. Names, people, phone number and
 * address are sample content; the phone number is from Ofcom's range reserved
 * for drama, and the email is @example.com.
 */
export const CLINIC = {
  name: "Thornbeck Physiotherapy",
  area: "Bermondsey, London",
  timezone: "Europe/London",
  phone: "020 7946 0318",
  email: "thornbeck.physio@example.com",
  hours: [
    { days: "Monday to Friday", open: "08:00", close: "20:00", note: "closed 13:00–14:00" },
    { days: "Saturday", open: "09:00", close: "14:00", note: null },
    { days: "Sunday", open: null, close: null, note: "closed" },
    { days: "Bank holidays", open: null, close: null, note: "closed" },
  ],
  policies: {
    bookingWindowDays: 28,
    minimumNoticeHours: 2,
    freeCancellationHours: 24,
    lateCancellationShare: 0.5,
    text: [
      "Appointments can be booked from 2 hours to 28 days ahead.",
      "Cancel 24 hours or more before an appointment at no charge.",
      "Cancelling with less than 24 hours' notice is charged at half the session price.",
      "The clinic is closed on Sundays and bank holidays in England.",
      "Please arrive 5 minutes early for an initial assessment.",
    ],
  },
} as const

export interface Service {
  id: string
  name: string
  minutes: number
  pricePence: number
  summary: string
}

export const SERVICES: Service[] = [
  { id: "initial-assessment", name: "Initial assessment", minutes: 45, pricePence: 7500, summary: "A first visit: history, examination, a diagnosis and a treatment plan." },
  { id: "follow-up", name: "Follow-up session", minutes: 30, pricePence: 5500, summary: "Treatment and progress check for an existing patient." },
  { id: "sports-massage", name: "Sports massage", minutes: 45, pricePence: 6000, summary: "Deep tissue work for training load, tightness and recovery." },
  { id: "pelvic-health", name: "Pelvic health assessment", minutes: 60, pricePence: 9000, summary: "Assessment with a pelvic health specialist, in a private room." },
  { id: "video-consult", name: "Video consultation", minutes: 30, pricePence: 5000, summary: "Advice and an exercise plan over video, for when you can't come in." },
]

export interface Practitioner {
  id: string
  name: string
  role: string
  services: string[]
  /** 1 = Monday … 6 = Saturday */
  days: number[]
}

export const PRACTITIONERS: Practitioner[] = [
  { id: "amara", name: "Amara Osei", role: "Physiotherapist", services: ["initial-assessment", "follow-up", "sports-massage"], days: [1, 2, 3, 4] },
  { id: "lewis", name: "Lewis Hartley", role: "Physiotherapist", services: ["initial-assessment", "follow-up", "video-consult"], days: [2, 3, 4, 5, 6] },
  { id: "noor", name: "Noor Haddad", role: "Pelvic health physiotherapist", services: ["pelvic-health", "initial-assessment", "follow-up"], days: [1, 3, 5] },
  { id: "ellis", name: "Ellis Moran", role: "Sports therapist", services: ["sports-massage", "follow-up"], days: [4, 5, 6] },
]

export const serviceById = (id: string) => SERVICES.find((s) => s.id === id) ?? null
export const practitionerById = (id: string) => PRACTITIONERS.find((p) => p.id === id) ?? null
export const money = (pence: number) => (pence % 100 === 0 ? `£${pence / 100}` : `£${(pence / 100).toFixed(2)}`)

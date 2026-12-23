import { z } from "zod"
import { PRACTITIONERS, SERVICES } from "../clinic/data"

/**
 * The tools, described once. The MCP server registers these and the docs page
 * renders them, so the reference can't drift from what the server offers.
 */
const serviceIds = SERVICES.map((s) => s.id) as [string, ...string[]]
const practitionerIds = PRACTITIONERS.map((p) => p.id) as [string, ...string[]]
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
const reference = z.string().min(4).max(20).describe("Booking reference, like TB-7KQ2MZ")
const email = z.email().max(200)

export const INPUTS = {
  get_clinic_info: {},
  list_services: {},
  list_practitioners: { service_id: z.enum(serviceIds).optional().describe("Only practitioners who offer this service") },
  find_slots: {
    service_id: z.enum(serviceIds).describe("The service to book, from list_services"),
    from_date: date.optional().describe("First day to search, London date. Defaults to today"),
    to_date: date.optional().describe("Last day to search, at most 13 days after from_date. Defaults to six days after from_date"),
    practitioner_id: z.enum(practitionerIds).optional().describe("Only this practitioner"),
    part_of_day: z.enum(["morning", "afternoon", "evening"]).optional().describe("Morning is before 12:00, afternoon 12:00–17:00, evening after 17:00"),
    limit: z.number().int().min(1).max(20).optional().describe("How many slots to return, 1–20. Defaults to 10"),
  },
  get_booking: { reference, patient_email: email.describe("The email the booking was made with") },
  propose_booking: {
    slot_id: z.string().min(10).max(80).describe("A slot_id from find_slots"),
    patient_name: z.string().min(2).max(80).describe("The patient's full name"),
    patient_email: email.describe("Where the confirmation would go"),
    patient_phone: z.string().max(30).optional().describe("Optional contact number"),
    notes: z.string().max(500).optional().describe("Optional: what the visit is about, for the practitioner"),
  },
  propose_cancellation: { reference, patient_email: email.describe("The email the booking was made with") },
  confirm: { confirmation_code: z.string().min(4).max(12).describe("The code from propose_booking or propose_cancellation, like C-4KQ9TZ") },
} as const

export type ToolName = keyof typeof INPUTS

export interface ToolSpec {
  name: ToolName
  title: string
  description: string
  needsKey: boolean
  annotations: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean }
}

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }

export const TOOLS: ToolSpec[] = [
  { name: "get_clinic_info", title: "Clinic details", needsKey: false, annotations: READ,
    description: "Opening hours, contact details, booking and cancellation policies, and today's date in London. Call this first if you don't know today's date." },
  { name: "list_services", title: "List services", needsKey: false, annotations: READ,
    description: "Every service the clinic offers, with its id, length, price and who provides it." },
  { name: "list_practitioners", title: "List practitioners", needsKey: false, annotations: READ,
    description: "The clinic's practitioners, the services each offers and the days they work. Optionally only those offering one service." },
  { name: "find_slots", title: "Find free slots", needsKey: false, annotations: READ,
    description: "Free appointment times for a service, searched day by day from from_date (up to 14 days). Each slot has a slot_id to pass to propose_booking. Times are London local time." },
  { name: "get_booking", title: "Look up a booking", needsKey: true, annotations: READ,
    description: "A booking's details and status, found by its reference and the patient's email. Needs an API key." },
  { name: "propose_booking", title: "Propose a booking", needsKey: true, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description: "Checks a slot is still free and returns a summary and a confirmation code. Nothing is booked until confirm is called with that code, so show the person the summary and ask first. Needs an API key." },
  { name: "propose_cancellation", title: "Propose a cancellation", needsKey: true, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description: "Works out whether cancelling is free or carries a late fee and returns a confirmation code. Nothing is cancelled until confirm is called. Needs an API key." },
  { name: "confirm", title: "Confirm", needsKey: true, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    description: "Carries out a proposed booking or cancellation. Codes work once and expire after 10 minutes. Only call this after the person has agreed to the summary. Needs an API key." },
]

export const INSTRUCTIONS = `This server books appointments at Thornbeck Physiotherapy, a fictional clinic in London used to demonstrate MCP. Times are London local time.
Without an API key you can only read: clinic details, services, practitioners and free slots.
With a key, bookings and cancellations take two steps. propose_booking or propose_cancellation returns a summary and a confirmation code; nothing changes until confirm is called with that code. Always show the person the summary, including any fee, and wait for them to agree before calling confirm. Never invent a slot_id: take it from find_slots.`

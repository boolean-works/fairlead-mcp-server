import "server-only"
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js"
import { z } from "zod"
import { confirm, getBooking, proposeBooking, proposeCancellation, slots, type Ctx } from "../clinic/bookings"
import { CLINIC, money, PRACTITIONERS, SERVICES } from "../clinic/data"
import { addDays, holidayName, londonDate } from "../clinic/time"
import { INPUTS, INSTRUCTIONS, TOOLS, type ToolName } from "./catalogue"

export const SERVER_INFO = { name: "thornbeck-bookings", title: "Thornbeck Physiotherapy bookings (Fairlead demo)", version: "1.0.0" }

const ok = (text: string, data: Record<string, unknown>): CallToolResult => ({ content: [{ type: "text", text }], structuredContent: data })
const err = (text: string): CallToolResult => ({ content: [{ type: "text", text }], isError: true })

const slotShape = z.object({ slot_id: z.string(), service_id: z.string(), service: z.string(), practitioner_id: z.string(), practitioner: z.string(), date: z.string(), start: z.string(), end: z.string(), price: z.string() })
const bookingShape = z.object({ reference: z.string(), status: z.enum(["confirmed", "cancelled"]), service: z.string(), practitioner: z.string(), date: z.string(), start: z.string(), end: z.string(), price: z.string(), patient_name: z.string(), cancellation_fee: z.string().nullable() })
const proposalShape = { confirmation_code: z.string(), expires_in_minutes: z.number(), summary: z.string(), details: z.record(z.string(), z.string()) }

const OUTPUTS: Partial<Record<ToolName, z.ZodRawShape>> = {
  find_slots: { slots: z.array(slotShape), more_available: z.boolean(), from_date: z.string(), to_date: z.string() },
  get_booking: { booking: bookingShape },
  propose_booking: proposalShape,
  propose_cancellation: proposalShape,
  confirm: { action: z.enum(["booked", "cancelled"]), booking: bookingShape, message: z.string() },
}

type Args = Record<string, unknown>
const HANDLERS: Record<ToolName, (ctx: Ctx, a: Args) => Promise<CallToolResult>> = {
  async get_clinic_info(ctx) {
    const today = londonDate(ctx.now)
    const closures: { date: string; name: string }[] = []
    for (let i = 0; i <= CLINIC.policies.bookingWindowDays; i++) {
      const date = addDays(today, i)
      const name = holidayName(date)
      if (name) closures.push({ date, name })
    }
    const data = { name: CLINIC.name, area: CLINIC.area, timezone: CLINIC.timezone, today, phone: CLINIC.phone, email: CLINIC.email, hours: CLINIC.hours, policies: CLINIC.policies.text, upcoming_closures: closures, sample_content: true }
    const closed = closures.length ? `\nClosed for bank holidays: ${closures.map((c) => `${c.date} (${c.name})`).join(", ")}.` : ""
    return ok(`${CLINIC.name}, ${CLINIC.area} (fictional, for demonstration). Today in London is ${today}.\n${CLINIC.policies.text.join("\n")}${closed}`, data)
  },
  async list_services() {
    const services = SERVICES.map((s) => ({ id: s.id, name: s.name, minutes: s.minutes, price: money(s.pricePence), summary: s.summary, practitioners: PRACTITIONERS.filter((p) => p.services.includes(s.id)).map((p) => p.id) }))
    return ok(services.map((s) => `${s.id}: ${s.name}, ${s.minutes} min, ${s.price}`).join("\n"), { services })
  },
  async list_practitioners(_ctx, a) {
    const DAY = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
    const people = PRACTITIONERS.filter((p) => !a.service_id || p.services.includes(String(a.service_id))).map((p) => ({ id: p.id, name: p.name, role: p.role, services: p.services, works: p.days.map((d) => DAY[d]) }))
    return ok(people.map((p) => `${p.id}: ${p.name}, ${p.role} (${p.works.join(", ")})`).join("\n") || "Nobody offers that service.", { practitioners: people })
  },
  async find_slots(ctx, a) {
    const r = await slots(ctx, a as never)
    if (!r.ok) return err(r.error)
    const text = r.slots.length
      ? `${r.slots.length} free slot${r.slots.length === 1 ? "" : "s"}${r.more_available ? " (more available; narrow the search or raise limit)" : ""}:\n` + r.slots.map((s) => `${s.date} ${s.start}–${s.end} with ${s.practitioner} [${s.slot_id}]`).join("\n")
      : `No free ${String(a.service_id)} slots between ${r.from_date} and ${r.to_date}. Try later dates or another practitioner.`
    return ok(text, { slots: r.slots, more_available: r.more_available, from_date: r.from_date, to_date: r.to_date })
  },
  async get_booking(ctx, a) {
    const r = await getBooking(ctx, String(a.reference), String(a.patient_email))
    if (!r.ok) return err(r.error)
    const b = r.value
    return ok(`${b.reference} (${b.status}): ${b.service} with ${b.practitioner} on ${b.date} at ${b.start}.`, { booking: b })
  },
  async propose_booking(ctx, a) {
    const r = await proposeBooking(ctx, String(a.slot_id), a as never)
    return r.ok ? ok(r.value.summary, { ...r.value }) : err(r.error)
  },
  async propose_cancellation(ctx, a) {
    const r = await proposeCancellation(ctx, String(a.reference), String(a.patient_email))
    return r.ok ? ok(r.value.summary, { ...r.value }) : err(r.error)
  },
  async confirm(ctx, a) {
    const r = await confirm(ctx, String(a.confirmation_code))
    return r.ok ? ok(r.value.message, { ...r.value }) : err(r.error)
  },
}

/** A server for one request. Callers without a key never see the write tools. */
export function buildServer(ctx: Ctx): McpServer {
  const server = new McpServer(SERVER_INFO, { instructions: INSTRUCTIONS, capabilities: { tools: {}, resources: {}, prompts: {} } })
  for (const spec of TOOLS) {
    if (spec.needsKey && !ctx.ns) continue
    server.registerTool(
      spec.name,
      { title: spec.title, description: spec.description, inputSchema: INPUTS[spec.name], outputSchema: OUTPUTS[spec.name], annotations: { title: spec.title, ...spec.annotations } },
      ((args: Args) => HANDLERS[spec.name](ctx, args ?? {})) as never,
    )
  }

  server.registerResource("policies", "thornbeck://clinic/policies", { title: "Booking and cancellation policies", mimeType: "text/markdown", description: "The rules the tools apply." }, async (uri) => ({
    contents: [{ uri: uri.href, mimeType: "text/markdown", text: `# ${CLINIC.name} policies\n\n${CLINIC.policies.text.map((t) => `- ${t}`).join("\n")}\n\nThis clinic is fictional and exists to demonstrate an MCP server.` }],
  }))
  server.registerResource("services", "thornbeck://clinic/services", { title: "Services and prices", mimeType: "application/json" }, async (uri) => ({
    contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(SERVICES.map((s) => ({ id: s.id, name: s.name, minutes: s.minutes, price: money(s.pricePence) })), null, 2) }],
  }))

  server.registerPrompt("book_appointment", {
    title: "Book an appointment",
    description: "Walk someone through finding and booking a time, with their agreement before anything is booked.",
    argsSchema: { request: z.string().describe("What they want, e.g. 'a sports massage on a weekday evening next week'") },
  }, ({ request }) => ({
    messages: [{
      role: "user",
      content: { type: "text", text: `I'd like to book at Thornbeck Physiotherapy: ${request}.\nUse get_clinic_info for today's date, list_services to pick the service, then find_slots. Offer me up to three times. When I choose one, ask for my name and email, call propose_booking, show me the summary and only call confirm after I say yes.` },
    }],
  }))
  return server
}

import assert from "node:assert/strict"
import { after, describe, it } from "node:test"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { DELETE, GET, OPTIONS, POST } from "./route"

/** The official SDK client, talking to the route handler with no network in between. */
const URL_ = new URL("http://fairlead.test/api/mcp")
const viaRoute = (input: string | URL | Request, init?: RequestInit) => POST(new Request(input, init))
const clients: Client[] = []
async function connect(key?: string) {
  const transport = new StreamableHTTPClientTransport(URL_, {
    fetch: viaRoute as typeof fetch,
    requestInit: key ? { headers: { authorization: `Bearer ${key}` } } : undefined,
  })
  const client = new Client({ name: "fairlead-test", version: "1.0.0" })
  await client.connect(transport)
  clients.push(client)
  return client
}
after(async () => { for (const c of clients) await c.close() })

type Structured = Record<string, unknown>
const structured = (r: unknown) => (r as { structuredContent: Structured }).structuredContent

describe("MCP route", () => {
  it("introduces itself", async () => {
    const c = await connect()
    assert.equal(c.getServerVersion()?.name, "thornbeck-bookings")
    assert.match(c.getInstructions() ?? "", /two steps/)
  })

  it("shows only read tools without a key", async () => {
    const c = await connect()
    const { tools } = await c.listTools()
    assert.deepEqual(tools.map((t) => t.name).sort(), ["find_slots", "get_clinic_info", "list_practitioners", "list_services"])
    assert.ok(tools.every((t) => t.annotations?.readOnlyHint === true))
    const r = await c.callTool({ name: "find_slots", arguments: { service_id: "sports-massage", limit: 3 } })
    assert.equal(r.isError, undefined)
    assert.equal((structured(r).slots as unknown[]).length, 3)
  })

  it("books and cancels with a demo key, two steps each", async () => {
    const c = await connect(`fl_demo_${Date.now()}abcdefgh`)
    const { tools } = await c.listTools()
    assert.equal(tools.length, 8)
    assert.equal(tools.find((t) => t.name === "confirm")?.annotations?.destructiveHint, true)

    const tooFar = await c.callTool({ name: "find_slots", arguments: { service_id: "follow-up", from_date: "2030-01-07" } })
    assert.equal(tooFar.isError, true, "outside the 28-day booking window")
    const s = structured(await c.callTool({ name: "find_slots", arguments: { service_id: "follow-up", part_of_day: "afternoon", limit: 1 } }))
    const slot = (s.slots as { slot_id: string }[])[0]
    assert.ok(slot, "there is a free afternoon slot this week")

    const proposed = structured(await c.callTool({ name: "propose_booking", arguments: { slot_id: slot.slot_id, patient_name: "Sam Carter", patient_email: "sam@example.com" } }))
    assert.match(String(proposed.confirmation_code), /^C-/)
    const booked = structured(await c.callTool({ name: "confirm", arguments: { confirmation_code: proposed.confirmation_code } }))
    assert.equal(booked.action, "booked")
    const ref = (booked.booking as { reference: string }).reference

    const looked = structured(await c.callTool({ name: "get_booking", arguments: { reference: ref, patient_email: "sam@example.com" } }))
    assert.equal((looked.booking as { status: string }).status, "confirmed")

    const cancel = structured(await c.callTool({ name: "propose_cancellation", arguments: { reference: ref, patient_email: "sam@example.com" } }))
    const cancelled = structured(await c.callTool({ name: "confirm", arguments: { confirmation_code: cancel.confirmation_code } }))
    assert.equal(cancelled.action, "cancelled")
  })

  it("rejects bad input with a tool error, not a crash", async () => {
    const c = await connect("fl_demo_validation-check-01")
    const r = await c.callTool({ name: "propose_booking", arguments: { slot_id: "x".repeat(12), patient_name: "Sam", patient_email: "not-an-email" } })
    assert.equal(r.isError, true)
  })

  it("serves resources and the booking prompt", async () => {
    const c = await connect()
    const { resources } = await c.listResources()
    assert.deepEqual(resources.map((r) => r.uri).sort(), ["thornbeck://clinic/policies", "thornbeck://clinic/services"])
    const policies = await c.readResource({ uri: "thornbeck://clinic/policies" })
    assert.match(String((policies.contents[0] as { text: string }).text), /24 hours/)
    const prompt = await c.getPrompt({ name: "book_appointment", arguments: { request: "a massage on Friday" } })
    assert.match(JSON.stringify(prompt.messages), /a massage on Friday/)
  })

  it("answers HTTP edge cases", async () => {
    const bad = await POST(new Request(URL_, { method: "POST", headers: { authorization: "Bearer nope", "content-type": "application/json", accept: "application/json, text/event-stream" }, body: "{}" }))
    assert.equal(bad.status, 401)
    assert.equal(bad.headers.get("access-control-allow-origin"), "*")
    assert.equal((await GET()).status, 405)
    assert.equal((await DELETE()).status, 405)
    const pre = OPTIONS()
    assert.equal(pre.status, 204)
    assert.match(pre.headers.get("access-control-allow-headers") ?? "", /authorization/)
  })
})

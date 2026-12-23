"use client"
import { Badge, Box, Button, Callout, Card, Code, Flex, Heading, SegmentedControl, Select, Text, TextField } from "@radix-ui/themes"
import type { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { useCallback, useEffect, useRef, useState } from "react"

/**
 * A real MCP client in the browser: the official TypeScript SDK, loaded on
 * demand, talking to this site's /api/mcp. A logging fetch records every
 * HTTP exchange so the JSON-RPC traffic is visible.
 */

type Prop = { type?: string | string[]; enum?: string[]; description?: string; minimum?: number; maximum?: number; format?: string }
export type Tool = { name: string; title?: string; description?: string; inputSchema: { properties?: Record<string, Prop>; required?: string[] }; annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean } }
type CallResult = { isError?: boolean; content?: { type: string; text?: string }[]; structuredContent?: Record<string, unknown> }
type LogEntry = { id: number; http: string; status: number; label: string; request: unknown; response: unknown; ms: number }
type Saved = { reference: string; email: string; summary: string; status: "confirmed" | "cancelled" }
type Access = "read" | "demo"
type Status = { kind: "idle" | "busy" | "ok" | "error"; text: string }
type Slot = { slot_id: string; date: string; start: string; end: string; practitioner: string; service: string; price: string }
type StepState = "todo" | "active" | "done" | "error" | "skipped"

const STORE_KEY = "fairlead.playground.v1"
const NONE = "__none"
const SAMPLE = { patient_name: "Sam Carter", patient_email: "sam.carter@example.com" }
const STORY = [
  "Connect with a private demo key",
  "Read the clinic's details and today's date",
  "Find an evening sports massage",
  "Propose the first slot to Sam",
  "Book it, now that Sam has agreed",
  "Look the booking up",
  "Propose cancelling it",
  "Cancel it, now that Sam has agreed",
]

function newKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(20))
  return "fl_demo_" + Array.from(bytes, (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("")
}
const textOf = (r: CallResult) => (r.content ?? []).map((c) => c.text ?? "").join("\n").trim()
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e))
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const typeOf = (p: Prop) => (Array.isArray(p.type) ? p.type.find((t) => t !== "null") : p.type) ?? "string"

export function Playground({ initialTools }: { initialTools: Tool[] }) {
  const clientRef = useRef<Client | null>(null)
  const seq = useRef(0)
  const emails = useRef(new Map<string, string>())
  const story = useRef<{ slot?: Slot; code?: string; reference?: string }>({})

  const [origin, setOrigin] = useState("")
  const [access, setAccess] = useState<Access>("read")
  const [key, setKey] = useState("")
  const [saved, setSaved] = useState<Saved[]>([])
  const [loaded, setLoaded] = useState(false)
  const [status, setStatus] = useState<Status>({ kind: "idle", text: "Not connected" })
  const [server, setServer] = useState<string | null>(null)
  const [tools, setTools] = useState<Tool[]>(initialTools)
  const [selected, setSelected] = useState<string>("find_slots")
  const [values, setValues] = useState<Record<string, string>>({ service_id: "sports-massage", part_of_day: "evening", limit: "5" })
  const [result, setResult] = useState<{ tool: string; r: CallResult } | null>(null)
  const [callError, setCallError] = useState<string | null>(null)
  const [calling, setCalling] = useState(false)
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [steps, setSteps] = useState<{ state: StepState; detail: string }[]>(STORY.map(() => ({ state: "todo", detail: "" })))
  const [gate, setGate] = useState<null | "book" | "cancel">(null)
  const [storyBusy, setStoryBusy] = useState(false)

  const logFetch = useCallback(async (input: string | URL, init?: RequestInit) => {
    const t0 = performance.now()
    const http = (init?.method ?? "GET").toUpperCase()
    let request: unknown
    if (typeof init?.body === "string") {
      try { request = JSON.parse(init.body) } catch { request = init.body }
    }
    // The SDK opens an optional GET event stream after connecting. This server is
    // stateless and always answers 405, which the SDK accepts, so answer it here
    // and skip a request that would only log a network error.
    if (http === "GET") {
      setLogs((l) => [{ id: ++seq.current, http, status: 405, label: "event stream (skipped: this server is stateless)", request: undefined, response: undefined, ms: 0 }, ...l].slice(0, 80))
      return new Response(null, { status: 405, headers: { allow: "POST, OPTIONS" } })
    }
    const res = await fetch(input, init)
    let response: unknown
    if ((res.headers.get("content-type") ?? "").includes("json")) response = await res.clone().json().catch(() => undefined)
    const r = request as { method?: string; params?: { name?: string } } | undefined
    const label = r?.method ? (r.method === "tools/call" && r.params?.name ? `tools/call ${r.params.name}` : r.method) : http
    const entry: LogEntry = { id: ++seq.current, http, status: res.status, label, request, response, ms: Math.round(performance.now() - t0) }
    setLogs((l) => [entry, ...l].slice(0, 80))
    return res
  }, [])

  const connect = useCallback(async (mode: Access, demoKey: string) => {
    const old = clientRef.current
    clientRef.current = null
    setServer(null)
    await old?.close().catch(() => {})
    setStatus({ kind: "busy", text: "Connecting…" })
    try {
      const [{ Client }, { StreamableHTTPClientTransport }] = await Promise.all([
        import("@modelcontextprotocol/sdk/client/index.js"),
        import("@modelcontextprotocol/sdk/client/streamableHttp.js"),
      ])
      const transport = new StreamableHTTPClientTransport(new URL("/api/mcp", window.location.origin), {
        fetch: logFetch,
        requestInit: mode === "demo" ? { headers: { authorization: `Bearer ${demoKey}` } } : undefined,
      })
      const client = new Client({ name: "fairlead-playground", version: "1.0.0" })
      await client.connect(transport)
      const listed = (await client.listTools()).tools as Tool[]
      clientRef.current = client
      const info = client.getServerVersion()
      setServer(info ? `${info.name} ${info.version}` : null)
      setTools(listed)
      setStatus({ kind: "ok", text: `Connected, ${mode === "demo" ? "demo key" : "read-only"}: ${listed.length} tools` })
      return client
    } catch (e) {
      setStatus({ kind: "error", text: `Couldn't connect: ${messageOf(e)}` })
      return null
    }
  }, [logFetch])

  // Restore the last session after hydration (the server render can't see
  // localStorage), then connect.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off sync from browser storage after hydration
    setOrigin(window.location.origin)
    let a: Access = "read"
    let k = ""
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}") as { access?: Access; key?: string; saved?: Saved[] }
      if (s.key && /^fl_demo_[A-Za-z0-9_-]{16,64}$/.test(s.key)) k = s.key
      if (s.access === "demo" && k) a = "demo"
      if (Array.isArray(s.saved)) setSaved(s.saved.slice(0, 40))
    } catch { /* first visit or storage blocked */ }
    setAccess(a)
    setKey(k)
    setLoaded(true)
    void connect(a, k)
    return () => { void clientRef.current?.close().catch(() => {}) }
  }, [connect])

  useEffect(() => {
    if (!loaded) return
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ access, key, saved })) } catch { /* storage blocked */ }
  }, [loaded, access, key, saved])

  const remember = useCallback((tool: string, args: Record<string, unknown>, r: CallResult) => {
    const sc = r.structuredContent
    if (r.isError || !sc) return
    if (tool === "propose_booking" && typeof sc.confirmation_code === "string") emails.current.set(sc.confirmation_code, String(args.patient_email ?? ""))
    if (tool === "confirm") {
      const b = sc.booking as { reference: string; service: string; practitioner: string; date: string; start: string; status: "confirmed" | "cancelled" } | undefined
      if (!b) return
      const code = String(args.confirmation_code ?? "").toUpperCase()
      setSaved((list) => {
        const existing = list.find((x) => x.reference === b.reference)
        if (existing) return list.map((x) => (x.reference === b.reference ? { ...x, status: b.status } : x))
        return [{ reference: b.reference, email: emails.current.get(code) ?? "", summary: `${b.service} with ${b.practitioner}, ${b.date} ${b.start}`, status: b.status }, ...list].slice(0, 40)
      })
    }
  }, [])

  const call = useCallback(async (tool: string, args: Record<string, unknown>) => {
    const c = clientRef.current
    if (!c) throw new Error("Not connected yet.")
    const r = (await c.callTool({ name: tool, arguments: args })) as CallResult
    remember(tool, args, r)
    return r
  }, [remember])

  const tool = tools.find((t) => t.name === selected) ?? tools[0]
  const props = Object.entries(tool?.inputSchema.properties ?? {})
  const required = new Set(tool?.inputSchema.required ?? [])

  function pick(name: string, preset: Record<string, string> = {}) {
    setSelected(name)
    setValues(preset)
    setResult(null)
    setCallError(null)
    requestAnimationFrame(() => document.getElementById("tool-form")?.scrollIntoView({ behavior: "smooth", block: "start" }))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!tool) return
    const args: Record<string, unknown> = {}
    for (const [name, p] of props) {
      const v = (values[name] ?? "").trim()
      if (!v || v === NONE) continue
      const t = typeOf(p)
      args[name] = t === "integer" || t === "number" ? Number(v) : v
    }
    setCalling(true)
    setCallError(null)
    setResult(null)
    try {
      setResult({ tool: tool.name, r: await call(tool.name, args) })
    } catch (err) {
      setCallError(messageOf(err))
    } finally {
      setCalling(false)
    }
  }

  async function switchAccess(next: Access) {
    let k = key
    if (next === "demo" && !k) {
      k = newKey()
      setKey(k)
    }
    setAccess(next)
    await connect(next, k)
  }

  async function rotateKey() {
    const k = newKey()
    setKey(k)
    setSaved([])
    setAccess("demo")
    await connect("demo", k)
  }

  // The guided story. It stops twice for the person to agree, as a real assistant should.
  const mark = (i: number, state: StepState, detail = "") => setSteps((s) => s.map((x, j) => (j === i ? { state, detail: detail || x.detail } : x)))
  async function step(i: number, run: () => Promise<string>) {
    mark(i, "active")
    await wait(250)
    try {
      mark(i, "done", await run())
      return true
    } catch (e) {
      mark(i, "error", messageOf(e))
      return false
    }
  }
  const expect = (r: CallResult) => {
    if (r.isError) throw new Error(textOf(r))
    return r
  }

  async function startStory() {
    setStoryBusy(true)
    setGate(null)
    story.current = {}
    setSteps(STORY.map(() => ({ state: "todo", detail: "" })))
    const ok =
      (await step(0, async () => {
        let k = key
        if (!k) { k = newKey(); setKey(k) }
        setAccess("demo")
        const c = await connect("demo", k)
        if (!c) throw new Error("Couldn't connect.")
        return `Sent Authorization: Bearer ${k.slice(0, 12)}…, got 8 tools.`
      })) &&
      (await step(1, async () => {
        const r = expect(await call("get_clinic_info", {}))
        return `Today in London is ${String(r.structuredContent?.today)}.`
      })) &&
      (await step(2, async () => {
        const r = expect(await call("find_slots", { service_id: "sports-massage", part_of_day: "evening", limit: 3 }))
        const slots = (r.structuredContent?.slots ?? []) as Slot[]
        if (!slots.length) throw new Error("No evening slots in the next week. Try again tomorrow.")
        story.current.slot = slots[0]
        return slots.map((s) => `${s.date} ${s.start} with ${s.practitioner}`).join(" · ")
      })) &&
      (await step(3, async () => {
        const r = expect(await call("propose_booking", { slot_id: story.current.slot!.slot_id, ...SAMPLE }))
        story.current.code = String(r.structuredContent?.confirmation_code)
        return textOf(r)
      }))
    setStoryBusy(false)
    if (ok) setGate("book")
  }

  async function approveBooking() {
    setGate(null)
    setStoryBusy(true)
    const ok =
      (await step(4, async () => {
        const r = expect(await call("confirm", { confirmation_code: story.current.code! }))
        story.current.reference = (r.structuredContent?.booking as { reference: string }).reference
        return textOf(r)
      })) &&
      (await step(5, async () => {
        const r = expect(await call("get_booking", { reference: story.current.reference!, patient_email: SAMPLE.patient_email }))
        return `Status: ${(r.structuredContent?.booking as { status: string }).status}.`
      })) &&
      (await step(6, async () => {
        const r = expect(await call("propose_cancellation", { reference: story.current.reference!, patient_email: SAMPLE.patient_email }))
        story.current.code = String(r.structuredContent?.confirmation_code)
        return textOf(r)
      }))
    setStoryBusy(false)
    if (ok) setGate("cancel")
  }

  async function approveCancel() {
    setGate(null)
    setStoryBusy(true)
    await step(7, async () => textOf(expect(await call("confirm", { confirmation_code: story.current.code! }))))
    setStoryBusy(false)
  }

  function decline(from: number) {
    setGate(null)
    setSteps((s) => s.map((x, j) => (j >= from ? { state: "skipped", detail: j === from ? "Sam said no, so confirm was never called. Nothing changed." : "" } : x)))
  }

  const slots = (result?.r.structuredContent?.slots ?? []) as Slot[]
  const code = result?.r.structuredContent?.confirmation_code as string | undefined
  const endpoint = `${origin}/api/mcp`

  return (
    <div className="pg-grid">
      <Flex direction="column" gap="5" style={{ minWidth: 0 }}>
        <Card size="3">
          <Heading as="h2" size="4" mb="3">Connection</Heading>
          <Flex direction="column" gap="3">
            <Box>
              <Text as="div" size="1" color="gray" mb="1">Endpoint</Text>
              <Code size="2" style={{ overflowWrap: "anywhere" }}>{endpoint}</Code>
            </Box>
            <Box>
              <Text as="div" size="1" color="gray" mb="1" id="access-label">Access</Text>
              <SegmentedControl.Root value={access} onValueChange={(v) => void switchAccess(v as Access)} aria-labelledby="access-label" size="3">
                <SegmentedControl.Item value="read">Read-only</SegmentedControl.Item>
                <SegmentedControl.Item value="demo">Demo key</SegmentedControl.Item>
              </SegmentedControl.Root>
            </Box>
            {access === "demo" ? (
              <Flex gap="2" align="end" wrap="wrap">
                <Box style={{ flex: "1 1 220px", minWidth: 0 }}>
                  <Text as="label" htmlFor="demo-key" size="1" color="gray">Your demo key (kept in this browser)</Text>
                  <TextField.Root id="demo-key" size="3" value={key} readOnly style={{ fontFamily: "var(--code-font-family)" }} />
                </Box>
                <Button type="button" size="3" variant="soft" color="gray" onClick={() => void rotateKey()}>New key</Button>
              </Flex>
            ) : (
              <Text size="2" color="gray">No key: only the read tools are offered. Switch to a demo key to book into a sandbox only you can see.</Text>
            )}
            <Flex align="center" gap="2" wrap="wrap">
              <Badge color={status.kind === "ok" ? "grass" : status.kind === "error" ? "tomato" : "gray"} variant="soft" size="2">
                {status.kind === "ok" ? "Connected" : status.kind === "busy" ? "Connecting" : status.kind === "error" ? "Error" : "Idle"}
              </Badge>
              <Text size="2" role="status" data-testid="connection-status">{status.text}</Text>
              {server ? <Text size="1" color="gray">({server})</Text> : null}
            </Flex>
          </Flex>
        </Card>

        <Card size="3">
          <Heading as="h2" size="4" mb="3">Tools</Heading>
          {tools.length === 0 ? <Text size="2" color="gray">{status.kind === "busy" ? "Loading the tool list…" : "Connect to list the tools."}</Text> : (
            <Flex direction="column" gap="2" role="group" aria-label="Choose a tool">
              {tools.map((t) => (
                <Button key={t.name} type="button" size="3" className="tool-btn" variant={t.name === tool?.name ? "solid" : "soft"} color={t.name === tool?.name ? "amber" : "gray"}
                  aria-pressed={t.name === tool?.name} onClick={() => pick(t.name, t.name === "find_slots" ? { service_id: "sports-massage", part_of_day: "evening", limit: "5" } : {})}>
                  <span style={{ fontFamily: "var(--code-font-family)", fontWeight: 500 }}>{t.name}</span>
                  {t.annotations?.destructiveHint ? <Badge color="tomato" variant="surface" ml="auto">acts</Badge> : t.annotations?.readOnlyHint ? null : <Badge variant="surface" ml="auto">proposes</Badge>}
                </Button>
              ))}
            </Flex>
          )}
        </Card>

        {tool ? (
          <Card size="3" id="tool-form" style={{ scrollMarginTop: 88 }}>
            <form onSubmit={submit} aria-labelledby="tool-form-title">
              <Heading as="h2" size="4" mb="1" id="tool-form-title" style={{ fontFamily: "var(--code-font-family)", fontWeight: 500 }}>{tool.name}</Heading>
              <Text as="p" size="2" color="gray" mb="4">{tool.description}</Text>
              <Flex direction="column" gap="3">
                {props.length === 0 ? <Text size="2" color="gray">No arguments.</Text> : null}
                {props.map(([name, p]) => {
                  const id = `arg-${name}`
                  const help = p.description ? `${id}-help` : undefined
                  const t = typeOf(p)
                  return (
                    <Box key={`${tool.name}-${name}`}>
                      <Text as="label" htmlFor={id} className="field-label" weight="medium">
                        {name}{required.has(name) ? <Text color="amber" aria-hidden="true"> *</Text> : null}{required.has(name) ? <span className="sr-only" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}> (required)</span> : null}
                      </Text>
                      {p.enum ? (
                        <Select.Root value={values[name] || (required.has(name) ? p.enum[0] : NONE)} onValueChange={(v) => setValues((s) => ({ ...s, [name]: v }))}>
                          <Select.Trigger id={id} aria-describedby={help} style={{ width: "100%", marginTop: 4 }} />
                          <Select.Content position="popper">
                            {required.has(name) ? null : <Select.Item value={NONE}>Not set</Select.Item>}
                            {p.enum.map((v) => <Select.Item key={v} value={v}>{v}</Select.Item>)}
                          </Select.Content>
                        </Select.Root>
                      ) : (
                        <TextField.Root id={id} size="3" mt="1" aria-describedby={help} required={required.has(name)}
                          type={t === "integer" || t === "number" ? "number" : p.format === "email" ? "email" : "text"}
                          inputMode={t === "integer" ? "numeric" : undefined} min={p.minimum} max={p.maximum}
                          value={values[name] ?? ""} onChange={(e) => setValues((s) => ({ ...s, [name]: e.target.value }))} />
                      )}
                      {p.description ? <Text as="p" id={help} size="1" color="gray" mt="1">{p.description}</Text> : null}
                    </Box>
                  )
                })}
                <Flex gap="3" wrap="wrap">
                  <Button type="submit" size="3" loading={calling} disabled={status.kind !== "ok"}>Call {tool.name}</Button>
                  {tool.name === "propose_booking" ? <Button type="button" size="3" variant="soft" color="gray" onClick={() => setValues((s) => ({ ...s, ...SAMPLE }))}>Fill sample patient</Button> : null}
                </Flex>
              </Flex>
            </form>

            <Box mt="4" aria-live="polite">
              {callError ? <Callout.Root color="tomato" role="alert"><Callout.Text>{callError}</Callout.Text></Callout.Root> : null}
              {result ? (
                <Flex direction="column" gap="3" data-testid="tool-result">
                  <Callout.Root color={result.r.isError ? "tomato" : "grass"} variant="surface">
                    <Callout.Text className="result">{result.r.isError ? "Tool error: " : ""}{textOf(result.r)}</Callout.Text>
                  </Callout.Root>
                  {slots.length ? (
                    <Flex direction="column" gap="2">
                      {slots.slice(0, 5).map((s) => (
                        <Flex key={s.slot_id} justify="between" align="center" gap="3" wrap="wrap">
                          <Text size="2">{s.date} {s.start}–{s.end}, {s.practitioner}</Text>
                          {access === "demo"
                            ? <Button type="button" size="3" variant="soft" onClick={() => pick("propose_booking", { slot_id: s.slot_id })}>Propose this slot</Button>
                            : null}
                        </Flex>
                      ))}
                      {access === "read" ? <Text size="1" color="gray">Switch to a demo key to propose one of these.</Text> : null}
                    </Flex>
                  ) : null}
                  {code ? <Button type="button" size="3" variant="soft" onClick={() => pick("confirm", { confirmation_code: code })}>Prepare confirm with {code}</Button> : null}
                  {result.r.structuredContent ? (
                    <details className="log-entry">
                      <summary>structuredContent</summary>
                      <pre className="code" tabIndex={0}>{JSON.stringify(result.r.structuredContent, null, 2)}</pre>
                    </details>
                  ) : null}
                </Flex>
              ) : null}
            </Box>
          </Card>
        ) : null}
      </Flex>

      <Flex direction="column" gap="5" style={{ minWidth: 0 }}>
        <Card size="3">
          <Flex justify="between" align="center" gap="3" wrap="wrap" mb="2">
            <Heading as="h2" size="4">Guided booking</Heading>
            <Button type="button" size="3" onClick={() => void startStory()} disabled={storyBusy}>{steps.some((s) => s.state !== "todo") ? "Run it again" : "Run the booking story"}</Button>
          </Flex>
          <Text as="p" size="2" color="gray" mb="4">Plays the assistant&apos;s part: finds a slot for Sam, proposes it, and stops until you confirm on Sam&apos;s behalf. Then the same for a cancellation.</Text>
          <ol style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 12 }} aria-label="Booking story steps">
            {STORY.map((label, i) => (
              <li key={label} className="step" data-testid={`story-step-${i}`} data-state={steps[i].state}>
                <span className="step-dot" data-state={steps[i].state} aria-hidden="true">{steps[i].state === "done" ? "✓" : steps[i].state === "error" ? "!" : i + 1}</span>
                <Box style={{ minWidth: 0 }}>
                  <Text as="div" size="2" weight="medium" color={steps[i].state === "todo" || steps[i].state === "skipped" ? "gray" : undefined}>
                    {label}<span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>{` (${steps[i].state === "todo" ? "not run" : steps[i].state})`}</span>
                  </Text>
                  {steps[i].detail ? <Text as="div" size="1" color={steps[i].state === "error" ? "tomato" : "gray"} className="result" mt="1">{steps[i].detail}</Text> : null}
                  {gate === "book" && i === 3 ? (
                    <Flex gap="2" mt="3" wrap="wrap">
                      <Button type="button" size="3" color="grass" onClick={() => void approveBooking()}>Sam agrees: confirm booking</Button>
                      <Button type="button" size="3" variant="soft" color="gray" onClick={() => decline(4)}>Sam says no</Button>
                    </Flex>
                  ) : null}
                  {gate === "cancel" && i === 6 ? (
                    <Flex gap="2" mt="3" wrap="wrap">
                      <Button type="button" size="3" color="tomato" onClick={() => void approveCancel()}>Sam agrees: confirm cancellation</Button>
                      <Button type="button" size="3" variant="soft" color="gray" onClick={() => decline(7)}>Keep the booking</Button>
                    </Flex>
                  ) : null}
                </Box>
              </li>
            ))}
          </ol>
        </Card>

        {access === "demo" && saved.length ? (
          <Card size="3">
            <Heading as="h2" size="4" mb="1">Your demo bookings</Heading>
            <Text as="p" size="1" color="gray" mb="3">Remembered in this browser for this key. The server keeps them for up to a day.</Text>
            <Flex direction="column" gap="2">
              {saved.map((b) => (
                <Flex key={b.reference} justify="between" align="center" gap="3" wrap="wrap">
                  <Box style={{ minWidth: 0 }}>
                    <Text as="div" size="2" style={{ fontFamily: "var(--code-font-family)" }}>{b.reference}</Text>
                    <Text as="div" size="1" color="gray">{b.summary}</Text>
                  </Box>
                  <Flex gap="2" align="center">
                    <Badge color={b.status === "confirmed" ? "grass" : "gray"} variant="soft">{b.status}</Badge>
                    <Button type="button" size="3" variant="soft" color="gray" disabled={!b.email} aria-label={`Look up ${b.reference}`} onClick={() => pick("get_booking", { reference: b.reference, patient_email: b.email })}>Look up</Button>
                  </Flex>
                </Flex>
              ))}
            </Flex>
          </Card>
        ) : null}

        <Card size="3">
          <Flex justify="between" align="center" gap="3" mb="3" wrap="wrap">
            <Heading as="h2" size="4">Wire log</Heading>
            <Button type="button" size="3" variant="soft" color="gray" onClick={() => setLogs([])} disabled={!logs.length}>Clear</Button>
          </Flex>
          <Text as="p" size="1" color="gray" mb="3">Every HTTP request the SDK client sent, newest first. Open one to see the JSON-RPC message and the reply.</Text>
          <Flex direction="column" gap="2" data-testid="wire-log">
            {logs.length === 0 ? <Text size="2" color="gray">Nothing yet.</Text> : null}
            {logs.map((l) => (
              <details key={l.id} className="log-entry">
                <summary>
                  <Badge color={l.status < 300 ? "grass" : l.status === 405 ? "gray" : "tomato"} variant="soft">{l.status}</Badge>
                  <span>{l.http} {l.label}</span>
                  <Text size="1" color="gray" ml="auto">{l.ms} ms</Text>
                </summary>
                <pre className="code" tabIndex={0} aria-label={`Request and response for ${l.label}`}>{`→ ${JSON.stringify(l.request ?? null, null, 2)}\n\n← ${l.response === undefined ? (l.status === 202 ? "202 Accepted (notification, no body)" : "(no JSON body)") : JSON.stringify(l.response, null, 2)}`}</pre>
              </details>
            ))}
          </Flex>
        </Card>
      </Flex>
    </div>
  )
}

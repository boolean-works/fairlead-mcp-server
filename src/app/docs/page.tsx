import { Badge, Box, Callout, Card, Code, Container, Flex, Heading, Separator, Table, Text } from "@radix-ui/themes"
import type { Metadata } from "next"
import Link from "next/link"
import { z } from "zod"
import { SiteFooter, SiteHeader } from "@/components/chrome"
import { CodeBlock } from "@/components/code"
import { INPUTS, TOOLS } from "@/lib/mcp/catalogue"
import { ENDPOINT, REPO } from "@/lib/site"

export const metadata: Metadata = {
  title: "Docs",
  description: "Connect Claude Code, Cursor, VS Code, the Claude apps or MCP Inspector to Fairlead, and the full reference for its eight tools, two resources and one prompt.",
}

const TOC = [
  ["quick-start", "Quick start"],
  ["connect", "Connect a client"],
  ["access", "Access and keys"],
  ["tools", "Tools"],
  ["resources", "Resources and prompts"],
  ["errors", "Errors and limits"],
  ["self-host", "Run your own"],
] as const

const KEY = "fl_demo_pick-any-16-chars"
const json = (v: unknown) => JSON.stringify(v, null, 2)
const schemaFor = (name: keyof typeof INPUTS) => {
  const s = z.toJSONSchema(z.object(INPUTS[name])) as { properties?: Record<string, unknown>; required?: string[] }
  return { type: "object", properties: s.properties ?? {}, ...(s.required?.length ? { required: s.required } : {}) }
}

const CURL = `curl -s ${ENDPOINT} \\
  -H 'content-type: application/json' \\
  -H 'accept: application/json, text/event-stream' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call",
       "params":{"name":"find_slots","arguments":{"service_id":"sports-massage","part_of_day":"evening","limit":3}}}'`

function H2({ id, children }: { id: string; children: React.ReactNode }) {
  return <Heading as="h2" size="6" id={id} mb="3" mt="2">{children}</Heading>
}

export default function Docs() {
  return (
    <>
      <SiteHeader current="docs" />
      <main id="main">
        <Container size="4" px={{ initial: "4", sm: "5" }} py={{ initial: "6", md: "8" }}>
          <div className="docs-grid">
            <nav className="toc" aria-label="On this page">
              <Text as="div" size="1" weight="medium" color="gray" mb="2" style={{ textTransform: "uppercase", letterSpacing: "0.06em" }}>On this page</Text>
              {TOC.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
            </nav>

            <article className="prose" style={{ minWidth: 0 }}>
              <span className="eyebrow">Documentation</span>
              <Heading as="h1" size="8" mt="2" mb="3">Fairlead docs</Heading>
              <Text as="p" size="3" mb="6">
                Fairlead is a remote MCP server for Thornbeck Physiotherapy, a fictional clinic in London. It speaks Streamable HTTP, needs no sign-up, and keeps every write behind a confirmation step.
              </Text>

              <H2 id="quick-start">Quick start</H2>
              <Flex direction="column" gap="3" mb="7">
                <CodeBlock label="Endpoint" code={ENDPOINT} />
                <Text as="p">Without an <Code>Authorization</Code> header you get the four read tools. Send <Code>Authorization: Bearer fl_demo_…</Code> with any 16 to 64 letters, digits, dashes or underscores after the prefix and you get all eight tools, in a sandbox only that key can see. Demo bookings last up to a day.</Text>
                <Text as="p">No client handy? The <Link className="plain-link" href="/playground">playground</Link> runs the official MCP TypeScript SDK in your browser and shows every JSON-RPC message.</Text>
              </Flex>

              <H2 id="connect">Connect a client</H2>
              <Flex direction="column" gap="5" mb="7">
                <Box>
                  <Heading as="h3" size="4" mb="2">Claude Code</Heading>
                  <CodeBlock code={`claude mcp add --transport http thornbeck ${ENDPOINT} \\\n  --header "Authorization: Bearer ${KEY}"`} label="Terminal" />
                  <Text as="p" size="2" mt="2">Leave off <Code>--header</Code> for read-only access. Then ask: “Find me a follow-up session with Amara next week.”</Text>
                </Box>
                <Box>
                  <Heading as="h3" size="4" mb="2">Claude apps (custom connector)</Heading>
                  <Text as="p" size="2">In Claude, open Settings, then Connectors, add a custom connector and paste the endpoint URL. Custom connectors sign in with OAuth rather than a fixed header, and this demo doesn&apos;t run an OAuth server, so you get the read-only tools there. Booking works from Claude Code, Cursor, VS Code or the playground.</Text>
                </Box>
                <Box>
                  <Heading as="h3" size="4" mb="2">Cursor</Heading>
                  <CodeBlock label="~/.cursor/mcp.json" code={json({ mcpServers: { thornbeck: { url: ENDPOINT, headers: { Authorization: `Bearer ${KEY}` } } } })} />
                </Box>
                <Box>
                  <Heading as="h3" size="4" mb="2">VS Code</Heading>
                  <CodeBlock label=".vscode/mcp.json" code={json({ servers: { thornbeck: { type: "http", url: ENDPOINT, headers: { Authorization: `Bearer ${KEY}` } } } })} />
                </Box>
                <Box>
                  <Heading as="h3" size="4" mb="2">MCP Inspector</Heading>
                  <CodeBlock label="Terminal" code={`npx @modelcontextprotocol/inspector --cli ${ENDPOINT} \\\n  --transport http --method tools/list`} />
                  <Text as="p" size="2" mt="2">Run it without <Code>--cli</Code> for the web UI, choose Streamable HTTP and paste the endpoint. The server allows cross-origin requests, so browser clients work.</Text>
                </Box>
                <Box>
                  <Heading as="h3" size="4" mb="2">Plain HTTP</Heading>
                  <CodeBlock label="curl" code={CURL} />
                  <Text as="p" size="2" mt="2">The server is stateless, so a single POST works without a session. Clients normally send <Code>initialize</Code> first, which the server answers too.</Text>
                </Box>
              </Flex>

              <H2 id="access">Access and keys</H2>
              <Card size="1" mb="3" style={{ overflowX: "auto" }}>
                <Table.Root size="2">
                  <Table.Header>
                    <Table.Row><Table.ColumnHeaderCell>Header</Table.ColumnHeaderCell><Table.ColumnHeaderCell>You get</Table.ColumnHeaderCell></Table.Row>
                  </Table.Header>
                  <Table.Body>
                    <Table.Row><Table.RowHeaderCell>None</Table.RowHeaderCell><Table.Cell>Four read tools. Write tools aren&apos;t registered at all.</Table.Cell></Table.Row>
                    <Table.Row><Table.RowHeaderCell><Code>Bearer fl_demo_…</Code></Table.RowHeaderCell><Table.Cell>All eight tools in a private sandbox for that key, kept up to a day.</Table.Cell></Table.Row>
                    <Table.Row><Table.RowHeaderCell>Bearer &lt;real key&gt;</Table.RowHeaderCell><Table.Cell>The shared live diary, for keys whose SHA-256 hash is in <Code>FAIRLEAD_API_KEYS</Code>.</Table.Cell></Table.Row>
                    <Table.Row><Table.RowHeaderCell>Anything else</Table.RowHeaderCell><Table.Cell>HTTP 401 with a JSON-RPC error that says what to send.</Table.Cell></Table.Row>
                  </Table.Body>
                </Table.Root>
              </Card>
              <Callout.Root color="amber" variant="surface" mb="7" role="note">
                <Callout.Text>Writes always take two calls. <Code>propose_booking</Code> or <Code>propose_cancellation</Code> returns a summary and a code; only <Code>confirm</Code> acts. Codes work once, expire after 10 minutes and only for the key that made them.</Callout.Text>
              </Callout.Root>

              <H2 id="tools">Tools</H2>
              <Text as="p" mb="4">Every tool returns a short text answer for the model and, where it helps, <Code>structuredContent</Code> matching its output schema. Times are London local time.</Text>
              <Flex direction="column" gap="5" mb="7">
                {TOOLS.map((t) => (
                  <Card key={t.name} size="2" id={`tool-${t.name}`}>
                    <Flex align="center" gap="3" wrap="wrap" mb="2">
                      <Heading as="h3" size="4" style={{ fontFamily: "var(--code-font-family)", fontWeight: 500 }}>{t.name}</Heading>
                      {t.needsKey ? <Badge color="amber" variant="soft">Needs a key</Badge> : <Badge color="grass" variant="soft">Open</Badge>}
                      {t.annotations.readOnlyHint ? <Badge color="gray" variant="outline">readOnlyHint</Badge> : null}
                      {t.annotations.destructiveHint ? <Badge color="tomato" variant="outline">destructiveHint</Badge> : null}
                    </Flex>
                    <Text as="p" size="2" mb="3">{t.description}</Text>
                    <CodeBlock label="inputSchema" code={json(schemaFor(t.name))} copy={false} />
                  </Card>
                ))}
              </Flex>

              <H2 id="resources">Resources and prompts</H2>
              <Flex direction="column" gap="2" mb="7">
                <Text as="p"><Code>thornbeck://clinic/policies</Code>: the booking and cancellation rules, as Markdown.</Text>
                <Text as="p"><Code>thornbeck://clinic/services</Code>: services, lengths and prices, as JSON.</Text>
                <Text as="p"><Code>book_appointment</Code> (prompt, argument <Code>request</Code>): walks a model through finding a time and getting a yes before it books.</Text>
              </Flex>

              <H2 id="errors">Errors and limits</H2>
              <Flex direction="column" gap="2" mb="7">
                <Text as="p">Business problems come back as tool results with <Code>isError: true</Code> and a sentence the model can act on, such as “That time has just been taken. Call find_slots again for current times.” Invalid arguments are rejected against the input schema before any tool runs.</Text>
                <Text as="p">Bookings need 2 hours&apos; notice and open 28 days ahead. <Code>find_slots</Code> searches up to 14 days per call and returns up to 20 slots. A demo key holds up to 40 bookings.</Text>
                <Text as="p">Each address gets 90 requests a minute per server instance; beyond that the server answers HTTP 429. Request bodies are capped at 64 KB.</Text>
              </Flex>

              <H2 id="self-host">Run your own</H2>
              <Text as="p" mb="3">Clone the <a className="plain-link" href={REPO}>repository</a>, then <Code>pnpm install</Code> and <Code>pnpm dev</Code>. The MCP endpoint is <Code>/api/mcp</Code> (also <Code>/mcp</Code>). Everything works with no configuration.</Text>
              <Card size="1" style={{ overflowX: "auto" }}>
                <Table.Root size="2">
                  <Table.Header>
                    <Table.Row><Table.ColumnHeaderCell>Variable</Table.ColumnHeaderCell><Table.ColumnHeaderCell>Purpose</Table.ColumnHeaderCell></Table.Row>
                  </Table.Header>
                  <Table.Body>
                    <Table.Row><Table.RowHeaderCell><Code>FAIRLEAD_API_KEYS</Code></Table.RowHeaderCell><Table.Cell>Comma-separated SHA-256 hashes of real keys. Make one with <Code>printf %s &quot;$KEY&quot; | shasum -a 256</Code>.</Table.Cell></Table.Row>
                    <Table.Row><Table.RowHeaderCell><Code>UPSTASH_REDIS_REST_URL</Code>, <Code>UPSTASH_REDIS_REST_TOKEN</Code></Table.RowHeaderCell><Table.Cell>Durable storage in Upstash Redis. Without them, bookings and codes live in Vercel&apos;s Runtime Cache (in memory when run locally).</Table.Cell></Table.Row>
                    <Table.Row><Table.RowHeaderCell><Code>NEXT_PUBLIC_SITE_URL</Code></Table.RowHeaderCell><Table.Cell>The public URL shown in these docs.</Table.Cell></Table.Row>
                  </Table.Body>
                </Table.Root>
              </Card>
              <Separator size="4" my="6" />
              <Text as="p" size="2">Thornbeck Physiotherapy, its staff, phone number and email are made up for this demo.</Text>
            </article>
          </div>
        </Container>
      </main>
      <SiteFooter />
    </>
  )
}

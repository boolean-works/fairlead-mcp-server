import { Badge, Box, Button, Card, Container, Flex, Grid, Heading, Section, Table, Text } from "@radix-ui/themes"
import Link from "next/link"
import { SiteFooter, SiteHeader } from "@/components/chrome"
import { CopyButton } from "@/components/copy-button"
import { CodeBlock } from "@/components/code"
import { CLINIC, money, SERVICES } from "@/lib/clinic/data"
import { TOOLS } from "@/lib/mcp/catalogue"
import { ENDPOINT, STUDIO } from "@/lib/site"

const SAFETY = [
  { title: "Read-only by default", body: "Without a key the server only lists four tools: clinic details, services, practitioners and free slots. The write tools aren't hidden behind a flag; they're never registered." },
  { title: "Nothing changes on the first call", body: "propose_booking and propose_cancellation return a summary and a code. Only confirm acts, so the assistant has to show the person what will happen, fee included, and wait for a yes." },
  { title: "Codes that can't be replayed", body: "A confirmation code works once, expires after 10 minutes, belongs to the key that made it, and confirm re-checks the slot before booking." },
  { title: "Honest tool hints", body: "Every tool carries MCP annotations (readOnlyHint, destructiveHint), so clients like Claude can ask before running anything that writes." },
  { title: "Keys never stored in plain text", body: "Real API keys are configured as SHA-256 hashes. Demo keys get a private sandbox each, so one visitor can't see another's bookings." },
  { title: "Built for serverless", body: "Stateless Streamable HTTP: any instance can answer any request. The diary is deterministic, and pending codes live in a shared cache." },
]

export default function Home() {
  return (
    <>
      <SiteHeader current="home" />
      <main id="main">
        <div className="hero">
          <Container size="4" px={{ initial: "4", sm: "5" }}>
            <Section size={{ initial: "2", md: "3" }}>
              <Grid columns={{ initial: "1", md: "1.1fr 0.9fr" }} gap={{ initial: "7", md: "9" }} align="center">
                <Flex direction="column" gap="5" style={{ minWidth: 0 }}>
                  <span className="eyebrow">Remote MCP server · live demo</span>
                  <Heading as="h1" size={{ initial: "8", sm: "9" }} style={{ letterSpacing: "-0.03em", lineHeight: 1.05 }}>
                    Let AI assistants book appointments, with the person in charge.
                  </Heading>
                  <Text as="p" size={{ initial: "3", sm: "4" }} color="gray" style={{ maxWidth: 620 }}>
                    Fairlead puts a sample physiotherapy clinic&apos;s diary behind the Model Context Protocol. Claude, Cursor and any MCP client can find free times and, with a key, book or cancel. Every change waits for the person to confirm.
                  </Text>
                  <Box>
                    <Text as="div" size="2" color="gray" mb="2" id="endpoint-label">Endpoint (Streamable HTTP, no sign-up)</Text>
                    <div className="endpoint" aria-labelledby="endpoint-label">
                      <code>{ENDPOINT}</code>
                      <CopyButton text={ENDPOINT} label="Copy endpoint URL" />
                    </div>
                  </Box>
                  <Flex gap="3" wrap="wrap">
                    <Button asChild size="3"><Link href="/playground">Try it in the browser</Link></Button>
                    <Button asChild size="3" variant="soft" color="gray"><Link href="/docs">Read the docs</Link></Button>
                  </Flex>
                </Flex>

                <Card size="3" style={{ minWidth: 0 }}>
                  <Flex justify="between" align="center" mb="4" gap="3" wrap="wrap">
                    <Text size="2" weight="medium">Claude, connected to Fairlead</Text>
                    <Badge color="gray" variant="soft">Illustrative</Badge>
                  </Flex>
                  <div className="trace" aria-label="Example exchange between a person, an assistant and the server">
                    <div className="msg user">Can I get a sports massage on Thursday evening?</div>
                    <div className="call"><b>find_slots</b> service_id: &quot;sports-massage&quot;, part_of_day: &quot;evening&quot; → 3 slots</div>
                    <div className="msg bot">Ellis Moran has 17:30, 18:15 or 19:00 on Thursday. Which suits you?</div>
                    <div className="msg user">18:15. Sam Carter, sam@example.com</div>
                    <div className="call"><b>propose_booking</b> slot_id: &quot;ellis~…~1815~sports-massage&quot; → C-4KQ9TZ</div>
                    <div className="gate">Not booked yet: waiting for Sam to agree</div>
                    <div className="msg bot">Sports massage with Ellis Moran, Thursday 18:15–19:00, £60. Shall I book it?</div>
                    <div className="msg user">Yes please.</div>
                    <div className="call"><b>confirm</b> confirmation_code: &quot;C-4KQ9TZ&quot; → TB-7KQ2MZ</div>
                  </div>
                  <Text as="p" size="1" color="gray" mt="4">Run the same flow for real in the playground.</Text>
                </Card>
              </Grid>
            </Section>
          </Container>
        </div>

        <Container size="4" px={{ initial: "4", sm: "5" }}>
          <Section size="2" id="tools">
            <Heading as="h2" size="7" mb="2">Eight tools, two of them gated twice</Heading>
            <Text as="p" color="gray" mb="5" style={{ maxWidth: 680 }}>
              The reference in the docs is generated from the same definitions the server registers, so it can&apos;t drift.
            </Text>
            <Card size="1" style={{ overflowX: "auto" }}>
              <Table.Root size="2">
                <Table.Header>
                  <Table.Row>
                    <Table.ColumnHeaderCell>Tool</Table.ColumnHeaderCell>
                    <Table.ColumnHeaderCell>What it does</Table.ColumnHeaderCell>
                    <Table.ColumnHeaderCell>Access</Table.ColumnHeaderCell>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {TOOLS.map((t) => (
                    <Table.Row key={t.name}>
                      <Table.RowHeaderCell><Text style={{ fontFamily: "var(--code-font-family)" }} size="2">{t.name}</Text></Table.RowHeaderCell>
                      <Table.Cell><Text size="2" color="gray">{t.title}</Text></Table.Cell>
                      <Table.Cell>
                        {t.needsKey
                          ? <Badge color={t.annotations.destructiveHint ? "tomato" : "amber"} variant="soft">{t.annotations.readOnlyHint ? "Key, read" : t.annotations.destructiveHint ? "Key, acts" : "Key, proposes"}</Badge>
                          : <Badge color="grass" variant="soft">Open, read</Badge>}
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Root>
            </Card>
          </Section>

          <Section size="2">
            <Heading as="h2" size="7" mb="5">Safe enough to point a model at</Heading>
            <Grid columns={{ initial: "1", sm: "2", lg: "3" }} gap="4">
              {SAFETY.map((s) => (
                <Card key={s.title} size="2">
                  <Heading as="h3" size="4" mb="2">{s.title}</Heading>
                  <Text as="p" size="2" color="gray">{s.body}</Text>
                </Card>
              ))}
            </Grid>
          </Section>

          <Section size="2">
            <Grid columns={{ initial: "1", md: "2" }} gap="6" align="start">
              <Flex direction="column" gap="3" style={{ minWidth: 0 }}>
                <Heading as="h2" size="7">Connect in one line</Heading>
                <Text as="p" color="gray">
                  Add it to Claude Code with read-only access, or invent a demo key (fl_demo_ and 16 or more letters) to book into your own private sandbox.
                </Text>
                <CodeBlock label="Claude Code, read-only" code={`claude mcp add --transport http thornbeck ${ENDPOINT}`} />
                <CodeBlock label="Claude Code, with a demo key" code={`claude mcp add --transport http thornbeck ${ENDPOINT} \\\n  --header "Authorization: Bearer fl_demo_pick-any-16-chars"`} />
                <Text as="p" size="2" color="gray">Cursor, VS Code, the Claude apps and MCP Inspector are covered in the <Link className="plain-link" href="/docs#connect">connection guide</Link>.</Text>
              </Flex>
              <Card size="3" style={{ minWidth: 0 }}>
                <Heading as="h2" size="5" mb="1">The sample clinic</Heading>
                <Text as="p" size="2" color="gray" mb="4">{CLINIC.name}, {CLINIC.area}. Four practitioners, five services, a diary about half full, and real rules: 2 hours&apos; notice, 28 days ahead, half the fee to cancel inside 24 hours.</Text>
                <Flex direction="column" gap="2">
                  {SERVICES.map((s) => (
                    <Flex key={s.id} justify="between" gap="3">
                      <Text size="2">{s.name}</Text>
                      <Text size="2" color="gray" style={{ whiteSpace: "nowrap" }}>{s.minutes} min · {money(s.pricePence)}</Text>
                    </Flex>
                  ))}
                </Flex>
              </Card>
            </Grid>
          </Section>

          <Section size="2">
            <Card size="4" style={{ background: "linear-gradient(135deg, var(--amber-a3), transparent 60%), var(--gray-2)" }}>
              <Flex direction={{ initial: "column", md: "row" }} gap="5" justify="between" align={{ initial: "start", md: "center" }}>
                <Box style={{ maxWidth: 640 }}>
                  <Heading as="h2" size="6" mb="2">Want this for your booking system, CRM or stock?</Heading>
                  <Text as="p" color="gray">Boolean Works builds MCP servers that put your own systems in front of AI assistants, with the same guard rails: read-only first, confirm before writes, keys you control.</Text>
                </Box>
                <Button asChild size="3"><a href={STUDIO}>Talk to Boolean Works</a></Button>
              </Flex>
            </Card>
          </Section>
        </Container>
      </main>
      <SiteFooter />
    </>
  )
}

import { Container, Heading, Text } from "@radix-ui/themes"
import type { Metadata } from "next"
import { z } from "zod"
import { SiteFooter, SiteHeader } from "@/components/chrome"
import { INPUTS, TOOLS } from "@/lib/mcp/catalogue"
import { Playground, type Tool } from "./playground"

/** The read-only tools, from the same definitions the server registers, so the page doesn't jump when the live list arrives. */
const PREVIEW: Tool[] = TOOLS.filter((t) => !t.needsKey).map((t) => ({
  name: t.name, title: t.title, description: t.description, annotations: t.annotations,
  inputSchema: z.toJSONSchema(z.object(INPUTS[t.name])) as Tool["inputSchema"],
}))

export const metadata: Metadata = {
  title: "Playground",
  description: "Call Fairlead's MCP tools from your browser with the official MCP TypeScript SDK, run a guided booking with confirmation steps, and watch every JSON-RPC message.",
}

export default function PlaygroundPage() {
  return (
    <>
      <SiteHeader current="playground" />
      <main id="main">
        <Container size="4" px={{ initial: "4", sm: "5" }} py={{ initial: "6", md: "7" }}>
          <span className="eyebrow">Playground</span>
          <Heading as="h1" size="8" mt="2" mb="2">Call the tools yourself</Heading>
          <Text as="p" size="3" color="gray" mb="6" style={{ maxWidth: 720 }}>
            This page is an MCP client. It loads the official TypeScript SDK, connects to <code>/api/mcp</code> over Streamable HTTP and shows each message on the wire. Bookings made here go into a sandbox only your key can see.
          </Text>
          <Playground initialTools={PREVIEW} />
        </Container>
      </main>
      <SiteFooter />
    </>
  )
}

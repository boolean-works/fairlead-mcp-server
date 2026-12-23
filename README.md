# Fairlead

**Live:** https://fairlead-mcp-server.vercel.app · **MCP endpoint:** `https://fairlead-mcp-server.vercel.app/api/mcp`

![Fairlead](screenshots/cover.png)

## What it does

Fairlead is a remote MCP (Model Context Protocol) server that lets AI assistants work with a booking system safely. It exposes the diary of Thornbeck Physiotherapy, a fictional clinic in London, as tools. Claude, Cursor, VS Code or any MCP client can find free appointment times without a key. With a key they can book and cancel, and every change waits for the person to say yes.

It comes with docs generated from the server's own tool definitions, and a browser playground that runs the official MCP TypeScript SDK and shows every JSON-RPC message.

- **Eight tools.** `get_clinic_info`, `list_services`, `list_practitioners` and `find_slots` are open. `get_booking`, `propose_booking`, `propose_cancellation` and `confirm` need a key. There are also two resources (policies and services) and a `book_appointment` prompt.
- **Read-only by default.** Without an `Authorization` header the write tools aren't registered at all, so a client can't even see them.
- **Two-step writes.** `propose_booking` and `propose_cancellation` return a summary and a code such as `C-4KQ9TZ`. Only `confirm` changes anything. Codes work once, expire after 10 minutes, belong to the key that made them, and `confirm` re-checks the slot before it books.
- **Honest tool hints.** Each tool carries MCP annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`), so clients can ask before running anything that writes.
- **Keys.** Anyone can make up a demo key (`fl_demo_` plus 16–64 letters, digits, `-` or `_`) and gets a private sandbox that no other key can see. Real keys are configured as SHA-256 hashes, so the deployment never holds them in plain text.
- **Real clinic rules.** Four practitioners with their own days and services, a diary about half full, opening hours with a lunch break, bank holidays in England worked out by formula (Easter included), 2 hours' notice, bookings up to 28 days ahead, and half the price to cancel inside 24 hours.
- **Stateless Streamable HTTP.** A fresh server per request with JSON responses, so any serverless instance can answer any call. Cross-origin requests are allowed, so browser clients such as MCP Inspector work.

### How a booking stays safe

1. The caller's key decides the tool list. No key, no write tools.
2. `propose_booking` checks the slot against the rules and the caller's own bookings, stores a pending action under a single-use code, and returns a summary that starts "Not booked yet".
3. The assistant shows the person the summary, fee included, and waits.
4. `confirm` takes the code once, checks the slot again, then writes the booking.
5. Business problems come back as tool errors written for the model ("That time has just been taken. Call find_slots again for current times."). Arguments that don't match the input schema are rejected before any tool runs.

## Screens

| | |
|---|---|
| ![Landing page](screenshots/desktop-home.png) | ![Guided booking waiting for consent](screenshots/desktop-story.png) |
| ![Wire log](screenshots/desktop-log.png) | ![Tool reference](screenshots/desktop-docs-tools.png) |
| ![Calling a tool by hand](screenshots/desktop-manual.png) | ![Booking and cancellation done](screenshots/desktop-story-done.png) |

Also: [full landing page](screenshots/desktop-home-full.png) · [docs](screenshots/desktop-docs.png) · [tool table](screenshots/desktop-home-tools.png). Mobile: [home](screenshots/mobile-home.png) · [docs](screenshots/mobile-docs.png) · [guided booking](screenshots/mobile-story.png) · [wire log](screenshots/mobile-log.png). There's also a [28-second walkthrough](screenshots/walkthrough.mp4).

## Connect

```bash
# Claude Code, read-only
claude mcp add --transport http thornbeck https://fairlead-mcp-server.vercel.app/api/mcp

# Claude Code, with a demo key you make up
claude mcp add --transport http thornbeck https://fairlead-mcp-server.vercel.app/api/mcp \
  --header "Authorization: Bearer fl_demo_pick-any-16-chars"

# MCP Inspector
npx @modelcontextprotocol/inspector --cli https://fairlead-mcp-server.vercel.app/api/mcp --transport http --method tools/list
```

Cursor (`~/.cursor/mcp.json`) and VS Code (`.vscode/mcp.json`) configs are in the [docs](https://fairlead-mcp-server.vercel.app/docs#connect). In the Claude apps, add a custom connector with the endpoint URL. Custom connectors sign in with OAuth rather than a fixed header, and this demo doesn't run an OAuth server, so you get the read-only tools there.

## Stack

- **Framework:** Next.js 16.5 (App Router, Cache Components), React 19.3, TypeScript strict
- **MCP:** `@modelcontextprotocol/sdk` 1.32: `McpServer` with `WebStandardStreamableHTTPServerTransport` on the server, `Client` with `StreamableHTTPClientTransport` in the playground and the tests
- **UI:** Radix Themes 3 (dark, amber accent, sand greys) with IBM Plex Sans and Plex Mono, importing only the colour scales it uses
- **Validation:** zod 4. The same schemas drive the server's input checks, the docs and the playground forms
- **Storage:** Vercel Runtime Cache by default, Upstash Redis when configured
- **Tests:** Node's test runner (29 tests) and Playwright (17 tests, desktop and mobile, local and production)

## Architecture

```mermaid
flowchart LR
  C[MCP client<br/>Claude · Cursor · VS Code · Inspector] -- POST JSON-RPC --> R[/api/mcp<br/>rate limit · CORS/]
  P[Playground<br/>official SDK client] -- POST JSON-RPC --> R
  R --> A{identify key}
  A -- none --> RO[read tools only]
  A -- fl_demo_… --> D[sandbox per key]
  A -- hashed real key --> L[live diary]
  RO --> S[McpServer<br/>per request]
  D --> S
  L --> S
  S --> B[bookings.ts<br/>propose · confirm]
  B --> SC[schedule.ts<br/>deterministic diary · rules · bank holidays]
  B --> ST[(Store)]
  ST --- RC[Runtime Cache]
  ST --- UP[Upstash Redis]
  CAT[catalogue.ts<br/>tool specs + zod] --> S
  CAT --> DOC[/docs/]
```

- `src/lib/mcp/catalogue.ts` describes every tool once: name, title, description, annotations and input schema. The server registers from it and the docs render from it, so the reference can't drift.
- `src/lib/mcp/server.ts` builds a server for one request and registers only the tools the caller may use.
- `src/lib/clinic/schedule.ts` generates the clinic's existing appointments from a seeded random generator, so every instance sees the same diary without a database. Demo bookings are layered on top, per key.
- `src/lib/clinic/bookings.ts` holds the business logic with no protocol in it: propose, confirm, cancellation fees, lookups.
- `src/lib/store.ts` is the storage interface. Vercel's Runtime Cache is fast but isn't a database: a read that lands on another instance within a few hundred milliseconds of a write can miss it. On production, about 1 in 5 lookups made straight after a booking missed it at first. The fix uses the fact that bookings are never deleted and a cancellation is final: the store merges lists on every read and write, each instance remembers its own recent writes, and lookups that should succeed retry for up to 1.5 seconds. After the fix there were 0 misses in 35 measured runs.

## Run

```bash
pnpm install
pnpm dev                    # http://localhost:3000, endpoint at /api/mcp (also /mcp)
pnpm test:unit              # clinic rules, bank holidays, bookings, keys, and the SDK client against the route
pnpm build && pnpm test:e2e # Playwright against a local production build on :3995
BASE_URL=https://fairlead-mcp-server.vercel.app pnpm test:e2e
pnpm shots                  # screenshots, walkthrough, covers
```

## Environment

None are needed. The live demo runs with none set.

| Variable | Needed for | Without it |
|---|---|---|
| `FAIRLEAD_API_KEYS` | Real keys that share the live diary: comma-separated SHA-256 hashes (`printf %s "$KEY" \| shasum -a 256`) | Only demo keys and read-only access |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Durable, strictly consistent storage | Vercel Runtime Cache (in memory when run locally); demo bookings last up to a day |
| `NEXT_PUBLIC_SITE_URL` | The public URL shown in the docs | `https://fairlead-mcp-server.vercel.app` |

## Lighthouse

Mobile, measured on the live site:

| Page | Performance | Accessibility | Best practices | SEO |
|---|---|---|---|---|
| `/` | 100 | 100 | 100 | 100 |
| `/docs` | 100 | 100 | 100 | 100 |
| `/playground` | 98 | 100 | 100 | 100 |

## Limits, stated plainly

- **The Upstash adapter is unverified.** It follows Upstash's REST API but hasn't been run, because this deployment has no Upstash account. The Runtime Cache path is the one that's live and tested.
- **The Runtime Cache is not a database.** Entries can be evicted, and consistency between instances relies on the merge-and-retry approach above. Two writes to the same demo key within a few hundred milliseconds, from different instances, could still race. Use Upstash for anything real.
- **No OAuth.** Keys are bearer tokens. The Claude apps' custom connectors expect OAuth, so they only get the read-only tools.
- **Client configs were checked with the MCP Inspector CLI and the official SDK client**, not run inside Claude Code, Cursor or VS Code. They follow each tool's documented format.
- **Rate limits live in memory** (90 requests a minute per address, per instance).
- **Bank holidays** follow the England and Wales rules, with weekend substitutes. One-off holidays, such as a coronation, aren't included.

## Image credits

No photographs are used. The Fairlead mark and the covers were drawn for this project. IBM Plex Sans and Plex Mono are used under the SIL Open Font License. Radix Themes is MIT. Thornbeck Physiotherapy, its practitioners, its phone number (an Ofcom drama number) and its @example.com address are fictional.

---

Built by Boolean Works — [booleanworks.com](https://booleanworks.com) — available for projects like this.

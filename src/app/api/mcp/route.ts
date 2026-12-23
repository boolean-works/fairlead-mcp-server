import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
import { identify } from "@/lib/mcp/auth"
import { buildServer } from "@/lib/mcp/server"
import { overLimit } from "@/lib/rate-limit"
import { getStore } from "@/lib/store"

/**
 * The MCP endpoint: Streamable HTTP, stateless (a fresh server per request,
 * JSON responses, no session to lose between serverless instances). Auth is
 * a bearer header, never a cookie, so allowing any origin is safe and lets
 * browser-based clients such as the MCP Inspector connect.
 */
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, GET, DELETE, OPTIONS",
  "access-control-allow-headers": "content-type, authorization, mcp-session-id, mcp-protocol-version, last-event-id",
  "access-control-expose-headers": "mcp-session-id, mcp-protocol-version",
  "access-control-max-age": "86400",
}

function withCors(res: Response): Response {
  const headers = new Headers(res.headers)
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v)
  headers.set("cache-control", "no-store")
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
}

const rpcError = (status: number, code: number, message: string) =>
  withCors(Response.json({ jsonrpc: "2.0", error: { code, message }, id: null }, { status }))

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local"
  if (overLimit(ip)) return rpcError(429, -32000, "Too many requests. Wait a minute and try again.")
  const caller = identify(request.headers.get("authorization"))
  if ("error" in caller) return rpcError(401, -32001, caller.error)

  const server = buildServer({ store: getStore(), ns: caller.ns, now: new Date() })
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true, maxRequestBodySize: 64 * 1024 })
  await server.connect(transport)
  try {
    return withCors(await transport.handleRequest(request))
  } finally {
    await server.close()
  }
}

/** Stateless: there is no server-to-client stream to open, and no session to end. */
const notAllowed = () => withCors(new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed. This server is stateless: send JSON-RPC with POST." }, id: null }), { status: 405, headers: { allow: "POST, OPTIONS", "content-type": "application/json" } }))
export const GET = notAllowed
export const DELETE = notAllowed

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS })
}

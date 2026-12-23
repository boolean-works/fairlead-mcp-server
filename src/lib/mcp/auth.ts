import "server-only"
import { createHash } from "node:crypto"

/**
 * Who is calling. No key: read-only. A demo key (fl_demo_ followed by 16+
 * characters, made up by the caller) gets a private sandbox that nobody else
 * can see. Real keys are listed in FAIRLEAD_API_KEYS as SHA-256 hashes, so the
 * deployment never holds them in plain text, and share the "live" diary.
 */
export type Caller = { mode: "read-only"; ns: null } | { mode: "demo"; ns: string } | { mode: "live"; ns: "live" }

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex")
export const DEMO_KEY = /^fl_demo_[A-Za-z0-9_-]{16,64}$/

export function identify(authorization: string | null): Caller | { error: string } {
  if (!authorization) return { mode: "read-only", ns: null }
  const m = /^Bearer\s+(\S+)$/i.exec(authorization.trim())
  if (!m) return { error: "Use Authorization: Bearer <key>." }
  const key = m[1]
  if (DEMO_KEY.test(key)) return { mode: "demo", ns: `demo:${sha256(key).slice(0, 32)}` }
  const live = (process.env.FAIRLEAD_API_KEYS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)
  if (live.includes(sha256(key))) return { mode: "live", ns: "live" }
  return { error: "That API key isn't recognised. Leave the header off for read-only access, or use a demo key: fl_demo_ followed by 16 or more letters and digits." }
}

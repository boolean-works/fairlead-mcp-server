import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { it } from "node:test"
import { identify } from "./auth"

it("sorts callers into read-only, demo and live", () => {
  assert.deepEqual(identify(null), { mode: "read-only", ns: null })
  const demo = identify("Bearer fl_demo_abcdefghijklmnop")
  assert.equal("mode" in demo && demo.mode, "demo")
  assert.match((demo as { ns: string }).ns, /^demo:[0-9a-f]{32}$/)
  assert.deepEqual(identify("bearer fl_demo_abcdefghijklmnop"), demo, "scheme is case-insensitive")
  assert.notDeepEqual(identify("Bearer fl_demo_abcdefghijklmnoq"), demo, "each key has its own sandbox")
  assert.ok("error" in identify("Bearer fl_demo_short"))
  assert.ok("error" in identify("Basic abc"))
  assert.ok("error" in identify("Bearer sk_live_real"))
})

it("accepts real keys only by hash", () => {
  const key = "fl_live_unit-test-only" // gitleaks:allow (made-up key for this test)
  process.env.FAIRLEAD_API_KEYS = ` ${createHash("sha256").update(key).digest("hex").toUpperCase()} , other`
  try {
    assert.deepEqual(identify(`Bearer ${key}`), { mode: "live", ns: "live" })
    assert.ok("error" in identify("Bearer fl_live_wrong"))
  } finally {
    delete process.env.FAIRLEAD_API_KEYS
  }
})

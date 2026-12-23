import { expect, test } from "@playwright/test"
import { openPlayground, runStory, useDemoKey } from "./helpers"

test("the landing page explains the server and links onward", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Let AI assistants book appointments/)
  await expect(page.locator(".endpoint code")).toHaveText(/\/api\/mcp$/)
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(9)
  await expect(page.getByRole("contentinfo")).toContainText("Fairlead is a Boolean Works product · booleanworks.com")
  await expect(page.getByRole("contentinfo")).toContainText("Business details shown are sample content.")
  await page.getByRole("link", { name: "Try it in the browser" }).click()
  await expect(page).toHaveURL(/\/playground$/)
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Call the tools yourself")
})

test("the docs list every tool with its schema and every client", async ({ page }) => {
  await page.goto("/docs")
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Fairlead docs")
  for (const name of ["get_clinic_info", "list_services", "list_practitioners", "find_slots", "get_booking", "propose_booking", "propose_cancellation", "confirm"]) {
    await expect(page.getByRole("heading", { level: 3, name, exact: true })).toBeVisible()
  }
  await expect(page.locator("#tool-find_slots pre")).toContainText('"part_of_day"')
  for (const client of ["Claude Code", "Claude apps (custom connector)", "Cursor", "VS Code", "MCP Inspector", "Plain HTTP"]) {
    await expect(page.getByRole("heading", { level: 3, name: client, exact: true })).toBeVisible()
  }
  await page.getByRole("navigation", { name: "On this page" }).getByRole("link", { name: "Errors and limits" }).click()
  await expect(page).toHaveURL(/#errors$/)
})

test("read-only access lists four tools and finds slots", async ({ page }) => {
  await openPlayground(page)
  await expect(page.getByRole("group", { name: "Choose a tool" }).getByRole("button")).toHaveCount(4)
  await page.getByRole("button", { name: "Call find_slots" }).click()
  const result = page.getByTestId("tool-result")
  await expect(result).toContainText(/free slots?/)
  await expect(result).toContainText("Switch to a demo key to propose one of these.")
  await expect(page.getByTestId("wire-log")).toContainText("POST tools/call find_slots")
  await expect(page.getByTestId("wire-log")).toContainText("POST initialize")
})

test("a demo key unlocks the write tools and survives a reload", async ({ page }) => {
  await openPlayground(page)
  await useDemoKey(page)
  const key = await page.getByLabel("Your demo key (kept in this browser)").inputValue()
  expect(key).toMatch(/^fl_demo_[a-z2-9]{20}$/)
  await page.reload()
  await expect(page.getByTestId("connection-status")).toHaveText(/Connected, demo key: 8 tools/)
  await expect(page.getByLabel("Your demo key (kept in this browser)")).toHaveValue(key)
})

test("the guided story books and cancels, stopping for consent each time", async ({ page }) => {
  await openPlayground(page)
  await runStory(page)
  const saved = page.getByRole("heading", { name: "Your demo bookings" }).locator("..")
  await expect(saved).toContainText(/TB-[A-Z2-9]{6}/)
  await expect(saved).toContainText("cancelled")
  await expect(page.getByTestId("wire-log")).toContainText("POST tools/call confirm")
})

test("declining at the gate books nothing", async ({ page }) => {
  await openPlayground(page)
  await page.getByRole("button", { name: "Run the booking story" }).click()
  await page.getByRole("button", { name: "Sam says no" }).click()
  await expect(page.getByTestId("story-step-4")).toContainText("confirm was never called")
  await expect(page.getByTestId("story-step-4")).toHaveAttribute("data-state", "skipped")
  await expect(page.getByRole("heading", { name: "Your demo bookings" })).toHaveCount(0)
})

test("a booking by hand: slot, proposal, confirm, lookup", async ({ page }) => {
  await openPlayground(page)
  await useDemoKey(page)
  await page.getByRole("button", { name: "find_slots", exact: true }).click()
  await page.getByRole("combobox", { name: /^service_id/ }).click()
  await page.getByRole("option", { name: "follow-up" }).click()
  await page.getByRole("button", { name: "Call find_slots" }).click()
  await page.getByRole("button", { name: "Propose this slot" }).first().click()
  await expect(page.getByRole("heading", { level: 2, name: "propose_booking" })).toBeVisible()
  await expect(page.getByLabel(/^slot_id/)).toHaveValue(/~follow-up$/)
  await page.getByRole("button", { name: "Fill sample patient" }).click()
  await page.getByRole("button", { name: "Call propose_booking" }).click()
  await expect(page.getByTestId("tool-result")).toContainText("Not booked yet.")
  await page.getByRole("button", { name: /^Prepare confirm with C-/ }).click()
  await page.getByRole("button", { name: "Call confirm" }).click()
  await expect(page.getByTestId("tool-result")).toContainText(/Booked\. Reference TB-/)
  await page.getByRole("button", { name: /^Look up TB-/ }).first().click()
  await page.getByRole("button", { name: "Call get_booking" }).click()
  await expect(page.getByTestId("tool-result")).toContainText("(confirmed)")
})

test("tool errors are shown, not swallowed", async ({ page }) => {
  await openPlayground(page)
  await useDemoKey(page)
  await page.getByRole("button", { name: /^confirm\b/ }).click()
  await page.getByLabel(/^confirmation_code/).fill("C-ZZZZZZ")
  await page.getByRole("button", { name: "Call confirm" }).click()
  await expect(page.getByTestId("tool-result")).toContainText(/Tool error: No pending action for C-ZZZZZZ/)
})

test("the HTTP endpoint answers clients and refuses bad keys", async ({ request }) => {
  const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" }
  const list = await request.post("/api/mcp", { headers, data: { jsonrpc: "2.0", id: 1, method: "tools/list" } })
  expect(list.status()).toBe(200)
  expect((await list.json()).result.tools).toHaveLength(4)
  const keyed = await request.post("/mcp", { headers: { ...headers, authorization: "Bearer fl_demo_e2e-check-1234567" }, data: { jsonrpc: "2.0", id: 1, method: "tools/list" } })
  expect((await keyed.json()).result.tools).toHaveLength(8)
  const bad = await request.post("/api/mcp", { headers: { ...headers, authorization: "Bearer wrong" }, data: { jsonrpc: "2.0", id: 1, method: "tools/list" } })
  expect(bad.status()).toBe(401)
  expect((await bad.json()).error.message).toMatch(/isn't recognised/)
  expect((await request.get("/api/mcp")).status()).toBe(405)
})

/**
 * Screenshots, walkthrough video and cover images, taken from the running site.
 * Each browser context starts with no demo key, so every run books into a fresh sandbox.
 *   BASE_URL=https://fairlead-mcp-server.vercel.app pnpm shots
 *   pnpm shots compose      (re-compose covers from existing screenshots)
 */
import { chromium, type Browser, type BrowserContextOptions, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { copyFile, mkdir, readdir, rename, rm } from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"

const BASE = process.env.BASE_URL ?? "http://localhost:3995"
const ROOT = process.cwd()
const OUT = path.join(ROOT, "screenshots")
const UPWORK = path.join(ROOT, "upwork")

async function go(page: Page, url: string) {
  for (let i = 1; ; i++) {
    try {
      await page.goto(BASE + url, { waitUntil: "domcontentloaded", timeout: 60_000 })
      await page.getByRole("heading", { level: 1 }).first().waitFor({ timeout: 30_000 })
      if (url === "/playground") await page.getByTestId("connection-status").filter({ hasText: "Connected" }).waitFor({ timeout: 30_000 })
      return
    } catch (e) {
      if (i >= 3) throw e
      await page.waitForTimeout(1500)
    }
  }
}

async function prep(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {})
  await page.addStyleTag({ content: "nextjs-portal{display:none!important} *{caret-color:transparent!important}" })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(400)
}

const shot = async (page: Page, name: string, full = false) => {
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: full })
  console.log("  ✓", name)
}

async function scrollTo(page: Page, selector: string, offset = 90) {
  await page.locator(selector).first().evaluate((el, o) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - o), offset)
  await page.waitForTimeout(350)
}

async function story(page: Page, tap = false) {
  const press = (name: string) => (tap ? page.getByRole("button", { name }).tap() : page.getByRole("button", { name }).click())
  await press("Run the booking story")
  await page.getByRole("button", { name: "Sam agrees: confirm booking" }).waitFor({ timeout: 30_000 })
}
async function finishStory(page: Page, tap = false) {
  const press = (name: string) => (tap ? page.getByRole("button", { name }).tap() : page.getByRole("button", { name }).click())
  await press("Sam agrees: confirm booking")
  await page.getByRole("button", { name: "Sam agrees: confirm cancellation" }).waitFor({ timeout: 30_000 })
  await press("Sam agrees: confirm cancellation")
  await page.getByTestId("story-step-7").getByText(/Cancelled TB-/).waitFor({ timeout: 30_000 })
}

async function desktop(browser: Browser) {
  console.log("desktop")
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce" })
  const page = await ctx.newPage()
  await go(page, "/")
  await prep(page)
  await shot(page, "desktop-home")
  await shot(page, "desktop-home-full", true)
  await scrollTo(page, "#tools", 40)
  await shot(page, "desktop-home-tools")

  await go(page, "/docs")
  await prep(page)
  await shot(page, "desktop-docs")
  await scrollTo(page, "#tool-find_slots", 100)
  await shot(page, "desktop-docs-tools")

  await go(page, "/playground")
  await prep(page)
  await scrollTo(page, "main h1", 110)
  await page.getByRole("button", { name: "Call find_slots" }).click()
  await page.getByTestId("tool-result").waitFor()
  await scrollTo(page, "#tool-form", 90)
  await shot(page, "desktop-manual")

  await go(page, "/playground")
  await prep(page)
  await story(page)
  await page.evaluate(() => window.scrollTo(0, 250))
  await page.waitForTimeout(300)
  await shot(page, "desktop-story")
  await finishStory(page)
  await page.evaluate(() => window.scrollTo(0, 250))
  await page.waitForTimeout(300)
  await shot(page, "desktop-story-done")
  const entry = page.locator("[data-testid=wire-log] details").filter({ hasText: "tools/call propose_booking" }).first()
  await entry.locator("summary").click()
  await scrollTo(page, "[data-testid=wire-log]", 150)
  await shot(page, "desktop-log")
  await ctx.close()
}

const phoneCtx: BrowserContextOptions = {
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, reducedMotion: "reduce",
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
}

async function mobile(browser: Browser) {
  console.log("mobile")
  const ctx = await browser.newContext(phoneCtx)
  const page = await ctx.newPage()
  await go(page, "/")
  await prep(page)
  await shot(page, "mobile-home")
  await go(page, "/docs")
  await prep(page)
  await scrollTo(page, "#connect", 80)
  await shot(page, "mobile-docs")
  await go(page, "/playground")
  await prep(page)
  await story(page, true)
  await scrollTo(page, "[data-testid=story-step-2]", 120)
  await shot(page, "mobile-story")
  await finishStory(page, true)
  await scrollTo(page, "[data-testid=wire-log]", 100)
  await shot(page, "mobile-log")
  await ctx.close()
}

async function video(browser: Browser) {
  console.log("video")
  for (const url of ["/", "/playground"]) await fetch(BASE + url).catch(() => {})
  const dir = path.join(OUT, "_video")
  await rm(dir, { recursive: true, force: true })
  const ctx = await browser.newContext({ ...phoneCtx, deviceScaleFactor: 2, reducedMotion: "no-preference", recordVideo: { dir, size: { width: 780, height: 1688 } } })
  const page = await ctx.newPage()
  const pause = (ms: number) => page.waitForTimeout(ms)
  const glide = (top: number) => page.evaluate((t) => window.scrollTo({ top: t, behavior: "smooth" }), top)
  await page.goto(`${BASE}/`, { waitUntil: "load" })
  await pause(1800)
  await glide(520)
  await pause(1600)
  await page.getByRole("link", { name: "Try it in the browser" }).click()
  await page.getByTestId("connection-status").filter({ hasText: "Connected" }).waitFor({ timeout: 60_000 })
  await pause(1200)
  const story = page.getByRole("heading", { name: "Guided booking" })
  await story.evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 90, behavior: "smooth" }))
  await pause(1300)
  await page.getByRole("button", { name: "Run the booking story" }).tap()
  await page.getByRole("button", { name: "Sam agrees: confirm booking" }).waitFor({ timeout: 30_000 })
  await page.getByTestId("story-step-3").evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 260, behavior: "smooth" }))
  await pause(2600)
  await page.getByRole("button", { name: "Sam agrees: confirm booking" }).tap()
  await page.getByRole("button", { name: "Sam agrees: confirm cancellation" }).waitFor({ timeout: 30_000 }).catch(async (e) => {
    await page.screenshot({ path: path.join(OUT, "_video-fail.png") })
    console.log(await page.getByRole("list", { name: "Booking story steps" }).innerText())
    throw e
  })
  await pause(2200)
  await page.getByRole("button", { name: "Sam agrees: confirm cancellation" }).tap()
  await page.getByTestId("story-step-7").getByText(/Cancelled TB-/).waitFor({ timeout: 30_000 })
  await pause(1800)
  const log = page.getByRole("heading", { name: "Wire log" })
  await log.evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 80, behavior: "smooth" }))
  await pause(1400)
  await page.locator("[data-testid=wire-log] details").filter({ hasText: "tools/call confirm" }).first().locator("summary").tap()
  await pause(2600)
  await ctx.close()
  const file = (await readdir(dir)).find((f) => f.endsWith(".webm"))
  if (file) await rename(path.join(dir, file), path.join(OUT, "walkthrough.webm"))
  await rm(dir, { recursive: true, force: true })
  console.log("  ✓ walkthrough.webm")
  fitVideo(path.join(OUT, "walkthrough.webm"), 29)
  try {
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(OUT, "walkthrough.webm"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", path.join(OUT, "walkthrough.mp4")])
    console.log("  ✓ walkthrough.mp4")
  } catch {
    console.log("  - ffmpeg not found, skipped mp4")
  }
}

function fitVideo(file: string, maxSeconds: number) {
  try {
    const duration = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString().trim())
    console.log(`  · raw length ${duration.toFixed(1)}s`)
    if (!(duration > maxSeconds)) return
    const tmp = file.replace(/\.webm$/, ".fit.webm")
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", file, "-filter:v", `setpts=PTS*${(maxSeconds / duration).toFixed(4)}`, "-an", "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "34", "-row-mt", "1", tmp])
    execFileSync("mv", [tmp, file])
    console.log(`  ✓ walkthrough sped up ${duration.toFixed(1)}s → ${maxSeconds}s`)
  } catch {
    console.log("  - ffmpeg/ffprobe not found, video length not adjusted")
  }
}

async function compose(browser: Browser) {
  console.log("compose")
  const html = pathToFileURL(path.join(ROOT, "scripts", "cover.html")).href
  const frame = (shot: string, code: string, title: string, sub: string, out: string) =>
    ({ mode: "frame", out: path.join(UPWORK, out), w: 1600, h: 1200, q: { shot, code, title, sub } })
  const jobs: { mode: string; out: string; w: number; h: number; q?: Record<string, string> }[] = [
    { mode: "cover", out: path.join(OUT, "cover.png"), w: 1600, h: 1200 },
    { mode: "fiverr", out: path.join(OUT, "fiverr.png"), w: 1280, h: 769 },
    { mode: "og", out: path.join(ROOT, "public", "og.png"), w: 1200, h: 630 },
    { mode: "dribbble", out: path.join(OUT, "dribbble.png"), w: 1600, h: 1200 },
    frame("desktop-home", "02", "A remote MCP server any client can connect to",
      "One URL over Streamable HTTP. Claude Code, Cursor, VS Code, the Claude apps and MCP Inspector connect without a sign-up.", "02-home.png"),
    frame("desktop-story", "03", "Nothing is booked until the person says yes",
      "propose_booking returns a summary and a one-time code. Only confirm acts, and it re-checks the slot first.", "03-consent.png"),
    frame("desktop-log", "04", "Every JSON-RPC message on the wire",
      "The playground is a real MCP client running the official TypeScript SDK, with a log of each request and reply.", "04-wire-log.png"),
    frame("desktop-docs-tools", "05", "Docs generated from the code",
      "Each tool's description, annotations and JSON Schema come from the definitions the server registers, so the reference can't drift.", "05-docs.png"),
    frame("desktop-manual", "06", "Call any tool by hand",
      "Forms built from each tool's input schema. Read-only without a key; a demo key gives a private sandbox.", "06-tools.png"),
    { mode: "phones", out: path.join(UPWORK, "07-mobile.png"), w: 1600, h: 1200,
      q: { shots: "mobile-home,mobile-story,mobile-log", code: "07", title: "Works on a phone",
        sub: "The docs and the playground at 390px: no sideways scrolling and 44px tap targets throughout." } },
  ]
  for (const job of jobs) {
    const ctx = await browser.newContext({ viewport: { width: job.w, height: job.h }, deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    await page.goto(`${html}?${new URLSearchParams({ mode: job.mode, ...(job.q ?? {}) })}`)
    await page.evaluate(() => document.fonts.ready)
    await page.waitForFunction(() => [...document.images].every((i) => i.complete))
    await page.waitForTimeout(500)
    await page.screenshot({ path: job.out })
    await ctx.close()
    console.log("  ✓", path.relative(ROOT, job.out))
  }
  await copyFile(path.join(OUT, "cover.png"), path.join(UPWORK, "01-cover.png"))
}

async function main() {
  const only = process.argv[2]
  const browser = await chromium.launch()
  await mkdir(OUT, { recursive: true })
  await mkdir(UPWORK, { recursive: true })
  await mkdir(path.join(ROOT, "public"), { recursive: true })
  if (!only || only === "screens") {
    await desktop(browser)
    await mobile(browser)
  }
  if (!only || only === "video") await video(browser)
  if (!only || only === "compose") await compose(browser)
  await browser.close()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})

import { expect, test } from "@playwright/test"
import { noSidewaysScroll, openPlayground, runStory } from "./helpers"

for (const width of [360, 390]) {
  for (const path of ["/", "/docs", "/playground"]) {
    test(`no sideways scroll on ${path} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(path)
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
      await noSidewaysScroll(page)
    })
  }
}

test("tap targets are at least 44px tall", async ({ page }) => {
  for (const path of ["/", "/docs", "/playground"]) {
    await page.goto(path)
    if (path === "/playground") await expect(page.getByTestId("connection-status")).toHaveText(/Connected/)
    const small = await page.evaluate(() =>
      [...document.querySelectorAll("main a, main button, main input, main summary, main [role=combobox], header a, header button, footer a")]
        .filter((el) => (el as HTMLElement).offsetParent !== null && !el.closest(".toc"))
        .filter((el) => !(el.tagName === "A" && el.closest("p")))
        .map((el) => ({ el: (el.textContent || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 40), h: el.getBoundingClientRect().height }))
        .filter((x) => x.h > 0 && x.h < 44),
    )
    expect(small, path).toEqual([])
  }
})

test("the guided story works on a phone", async ({ page }) => {
  await openPlayground(page)
  await runStory(page)
  await noSidewaysScroll(page)
})

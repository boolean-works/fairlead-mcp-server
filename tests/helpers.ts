import { expect, type Page } from "@playwright/test"

export async function openPlayground(page: Page) {
  await page.goto("/playground")
  await expect(page.getByTestId("connection-status")).toHaveText(/Connected, read-only: 4 tools/)
}

export async function useDemoKey(page: Page) {
  await page.getByRole("radio", { name: "Demo key" }).click()
  await expect(page.getByTestId("connection-status")).toHaveText(/Connected, demo key: 8 tools/)
}

export async function noSidewaysScroll(page: Page) {
  const { sw, cw, wide } = await page.evaluate(() => {
    const cw = document.documentElement.clientWidth
    const wide = [...document.querySelectorAll("body *")].filter((el) => el.getBoundingClientRect().right > cw + 1).map((el) => `${el.tagName}.${String(el.className).slice(0, 50)}`).slice(0, 3)
    return { sw: document.documentElement.scrollWidth, cw, wide }
  })
  expect(sw, `${page.url()} ${wide.join(" | ")}`).toBeLessThanOrEqual(cw)
}

export async function runStory(page: Page) {
  await page.getByRole("button", { name: /Run (the booking story|it again)/ }).click()
  const agree = page.getByRole("button", { name: "Sam agrees: confirm booking" })
  await expect(agree).toBeVisible({ timeout: 20_000 })
  await expect(page.getByTestId("story-step-3")).toContainText("Not booked yet.")
  await agree.click()
  await expect(page.getByTestId("story-step-4")).toContainText(/Booked\. Reference TB-[A-Z2-9]{6}/)
  await expect(page.getByTestId("story-step-5")).toContainText("Status: confirmed.")
  const cancel = page.getByRole("button", { name: "Sam agrees: confirm cancellation" })
  await expect(cancel).toBeVisible()
  await cancel.click()
  await expect(page.getByTestId("story-step-7")).toContainText(/Cancelled TB-[A-Z2-9]{6}/)
}

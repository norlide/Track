// The old GitHub Pages address says that the app has moved, and lets a guest take their data along.
import { expect, test } from "@playwright/test";

const OLD = "https://norlide.github.io/Track/";
test.use({ serviceWorkers: "block" });

for (const [screen, viewport] of [["phone", { width: 412, height: 839 }], ["computer", { width: 1280, height: 800 }]] as const) {
  test(`the old address shows where the app is now (${screen})`, async ({ page, baseURL }) => {
    await page.setViewportSize(viewport);
    // The production build, served under the old address.
    await page.route(`${OLD}**`, async route =>
      route.fulfill({ response: await route.fetch({ url: route.request().url().replace(OLD, baseURL!) }) }));
    await page.addInitScript(() => localStorage.setItem("track.legalGuest",
      JSON.stringify({ terms: "2.3", privacy: "2.2", acceptedAtMillis: 1_766_000_000_000, appVersion: "e2e" })));
    await page.goto(OLD);
    const notice = page.locator("#moved");
    await expect(notice).toContainText("Track web a déménagé");
    await expect(notice.getByRole("link")).toHaveAttribute("href", "https://track.norlide.com/app/");
    const download = page.waitForEvent("download");
    await notice.getByRole("button", { name: "Exporter mes données" }).click();
    expect((await download).suggestedFilename()).toMatch(/^track-donnees-.*\.json$/);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/moved-${screen}.png` });
  });
}

test("no such notice at any other address", async ({ page }) => {
  await page.goto("./");
  await page.locator("html[data-ready]").waitFor({ state: "attached" });
  await expect(page.locator("#moved")).toHaveCount(0);
});

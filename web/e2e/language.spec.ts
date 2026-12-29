// English, in beta: the browser's language or chosen in the settings, kept by the browser, on every screen, without French left over.
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { importDemo } from "./helpers.ts";

const SCREENS = ["#", "#e", "#e/1", "#r", "#r/best", "#t", "#w", "#p", "#p/s"];

async function chooseEnglish(page: Page) {
  await page.goto("./#p/s");
  await page.getByRole("button", { name: "English (beta)" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.locator("html[data-ready]").waitFor({ state: "attached" });
}

/** Text and labels shown. */
const shown = (page: Page) => page.evaluate(() => [document.body.innerText,
  ...[...document.querySelectorAll("[aria-label], [title], [placeholder]")].map(e => `${e.getAttribute("aria-label") ?? ""} ${e.getAttribute("title") ?? ""} ${e.getAttribute("placeholder") ?? ""}`)].join("\n"));
const FRENCH = /\b(séances?|séries?|répétitions?|objectifs?|exercices?|aujourd|hier|jours?|semaines?|mois|depuis|ajouter|modifier|supprimer|fermer|retour|rechercher|poids|données|paramètres|aucune?|ton|tes|les|des|une|avec|pour|sur)\b/gi;

test("the language is chosen in the settings and kept; French comes back", async ({ page }) => {
  await page.goto("./#p/s");
  await expect(page.getByRole("button", { name: "Français" })).toHaveAttribute("aria-pressed", "true");
  await chooseEnglish(page);
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.goto("./");
  await page.reload();
  await expect(page.getByRole("heading", { name: "My exercises" })).toBeVisible();
  await page.goto("./#p/s");
  await page.getByRole("button", { name: "Français" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.getByRole("heading", { name: "Paramètres" })).toBeVisible();
});

test.describe("browser in German", () => {
  test.use({ locale: "de-DE" });
  test("Track starts in English, and French once chosen is kept", async ({ page }) => {
    await page.goto("./#p/s");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await page.getByRole("button", { name: "Français" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    await page.reload();
    await expect(page.getByRole("heading", { name: "Paramètres" })).toBeVisible();
  });
});

for (const [name, width, height] of [["phone", 320, 568], ["computer", 1280, 800]] as const) {
  test(`${name}: every screen in English, readable and not too wide`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await importDemo(page);
    await chooseEnglish(page);
    const left: string[] = [];
    for (const screen of SCREENS) {
      await page.goto(`./${screen}`);
      await page.locator("html[data-ready]").waitFor({ state: "attached" });
      const text = await shown(page);
      left.push(...[...text.matchAll(FRENCH)].map(m => `${screen}: ${text.slice(Math.max(0, m.index - 25), m.index + 30).replace(/\n/g, "⏎")}`));
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), screen).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(v => `${screen} ${v.id}`)).toEqual([]);
    }
    expect(left).toEqual([]);
  });
}

test("a set is typed in English, and the data stays the same as in French", async ({ page }) => {
  await chooseEnglish(page);
  await page.goto("./");
  await page.locator("main [data-add]").click();
  const dialog = page.locator("dialog[open]");
  await dialog.locator("input[name=q]").fill("bench press");
  await dialog.locator(".entry").first().click();
  await dialog.getByRole("button", { name: "Create" }).click();
  await page.getByRole("button", { name: "New set" }).click();
  await dialog.locator("input[name=weight]").fill("72.5");
  await dialog.getByRole("button", { name: "RPE", exact: true }).click();
  await dialog.locator("input[name=effort]").fill("8.5");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator(".session-line")).toContainText("72.5 kg");
  await expect(page.locator(".session-line")).toContainText("RPE 8.5");
  await page.goto("./#p/s");
  const download = page.waitForEvent("download");
  await page.locator("[data-export]").click();
  const chunks: Buffer[] = [];
  for await (const chunk of await (await download).createReadStream()) chunks.push(chunk as Buffer);
  // The muscle group is stored in French, as on the phone.
  expect(Buffer.concat(chunks).toString()).toMatch(/"category":\s*"Pecs"/);
});

test("in English, the terms, the privacy policy and the site open in English", async ({ page }) => {
  await chooseEnglish(page);
  await page.goto("./#p");
  const legal = page.getByRole("navigation", { name: "Legal notice" });
  for (const [name, path] of [["Terms", "terms.html"], ["Privacy", "privacy.html"], ["Track’s website", ""]])
    await expect(legal.getByRole("link", { name, exact: true })).toHaveAttribute("href", `https://track-44dc4.web.app/en/${path}`);
});

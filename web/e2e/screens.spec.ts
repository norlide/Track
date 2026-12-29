// The screens with the demo data (24 weeks of training): home, exercise charts, records, goals.
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { demoExport, importDemo } from "./helpers.ts";

test.beforeEach(async ({ page }) => { await importDemo(page); });

test("home: progress cards filter the list, search replaces the filter", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator(".exercise-card")).toHaveCount(8);
  await expect(page.locator(".list-head")).toContainText("Dernière séance aujourd’hui".replace("’", "'"));
  await page.locator(".stat-card", { hasText: "Jambes" }).click();
  await expect(page.locator(".exercise-card")).toHaveCount(2);
  await page.getByRole("button", { name: "Tout voir" }).click();
  await expect(page.locator(".exercise-card")).toHaveCount(8);
  await page.locator(".stat-card", { hasText: "Jambes" }).click();
  await page.getByRole("button", { name: "Rechercher" }).click();
  await page.getByRole("searchbox", { name: "Rechercher un exercice" }).fill("devel");
  // The search ignores the category filter and accents, as on the phone.
  await expect(page.locator(".exercise-card")).toHaveCount(2);
  await expect(page.locator(".count")).toHaveText("2 résultats");
  await page.keyboard.press("Escape");
  await expect(page.locator(".exercise-card")).toHaveCount(2);
});

test("exercise: Progression and Rep Max charts, point selection", async ({ page }) => {
  await page.goto("#e/1");
  const chart = page.getByTestId("workout-progression-chart");
  await expect(chart).toContainText("105 kg");
  await expect(chart).toContainText("+20,5 kg en 3 mois");
  await page.getByRole("button", { name: "1 an" }).click();
  await expect(page.getByRole("button", { name: "1 an" })).toHaveAttribute("aria-pressed", "true");
  // Keyboard: the arrows walk the sessions, the header follows.
  await chart.locator("svg").focus();
  await page.keyboard.press("Home");
  await expect(chart).toContainText("Séance du");
  await page.getByRole("button", { name: "Rep max" }).click();
  const repMax = page.getByTestId("workout-repmax-chart");
  await expect(repMax).toContainText("Pour 1 répétition");
  await repMax.locator("svg").focus();
  await page.keyboard.press("End");
  await expect(repMax).toContainText("Pour 20 répétitions");
  await page.getByRole("button", { name: "Plus récente" }).click();
  await expect(page.getByRole("button", { name: "Plus récente" })).toHaveAttribute("aria-pressed", "true");
  // A tap on the progression curve opens the session's best set.
  await page.getByRole("button", { name: "Progression" }).click();
  // The chart redraws once its width is known (ResizeObserver): click through the locator, which waits for the
  // redrawn curve, rather than at coordinates read from one that may already be gone.
  const curve = page.getByTestId("workout-progression-chart").locator("svg");
  // A curve replaced while it is being measured is 0 wide: measure the next one.
  let width = 0;
  await expect.poll(async () => width = await curve.evaluate(svg => svg.getBoundingClientRect().width)).toBeGreaterThan(0);
  await curve.click({ position: { x: width / 2, y: 60 } });
  await expect(page.locator("dialog[open]")).toContainText("Modifier");
});

// The chart redraws once laid out (ResizeObserver). A tap whose press and release straddle a redraw has its click
// on the chart's host, not in the curve, and was lost.
test("a tap on the curve during a redraw still opens the session", async ({ page }) => {
  await page.goto("#e/1");
  const host = page.getByTestId("workout-progression-chart").locator("svg").locator("..");
  await expect(host.locator("svg")).toBeVisible();
  const box = await host.locator("svg").evaluate(svg => { const r = svg.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width }; });
  await page.mouse.move(box.x + box.width / 2, box.y + 60);
  await page.mouse.down();
  // Redraw while the button is down (the arrow keys redraw the curve, as a resize does).
  await host.locator("svg").evaluate(svg => {
    (svg as SVGElement & { old?: boolean }).old = true;
    svg.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
  });
  await expect.poll(() => host.locator("svg").evaluate(svg => !(svg as SVGElement & { old?: boolean }).old)).toBe(true);
  await page.mouse.up();
  await expect(page.locator("dialog[open]")).toContainText("Modifier");
});

test("records: progression card, levels, goals and personal records", async ({ page }) => {
  await page.goto("#r");
  await expect(page.locator(".level-card")).toContainText("Ton niveau");
  await expect(page.locator(".section-title")).toContainText("1 sur 3 atteint");
  await page.getByRole("button", { name: /Détails/ }).click();
  await expect(page.locator("dialog[open]")).toContainText("Ta progression");
  await page.locator("dialog[open]").getByRole("button", { name: "Fermer" }).click();
  await page.locator(".goal-card", { hasText: "Squat 120 kg" }).getByRole("button", { name: "Marquer l’objectif comme atteint" }).click();
  await expect(page.locator(".section-title")).toContainText("2 sur 3 atteints");
  await page.getByRole("link", { name: "Mes records" }).click();
  await expect(page.locator(".pr-card")).toHaveCount(8);
  await page.getByRole("button", { name: "Dos", exact: true }).click();
  await expect(page.locator(".pr-card")).toHaveCount(2);
  await page.locator(".pr-card", { hasText: "Tractions" }).click();
  await expect(page.locator("dialog[open]")).toContainText("RECORD PERSONNEL");
  await expect(page.locator("dialog[open]")).toContainText("PDC");
});

test("timer: presets wait for play, ±10 s and the tab shows the time left", async ({ page }) => {
  await page.goto("#t");
  await page.getByRole("button", { name: "2 min" }).click();
  await expect(page.locator(".time b")).toHaveText("02:00");
  await expect(page.locator(".time span")).toHaveText("En pause");
  await page.getByRole("button", { name: /Plus 10 secondes/ }).click();
  await expect(page.locator(".time b")).toHaveText("02:10");
  await page.getByRole("button", { name: "Démarrer" }).click();
  await expect(page.locator(".time span")).toHaveText("En cours");
  await expect(page.locator("nav.bottom a[data-tab='#t'] span")).toHaveText(/^0[12]:\d\d$/);
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.locator(".time span")).toHaveText("En pause");
  await page.getByRole("button", { name: "Réinitialiser" }).click();
  await expect(page.locator(".time b")).toHaveText("02:10");
});

test("profile: bodyweight and settings", async ({ page }) => {
  // A second import replaces data: the previous data is kept as a copy that can be restored.
  await importDemo(page);
  await page.goto("#p");
  await expect(page.locator(".profile-name")).toHaveText("Mode Invité");
  const kg = (JSON.parse(demoExport().toString()) as { currentBodyweightKg: number }).currentBodyweightKg.toFixed(1).replace(".", ",");
  await expect(page.locator(".bodyweight-panel b")).toHaveText(`${kg} kg`);
  await page.getByRole("button", { name: "Modifier" }).click();
  await page.locator("dialog[open] input[name=kg]").fill("80,5");
  await page.locator("dialog[open]").getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.locator(".bodyweight-panel b")).toHaveText("80,5 kg");
  await page.getByRole("link", { name: "Paramètres" }).click();
  await expect(page.getByRole("heading", { name: "Paramètres" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Exporter mes données" })).toBeVisible();
  await expect(page.locator(".copies")).toContainText("Restaurer");
  await page.getByRole("link", { name: "Retour" }).click();
  await expect(page).toHaveURL(/#p$/);
});

test("share: a personal record becomes an image, the body mass stays private", async ({ page }) => {
  await page.goto("#r/best");
  await page.locator(".pr-card", { hasText: "Tractions" }).click();
  await page.locator("dialog[open]").getByRole("button", { name: "Partager" }).click();
  const sheet = page.locator("dialog.share-dialog[open]");
  await expect(sheet.getByRole("heading", { name: "Aperçu du partage" })).toBeVisible();
  await expect(sheet.getByRole("img", { name: "Carte : Tractions lestées, PDC + 15 kg, 10 répétitions" })).toBeVisible();
  await expect(sheet).toContainText("Votre poids reste privé");
  await expect(sheet.getByRole("switch", { name: "Badge record perso" })).toBeChecked();
  const save = sheet.getByRole("button", { name: "Enregistrer" });
  await expect(save).toBeEnabled();
  // The card is really drawn: 1080 × 810, and the badge corner is no longer the plain background.
  const badgePixel = () => sheet.locator("canvas").evaluate((c: HTMLCanvasElement) =>
    [c.width, c.height, ...c.getContext("2d")!.getImageData(820, 74, 1, 1).data.slice(0, 3)]);
  const withBadge = await badgePixel();
  expect(withBadge.slice(0, 2)).toEqual([1080, 810]);
  await sheet.getByRole("switch", { name: "Badge record perso" }).uncheck();
  await expect(save).toBeEnabled();
  expect(await badgePixel()).not.toEqual(withBadge);
  const download = page.waitForEvent("download");
  await save.click();
  expect((await download).suggestedFilename()).toMatch(/^Track-lift-\d+\.jpg$/);
  await expect(sheet.getByRole("status")).toHaveText("Image enregistrée");
});

test("AI analysis: the file is previewed, saved, remembered and can be limited to an exercise", async ({ page }) => {
  await page.goto("#p");
  await page.getByRole("button", { name: "Analyser avec une IA" }).click();
  const sheet = page.locator("dialog.analysis-dialog[open]");
  await expect(sheet.getByRole("heading", { name: "Analyse avec une IA" })).toBeVisible();
  await expect(sheet.getByRole("radio", { name: /Bilan/ })).toHaveAttribute("aria-checked", "true");
  await sheet.getByRole("button", { name: "Tout", exact: true }).click();
  await expect(sheet.locator("[data-stats]")).toContainText("8 exercices");
  // A free question needs text before anything can be sent.
  await sheet.getByRole("radio", { name: /Question libre/ }).click();
  await expect(sheet.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
  await sheet.getByRole("textbox", { name: "Ta question" }).fill("Pourquoi mon squat stagne ?");
  await expect(sheet.getByRole("button", { name: "Enregistrer" })).toBeEnabled();

  await sheet.getByRole("button", { name: "Voir le contenu" }).click();
  const preview = page.locator("dialog[open] .analysis-preview pre");
  await expect(preview).toContainText("# Demande\n\nPourquoi mon squat stagne ?");
  await expect(preview).toContainText("## Par exercice");
  await page.locator("dialog[open] .analysis-preview").getByRole("button", { name: "Fermer" }).click();

  // Limit to one exercise with the picker.
  await sheet.getByRole("button", { name: /Tous les exercices/ }).click();
  const picker = page.locator("dialog[open] .analysis-picker");
  await picker.getByRole("checkbox", { name: /Squat/ }).first().check();
  await picker.getByRole("button", { name: "Analyser 1 exercice" }).click();
  await expect(sheet.locator("[data-stats]")).toContainText("1 exercice ·");

  const download = page.waitForEvent("download");
  await sheet.getByRole("button", { name: "Enregistrer" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^Track - Squat - \d{4}-\d\d-\d\d\.txt$/);
  const text = (await import("node:fs")).readFileSync((await file.path())!, "utf8");
  expect(text).toContain("Export limité à l'exercice « Squat ».");
  expect(JSON.parse(text.split("```json\n")[1].split("\n```")[0]).schema).toBe("track-analysis/2");
  await expect(sheet.getByRole("status")).toContainText("Fichier enregistré");

  // The choice is remembered for "Relancer ma dernière analyse".
  await sheet.getByRole("button", { name: "Retour au profil" }).click();
  await page.getByRole("button", { name: "Analyser avec une IA" }).click();
  await expect(sheet.getByRole("button", { name: /Relancer ma dernière analyse/ })).toContainText("Question libre · Squat · Tout");

  // From an exercise page, the export stays on that exercise.
  await sheet.getByRole("button", { name: "Retour au profil" }).click();
  await page.goto("./");
  await page.locator(".exercise-card", { hasText: "Développé couché" }).first().click();
  await page.getByRole("button", { name: "Analyser avec une IA" }).click();
  await expect(sheet.locator(".analysis-top small")).toHaveText("Développé couché");
  await expect(sheet.getByRole("button", { name: /Tous les exercices/ })).toHaveCount(0);
  await expect(sheet.locator("[data-stats]")).toContainText("1 exercice ·");
});

/** Forgets that the rewind of November was seen, as on a first visit after the 1st of the month. */
async function openRewind(page: Page) {
  await page.evaluate(() => localStorage.removeItem("track.rewind.viewed.guest"));
  await page.reload();
  const story = page.locator("dialog.rewind-dialog[open]");
  await expect(story.locator("h2").first()).toContainText("Novembre");
  return { story, active: story.locator(".rw-page.active") };
}

test("rewind: the month just finished opens once, page by page, and stays in the profile, under Mes rewinds", async ({ page }) => {
  const { story, active } = await openRewind(page);
  const status = story.getByRole("status"), next = () => page.keyboard.press("ArrowRight");
  await expect(status).toHaveText("Page 1 sur 4");
  await expect(active.locator(".rw-days")).toContainText("17 jours d’entraînement");
  // The plate gives way to the calendar, whose training days are hung.
  await next();
  await page.clock.runFor(4_500);
  await expect(active.getByRole("img", { name: /^Jours d’entraînement : 2, 4, 6, 7/ })).toBeVisible();
  await expect(active.locator(".rw-day")).toHaveCount(17);
  await expect(active.locator(".rw-day").last()).toHaveCSS("opacity", "1");
  // The keyboard alone goes through every page, focus included.
  await next();
  await expect(active.getByRole("heading", { name: "Tes limites ont bougé" })).toBeFocused();
  await expect(active.getByRole("img", { name: "Développé militaire, 40 kg × 10 reps" })).toBeAttached();
  await next();
  await expect(active.getByRole("heading", { name: "Du travail, du concret" })).toBeFocused();
  await expect(active.getByRole("img", { name: /^\d+(,\d)? tonnes$/ })).toBeAttached();
  await story.getByRole("button", { name: "Mettre en pause" }).click();
  await expect(story.getByRole("button", { name: "Reprendre le défilement" })).toBeFocused();
  await next();
  await expect(status).toHaveText("Page 4 sur 4");
  await page.keyboard.press("ArrowLeft");
  await expect(status).toHaveText("Page 3 sur 4");
  await next();
  await active.getByRole("button", { name: "C’est parti pour la suite" }).click();
  await expect(story).toHaveCount(0);

  // Seen: it does not open again, but stays in "Mes rewinds", which only the profile opens.
  await page.reload();
  await page.locator("html[data-ready]").waitFor({ state: "attached" });
  await page.waitForTimeout(300);
  await expect(page.locator("dialog.rewind-dialog")).toHaveCount(0);
  await expect(page.locator("nav.bottom a")).toHaveText(["Accueil", "Records", "Pause"]);
  await page.goto("#p");
  await page.getByRole("link", { name: "Mes rewinds" }).click();
  await expect(page).toHaveURL(/#w$/);
  await page.getByRole("link", { name: "Retour" }).click();
  await expect(page).toHaveURL(/#p$/);
  await page.getByRole("link", { name: "Mes rewinds" }).click();
  const library = page.locator("main .rewind-library");
  // The running month is there, but cannot be opened yet.
  await expect(library.locator(".rewind-month").first()).toContainText("en cours");
  const months = library.getByRole("button", { name: /jours$/ });
  expect(await months.count()).toBeGreaterThan(1);
  await expect(months.first()).toHaveText(/Novembre\s*17 jours/);
  await expect.poll(() => months.first().locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(360);
  await months.first().click();
  await expect(status).toHaveText("Page 1 sur 4");
  await story.getByRole("button", { name: "Fermer le rewind" }).click();
  await expect(library).toBeVisible();
});

test("rewind: it advances by itself, a tap turns the page, a long press only pauses it", async ({ page }) => {
  const { story, active } = await openRewind(page);
  const status = story.getByRole("status"), { width, height } = page.viewportSize()!;
  // The first tap makes the plate roll, the second one leaves the calendar; the left edge goes back.
  await page.mouse.click(width * 0.7, height * 0.5);
  await page.mouse.click(width * 0.7, height * 0.5);
  await expect(status).toHaveText("Page 2 sur 4");
  await page.mouse.click(width * 0.1, height * 0.5);
  await expect(status).toHaveText("Page 1 sur 4");
  await page.mouse.click(width * 0.7, height * 0.5);
  await page.mouse.click(width * 0.7, height * 0.5);
  await expect(status).toHaveText("Page 2 sur 4");
  await expect(active).toHaveAttribute("data-page", "records");

  await page.mouse.move(width * 0.7, height * 0.5);
  await page.mouse.down();
  await page.clock.runFor(9_000);
  await expect(status).toHaveText("Page 2 sur 4");
  await page.mouse.up();
  await expect(status).toHaveText("Page 2 sur 4");
  await page.clock.runFor(8_000);
  await expect(status).toHaveText("Page 3 sur 4");
  await page.clock.runFor(8_000);
  // The last page stays.
  await expect(status).toHaveText("Page 4 sur 4");
});

test("rewind: nothing overflows sideways, on a small phone, a tablet and computers", async ({ page }) => {
  const { story, active } = await openRewind(page);
  await story.getByRole("button", { name: "Mettre en pause" }).click();
  await page.keyboard.press("ArrowRight");
  for (const name of ["cover", "records", "volume", "recap"]) {
    await expect(active).toHaveAttribute("data-page", name);
    for (const [width, height] of [[320, 568], [412, 839], [820, 1180], [844, 390], [1440, 900], [1920, 940]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => story.locator(".rw-story").evaluate(el => el.classList.contains("wide"))).toBe(width > height);
      // Polled: the muscles of the volume page slide in.
      await expect.poll(() => active.evaluate(section => {
        const page = section.getBoundingClientRect();
        return [...section.querySelectorAll("h2, p, dl, .rw-n, .rw-end, .rw-calendar")].filter(el => {
          const box = el.getBoundingClientRect();
          return box.width > 0 && (box.left < page.left - 1 || box.right > page.right + 1 || (el.matches("[data-fit]") && el.scrollWidth > el.clientWidth + 1));
        }).map(el => el.className + " " + el.textContent);
      }), { message: `${name} ${width}×${height}` }).toEqual([]);
    }
    if (name !== "recap") await page.keyboard.press("ArrowRight");
  }
});

test("rewind: no accessibility problem on its pages", async ({ page }) => {
  const { story, active } = await openRewind(page);
  const check = async (name: string) => {
    const { violations } = await new AxeBuilder({ page }).include("dialog[open]").analyze();
    expect(violations.flatMap(v => v.nodes.map(n => `${name}: ${v.id} ${n.target}`))).toEqual([]);
  };
  await story.getByRole("button", { name: "Mettre en pause" }).click();
  await check("cover");
  await page.keyboard.press("ArrowRight");
  for (const name of ["calendar", "records", "volume", "recap"]) {
    if (name !== "calendar") await expect(active).toHaveAttribute("data-page", name);
    await page.waitForTimeout(1_000); // Entrance animations over: text half faded in has no contrast.
    await check(name);
    if (name !== "recap") await page.keyboard.press("ArrowRight");
  }
  await active.getByRole("button", { name: "C’est parti pour la suite" }).click();
});

test("the terms, the privacy policy and the public site are one tap away, on phones and computers", async ({ page }) => {
  await importDemo(page);
  const expectLinks = async (label: string) => {
    const legal = page.getByRole("navigation", { name: "Informations légales" });
    await expect(legal, label).toHaveCount(1);
    for (const [name, path] of [["Conditions", "terms.html#fr"], ["Confidentialité", "privacy.html#fr"], ["Site de Track", "#fr"]]) {
      const link = legal.getByRole("link", { name, exact: true });
      await expect(link, label).toHaveAttribute("href", `https://track-44dc4.web.app/${path}`);
      // Really reachable: nothing (floating button, bottom bar) lies over it. click scrolls to the link by itself, and
      // starts again when the screen is redrawn meanwhile (scrollIntoViewIfNeeded would fail).
      await link.click({ trial: true });
    }
  };
  for (const [width, height] of [[320, 568], [412, 839], [844, 390]] as const) {
    await page.setViewportSize({ width, height });
    for (const route of ["#", "#p"]) { await page.goto(route); await expectLinks(`${width}×${height} ${route}`); }
  }
  for (const [width, height] of [[768, 1024], [1024, 600], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    for (const route of ["#", "#e/1", "#r", "#t"]) { await page.goto(route); await expectLinks(`${width}×${height} ${route}`); }
  }
});

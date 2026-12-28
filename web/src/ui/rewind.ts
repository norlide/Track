// When the rewinds open, and their page: the month just finished is offered once on the first launch of a new month, the
// year during the holidays, and both are kept in "Mes rewinds", in the profile. The story itself is in rewindStory.ts.
import { buildMonthlyRewind, hasActivity, isEligible, pendingRewindMonth, rewindMonths, trainingDaysByMonth, type YearMonth } from "../domain/rewind.ts";
import { tilePlates } from "../domain/rewindStory.ts";
import { buildYearRewind, isYearEligible, rewindYears, yearRewindSeason } from "../domain/yearRewind.ts";
import { dayKey } from "../domain/history.ts";
import * as store from "../store.ts";
import * as cloud from "../cloud/session.ts";
import { pref, setPref } from "../storage.ts";
import { monthName, rewindFont, rewindStory } from "./rewindStory.ts";
import { yearRewindCard, yearRewindDialog } from "./yearRewind.ts";
import { icon } from "./dom.ts";
import { plural, tr } from "../i18n.ts";

/** Month icons (tools/rewind-art): "month-11-5" is November's sky with five plates on each side of the bar. */
const ICONS = import.meta.glob<string>("../assets/rewind/month-*.webp", { eager: true, query: "?url", import: "default" });
const monthIcon = (month: YearMonth, days: number) => ICONS[`../assets/rewind/month-${month.slice(5)}-${tilePlates(days)}.webp`];

const owner = () => cloud.currentAccount()?.uid ?? "guest";
const viewedKey = () => `rewind.viewed.${owner()}`;
const viewedYearsKey = () => `rewind.years.${owner()}`;
const today = () => dayKey(Date.now());

function summary(month: YearMonth) {
  const s = store.data();
  return buildMonthlyRewind(s.exercises, s.records, month, today());
}

/** At launch: the year from December 25 to January 30, then the month just finished. */
export function offerRewinds() {
  if (!offerYearRewind()) void offerMonthlyRewind();
}

/** The rewind of the holidays, once per account and browser; tells whether it is shown. */
function offerYearRewind() {
  const key = viewedYearsKey(), viewed = pref<number[]>(key, []);
  const year = yearRewindSeason(today());
  if (year == null || viewed.includes(year) || document.querySelector("dialog[open]")) return false;
  const s = store.data();
  const data = buildYearRewind(s.exercises, s.records, year, today());
  if (!isYearEligible(data)) return false;
  const screen = location.hash;
  yearRewindDialog(data, () => setPref(key, [...viewed, year].slice(-24)))
    // In January, the rewind of December follows, unless the user went to another screen (browser's back button).
    .addEventListener("close", () => { if (location.hash === screen) void offerMonthlyRewind(); });
  return true;
}

/** On the first launch of a month, the month just finished, once per account and browser (as on the phone). */
async function offerMonthlyRewind() {
  const viewed = pref<YearMonth[]>(viewedKey(), []);
  const month = pendingRewindMonth(today(), viewed);
  if (!month || document.querySelector("dialog[open]")) return;
  const data = summary(month);
  if (!isEligible(data, today()) || !hasActivity(data)) return;
  await rewindFont();
  // Something may have been opened meanwhile: the rewind waits for the next launch.
  if (document.querySelector("dialog[open]")) return;
  rewindStory(data, () => setPref(viewedKey(), [...viewed, month].slice(-24)));
}

/** "Mes rewinds", opened from the profile: the years, then the months with sustained training, most recent first, and the running month. */
export function rewindsView(main: HTMLElement, heading = "") {
  void rewindFont();
  const s = store.data(), now = today(), running = now.slice(0, 7);
  const days = trainingDaysByMonth(s.exercises, s.records, now);
  const months = rewindMonths(s.exercises, s.records, now).slice(0, 36);
  const years = rewindYears(s.exercises, s.records, now);
  const image = (month: YearMonth) => `<img src="${monthIcon(month, days.get(month) ?? 0)}" alt="" width="360" height="360" loading="lazy">`;
  const count = (month: YearMonth) => { const n = days.get(month) ?? 0; return plural(n, "{0} jour", "{0} jours"); };
  const tiles = (year: string) => `${running.startsWith(year) && days.has(running) ? `<div class="rewind-month">${image(running)}<b>${monthName(running)}</b><span class="running">${tr("{0}, en cours", count(running))}</span></div>` : ""}${
    months.filter(m => m.startsWith(year)).map(m => `<button type="button" class="rewind-month" data-month="${m}">${image(m)}<b>${monthName(m)}</b><span>${count(m)}</span></button>`).join("")}`;
  const shown = [...new Set([...days.has(running) ? [running] : [], ...months].map(m => m.slice(0, 4)))];
  main.innerHTML = `${heading || `<header class="settings-head"><a class="icon-btn round" href="#p" aria-label="${tr("Retour")}">${icon("back")}</a><span><h1>${tr("Mes rewinds")}</h1></span></header>`}
    <div class="rewind-library">
      ${years.length ? `<div class="rewind-years">${years.map((year, i) => yearRewindCard(year, i === 0)).join("")}</div>` : ""}
      ${months.length || years.length ? "" : `<div class="empty"><b>${tr("Ton premier rewind arrive")}</b>${tr("Il apparaîtra ici après un mois d’entraînement régulier (au moins 4 jours sur deux semaines).")}</div>`}
      ${shown.map(year => `<h2>${year}</h2><div class="rewind-grid">${tiles(year)}</div>`).join("")}
    </div>`;
  main.addEventListener("click", async event => {
    const target = event.target as Element;
    const month = target.closest<HTMLElement>("[data-month]")?.dataset.month;
    const year = target.closest<HTMLElement>("[data-year]")?.dataset.year;
    if (year) yearRewindDialog(years.find(y => y.year === Number(year))!);
    if (month) {
      await rewindFont();
      if (main.isConnected && !document.querySelector("dialog[open]")) rewindStory(summary(month));
    }
  });
}

// Goals on tablets and computers: the level, the goals as cards, then the work done: the last 30 days and week by week.
import { calculateProgressionScore } from "../domain/progression.ts";
import { periodTotals, weeklyTotals, type Week } from "../domain/stats.ts";
import * as store from "../store.ts";
import { esc, icon, num, shortDay } from "../ui/dom.ts";
import { segments } from "../ui/parts.ts";
import { goalActions, goalCards, goalsReached, levelCard } from "../ui/records.ts";
import { emptyPanel, pageHead } from "./shell.ts";
import { plural, tr } from "../i18n.ts";

const DAY = 86_400_000, WEEKS = 12;
const METRICS = [["volumeKg", tr("Volume")], ["sets", tr("Séries")], ["sessions", tr("Séances")]] as const;
type Metric = typeof METRICS[number][0];
let metric: Metric = "volumeKg";

const tonnes = (kg: number) => `${num(kg / 1000, 1)} t`;
const measured = (w: Week, m: Metric) => m === "volumeKg" ? tonnes(w.volumeKg) : (m === "sets" ? plural(w.sets, "{0} série", "{0} séries") : plural(w.sessions, "{0} séance", "{0} séances"));

/** One bar per week; its figure shows under the pointer or with the keyboard. */
function weekChart(weeks: Week[], m: Metric) {
  const top = Math.max(1, ...weeks.map(w => w[m]));
  return `<ol class="d-weeks">${weeks.map((w, i) => {
    const now = i === weeks.length - 1, when = now ? tr("Cette semaine") : tr("Semaine du {0}", shortDay(w.start));
    return `<li tabindex="0"${now ? ' class="now"' : ""} aria-label="${esc(tr("{0} : {1}", when, measured(w, m)))}"><span class="col" aria-hidden="true"><i style="height:${(w[m] / top * 100).toFixed(1)}%"></i>
      <span class="d-tip"><b>${esc(measured(w, m))}</b>${esc(when)}</span></span><small aria-hidden="true">${esc(shortDay(w.start))}</small></li>`;
  }).join("")}</ol>`;
}

export function goalsView(main: HTMLElement) {
  const { exercises, records, goals } = store.data(), now = Date.now();
  const score = calculateProgressionScore(exercises, records), last = periodTotals(exercises, records, now - 30 * DAY, now + 1);
  const add = `<button class="d-btn primary purple" data-add-goal>${icon("plus")} ${tr("Nouvel objectif")}</button>`;
  const figure = (value: string, label: string) => `<div><dt>${tr("{0} en 30 jours", label)}</dt><dd>${value}</dd></div>`;
  main.innerHTML = `${pageHead(tr("Objectifs"), goalsReached(goals), add)}
    ${levelCard(score)}
    <div class="d-section"><h2>${tr("Mes objectifs")}</h2></div>
    ${goals.length ? `<div class="d-goals">${goalCards()}</div>`
      : `<section class="d-panel">${emptyPanel(tr("Aucun objectif"), tr("Fixe une charge et un nombre de répétitions à atteindre sur un exercice."))}</section>`}
    ${records.length ? `<div class="d-section"><h2>${tr("Ton travail")}</h2></div>
    <section class="d-panel d-work"><div class="d-work-top"><dl>${figure(num(last.sessions), tr("séances"))}${figure(num(last.sets), tr("séries"))}${figure(tonnes(last.volumeKg), tr("soulevées"))}</dl>
      ${segments(tr("Mesure"), "data-metric", METRICS, metric)}</div>${weekChart(weeklyTotals(exercises, records, WEEKS, now), metric)}</section>` : ""}`;
  goalActions(main, score);
  main.addEventListener("click", event => {
    const pressed = (event.target as Element).closest<HTMLElement>("[data-metric]");
    if (pressed) { metric = pressed.dataset.metric as Metric; dispatchEvent(new HashChangeEvent("hashchange")); }
  });
}

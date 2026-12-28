// Records on tablets and computers: the three latest ones large, then the best set of every exercise as a card with the
// climb of its record, filtered by muscle group or searched, in the order chosen.
import { CATEGORIES, catalogSearchKey } from "../domain/catalog.ts";
import { relativeTime, workoutChartTangents } from "../domain/chart.ts";
import { groupBy, type Exercise, type WorkoutRecord } from "../domain/model.ts";
import { recordCurve, recordSteps } from "../domain/stats.ts";
import * as store from "../store.ts";
import { esc, icon, num } from "../ui/dom.ts";
import { accentOf, art, drawing, groupTiles, loadLabel, marks } from "../ui/parts.ts";
import { byGroup, methodsDialog, personalRecords, recordSheet } from "../ui/records.ts";
import { emptyPanel, pageHead, searchField } from "./shell.ts";
import { LOCALE, plural, tr } from "../i18n.ts";

const SORTS = [["group", tr("Par muscle")], ["recent", tr("Plus récents")], ["best", tr("Meilleures performances")], ["name", tr("Nom")]] as const;
const DAY = 86_400_000;
/** What the page shows, kept from one visit to the next. */
const shown = { query: "", category: "", sort: "group" as typeof SORTS[number][0] };

interface Best { exercise: Exercise; record: WorkoutRecord; performance: number; steps: { date: number; value: number }[] }

/** The climb of a record as one smooth line, fading into the bottom of its card. */
function climb(x: Best, now: number) {
  const values = recordCurve(x.steps, now);
  if (!values.length) return `<span class="d-climb"></span>`;
  const W = 280, H = 86, low = values[0], range = values.at(-1)! - low || 1, dx = W / (values.length - 1), slopes = workoutChartTangents(values);
  const at = (v: number) => H - 22 - (v - low) / range * (H - 34), f = (n: number) => n.toFixed(1), id = `climb${x.exercise.id}`;
  let line = `M0 ${f(at(low))}`;
  for (let i = 1; i < values.length; i++) line += `C${f((i - 1) * dx + dx / 3)} ${f(at(values[i - 1] + slopes[i - 1] / 3))} ${f(i * dx - dx / 3)} ${f(at(values[i] - slopes[i] / 3))} ${f(i * dx)} ${f(at(values[i]))}`;
  return `<svg class="d-climb" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs>
    <linearGradient id="${id}" x2="0" y2="1"><stop stop-color="var(--accent)" stop-opacity=".3"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient>
    <linearGradient id="${id}l" gradientUnits="userSpaceOnUse" x2="${W}"><stop stop-color="var(--accent)" stop-opacity="0"/><stop offset=".35" stop-color="var(--accent)"/></linearGradient></defs>
    <path d="${line}V${H}H0Z" fill="url(#${id})"/><path class="line" d="${line}" stroke="url(#${id}l)"/></svg>`;
}

export function personalBestView(main: HTMLElement) {
  const { exercises, records, favoriteRecordIds } = store.data();
  const favorites = new Set(favoriteRecordIds ?? []), now = Date.now(), byExercise = groupBy(records, r => r.exerciseId);
  const all: Best[] = byGroup(personalRecords(exercises, records)).map(x => ({ ...x, steps: recordSteps(x.exercise, byExercise.get(x.exercise.id) ?? []) }));
  const recent = all.toSorted((a, b) => b.record.date - a.record.date || b.record.id - a.record.id);
  const month = all.filter(x => now - x.record.date < 30 * DAY).length;
  const info = `<button class="d-btn square" data-methods aria-label="${tr("Comment Track calcule les records")}" title="${tr("Comment Track calcule")}">${icon("info")}</button>`;
  const marksOf = (x: Best) => marks({ record: true, favorite: favorites.has(x.record.id), note: !!x.record.note?.trim() });

  /** One of the three latest records: larger, with what it gained on the one before. */
  const highlight = (x: Best) => {
    const up = x.steps.length > 1 ? x.steps.at(-1)!.value - x.steps.at(-2)!.value : null;
    return `<button class="d-hero" data-pr="${x.record.id}" style="--accent:${accentOf(x.exercise.category)}">
      <span class="d-hero-text"><span class="when">${marksOf(x)}${esc(relativeTime(x.record.date))}</span><b>${esc(x.exercise.name)}</b><strong>${esc(loadLabel(x.exercise, x.record))}</strong>
        <small>${plural(x.record.reps, "× {0} répétition", "× {0} répétitions")}</small><span class="gain">${up ? tr("+{0} kg de performance", num(up, up < 1 ? 2 : 1)) : tr("Premier record")}</span></span>${drawing(x.exercise.category)}</button>`;
  };
  const card = (x: Best) => `<button class="d-pr" data-pr="${x.record.id}" style="--accent:${accentOf(x.exercise.category)}">
    <span class="d-pr-top">${art(x.exercise.category)}<span><b>${esc(x.exercise.name)}</b><small>${esc(relativeTime(x.record.date))}</small></span></span>
    <span class="d-pr-load"><strong>${esc(loadLabel(x.exercise, x.record))}</strong><span>× ${x.record.reps}</span><span class="d-marks">${marksOf(x)}</span></span>${climb(x, now)}</button>`;

  if (!all.length) {
    main.innerHTML = `${pageHead(tr("Records"), "", info)}<section class="d-panel">${emptyPanel(tr("Aucun record"), tr("Tes meilleures séries apparaîtront ici dès la première série enregistrée."), `<a class="d-btn primary" href="#e">${tr("Voir les exercices")}</a>`)}</section>`;
  } else {
    const groups = [...new Set(all.map(x => x.exercise.category))];
    if (!groups.includes(shown.category)) shown.category = "";
    main.innerHTML = `${pageHead(tr("Records"), `${plural(all.length, "{0} exercice", "{0} exercices")}, ${month ? plural(month, "{0} record ces 30 derniers jours", "{0} records ces 30 derniers jours") : tr("aucun record ces 30 derniers jours")}`,
      `${info}${searchField(tr("Rechercher un record"), shown.query)}`)}
      ${all.length > 3 ? `<section class="d-latest" aria-label="${tr("Derniers records")}">${recent.slice(0, 3).map(highlight).join("")}</section>` : ""}
      <div class="d-pr-tools">${groupTiles([...CATEGORIES.map(c => c.name), ...groups.filter(g => !CATEGORIES.some(c => c.name === g))], shown.category, "data-group")}
        <select aria-label="${tr("Trier par")}">${SORTS.map(([key, label]) => `<option value="${key}"${key === shown.sort ? " selected" : ""}>${label}</option>`).join("")}</select></div>
      <div class="d-prs"></div>`;
    const draw = () => {
      const q = catalogSearchKey(shown.query.trim());
      const ordered = shown.sort === "group" ? all : shown.sort === "recent" ? recent : shown.sort === "best" ? all.toSorted((a, b) => b.performance - a.performance)
        : all.toSorted((a, b) => a.exercise.name.localeCompare(b.exercise.name, LOCALE));
      main.querySelector(".d-prs")!.innerHTML = ordered.filter(x => (!shown.category || x.exercise.category === shown.category) && (!q || catalogSearchKey(x.exercise.name).includes(q)))
        .map(card).join("") || `<p class="d-nothing">${tr("Aucun record trouvé.")}</p>`;
      main.querySelectorAll<HTMLElement>("[data-group]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.group === shown.category)));
    };
    draw();
    main.addEventListener("input", event => {
      const field = event.target as HTMLInputElement | HTMLSelectElement;
      if (field.type === "search") shown.query = field.value; else shown.sort = field.value as typeof shown.sort;
      draw();
    });
    main.addEventListener("click", event => { const b = (event.target as Element).closest<HTMLElement>("[data-group]"); if (b) { shown.category = b.dataset.group!; draw(); } });
  }
  main.addEventListener("click", event => {
    const target = event.target as Element;
    if (target.closest("[data-methods]")) return methodsDialog();
    const id = Number(target.closest<HTMLElement>("[data-pr]")?.dataset.pr), pr = all.find(x => x.record.id === id);
    if (pr) recordSheet(pr.exercise, pr.record, pr.performance);
  });
}

// Exercises: the list on one side, the chosen exercise on the other (one after the other on a tablet held upright). The
// history is a table, a session per line and a set per column; a click on a set opens its actions.
import { CATEGORIES, catalogSearchKey } from "../domain/catalog.ts";
import { relativeTime } from "../domain/chart.ts";
import { buildDashboardExerciseRows, estimateSmoothedExerciseProgressPercent, workoutSessions } from "../domain/history.ts";
import { groupBy, type Exercise, type WorkoutRecord } from "../domain/model.ts";
import * as store from "../store.ts";
import { analysisDialog } from "../ui/analysis.ts";
import { exerciseDialog, recordDialog } from "../ui/dialogs.ts";
import { $, esc, icon, num } from "../ui/dom.ts";
import { exerciseMenu, openSet, recordOf } from "../ui/exercise.ts";
import { chartChoice, exerciseChart, newChartView, type ChartView } from "../ui/exerciseChart.ts";
import { accentOf, art, change, drawing, effort, marks, setLabel } from "../ui/parts.ts";
import { emptyPanel, pageHead, searchField, trend } from "./shell.ts";
import { LOCALE, plural, tr } from "../i18n.ts";

const SORTS = [["recent", tr("Récents")], ["name", tr("Nom")], ["trend", tr("Progression")]] as const;
const SESSIONS_SHOWN = 20;
/** The list keeps its search, order and position from one exercise to the next. */
const list = { query: "", category: "", sort: "recent" as typeof SORTS[number][0], scroll: 0 };
let view: { exercise: number; chart: ChartView; all: boolean } = { exercise: 0, chart: newChartView(), all: false };

export function exercisesView(main: HTMLElement, id: number | null): () => void {
  const { exercises, records } = store.data();
  const add = (cls = "") => `<button class="d-btn primary ${cls}" data-add-exercise>${icon("plus")} ${tr("Ajouter un exercice")}</button>`;
  const onAdd = () => exerciseDialog(undefined, created => { location.hash = `#e/${created.id}`; });
  if (!exercises.length) {
    main.innerHTML = `${pageHead(tr("Exercices"))}<section class="d-panel">${emptyPanel(tr("Aucun exercice"), tr("Ajoute un exercice pour noter tes séries et suivre ta progression."), add())}</section>`;
    $("[data-add-exercise]", main).addEventListener("click", onAdd);
    return () => {};
  }
  const byExercise = groupBy(records, r => r.exerciseId);
  const rows = buildDashboardExerciseRows(exercises, records)
    .map(r => ({ ...r, percent: estimateSmoothedExerciseProgressPercent(r.exercise, byExercise.get(r.exercise.id) ?? []) }));
  // Without a choice, the exercise trained last is shown beside the list (on a narrow screen, the list alone).
  const exercise = id == null ? rows[0].exercise : exercises.find(e => e.id === id);
  main.classList.add("d-split");
  main.classList.toggle("chosen", id != null);
  main.innerHTML = `
    <section class="d-list" aria-label="${tr("Liste des exercices")}">
      <div class="d-list-only">${pageHead(tr("Exercices"), plural(exercises.length, "{0} exercice", "{0} exercices"), add())}</div>
      <div class="d-list-head"><h2>${tr("Exercices")}</h2><button class="icon-btn accent" data-add-exercise aria-label="${tr("Ajouter un exercice")}" title="${tr("Ajouter un exercice")}">${icon("plus")}</button></div>
      ${searchField(tr("Rechercher un exercice"), list.query, tr("Rechercher"))}
      <div class="d-selects">
        <select aria-label="${tr("Groupe musculaire")}" data-category><option value="">${tr("Tous les groupes")}</option>${CATEGORIES.map(c => `<option value="${esc(c.name)}"${c.name === list.category ? " selected" : ""}>${esc(tr(c.name))}</option>`).join("")}</select>
        <select aria-label="${tr("Trier par")}" data-sort>${SORTS.map(([key, label]) => `<option value="${key}"${key === list.sort ? " selected" : ""}>${label}</option>`).join("")}</select>
      </div>
      <nav class="d-items" aria-label="${tr("Exercices")}"></nav>
    </section>
    <div class="d-detail"></div>`;

  const items = $(".d-items", main);
  const drawList = () => {
    const q = catalogSearchKey(list.query.trim());
    const shown = rows.filter(r => (!list.category || r.exercise.category === list.category) && (!q || catalogSearchKey(r.exercise.name).includes(q)));
    if (list.sort === "name") shown.sort((a, b) => a.exercise.name.localeCompare(b.exercise.name, LOCALE));
    else if (list.sort === "trend") shown.sort((a, b) => (b.percent ?? -Infinity) - (a.percent ?? -Infinity) || 0);
    items.innerHTML = shown.map(({ exercise: e, percent, latestDate }) => `<a href="#e/${e.id}" style="--accent:${accentOf(e.category)}"${e === exercise ? ` aria-current="${id == null ? "true" : "page"}"` : ""}>
      ${art(e.category)}<span class="grow"><b>${esc(e.name)}</b><small>${Number.isFinite(latestDate) ? esc(relativeTime(latestDate)) : tr("Aucune série")}</small></span>${trend(percent)}</a>`).join("")
      || `<p class="d-nothing">${tr("Aucun exercice trouvé.")}</p>`;
  };
  drawList();
  items.scrollTop = list.scroll;
  items.addEventListener("scroll", () => { list.scroll = items.scrollTop; }, { passive: true });
  $("input[type=search]", main).addEventListener("input", event => { list.query = (event.target as HTMLInputElement).value; drawList(); });
  main.addEventListener("change", event => {
    const select = event.target as HTMLSelectElement;
    if (select.matches("[data-category]")) { list.category = select.value; drawList(); }
    else if (select.matches("[data-sort]")) { list.sort = select.value as typeof list.sort; drawList(); }
  });
  main.addEventListener("click", event => { if ((event.target as Element).closest("[data-add-exercise]")) onAdd(); });

  const detail = $(".d-detail", main);
  if (!exercise) {
    detail.innerHTML = `${pageHead(tr("Exercice introuvable"))}<section class="d-panel">${emptyPanel(tr("Cet exercice n’existe plus"), tr("Il a peut-être été supprimé sur un autre appareil."))}</section>`;
    return () => {};
  }
  return drawDetail(detail, exercise, byExercise.get(exercise.id) ?? []);
}

const dayMonth = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short" });
const dayMonthYear = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", year: "2-digit" });
const weekday = new Intl.DateTimeFormat(LOCALE, { weekday: "long" });

function drawDetail(root: HTMLElement, exercise: Exercise, records: WorkoutRecord[]): () => void {
  if (view.exercise !== exercise.id) view = { exercise: exercise.id, chart: newChartView(), all: false };
  const sessions = workoutSessions(exercise, records), best = recordOf(exercise, sessions);
  const favorites = new Set(store.data().favoriteRecordIds ?? []), thisYear = new Date().getFullYear();
  const chart = exerciseChart(exercise, records, view.chart);
  const listed = sessions.slice(0, view.all ? undefined : SESSIONS_SHOWN);
  // As many columns as the longest session, six at most: beyond, or on a narrow page, its sets go on below.
  const columns = Math.min(6, Math.max(3, ...listed.map(s => s.sets.length)));
  const stat = (cls: string, value: string, label: string) => `<div class="${cls}"><dt>${label}</dt><dd>${value}</dd></div>`;

  root.innerHTML = `<a class="d-back" href="#e">${icon("back")} ${tr("Exercices")}</a>
    <header class="d-ex-hero" style="--accent:${accentOf(exercise.category)}">${drawing(exercise.category)}
      <div class="grow"><h1>${esc(exercise.name)}</h1><p>${esc(tr(exercise.category))}${exercise.isBodyweight ? tr(", poids du corps") : ""}</p>
        ${best ? `<dl>${stat("gold", esc(setLabel(exercise, best)), tr("record"))}${stat("", trend(estimateSmoothedExerciseProgressPercent(exercise, records)), tr("sur 30 jours"))}${stat("", num(sessions.length), plural(sessions.length, "séance", "séances"))}</dl>` : ""}</div>
      <div class="d-actions"><button class="icon-btn" data-analysis aria-label="${tr("Analyser avec une IA")}" title="${tr("Analyser avec une IA")}">${icon("insights")}</button>
        <button class="icon-btn" data-menu aria-label="${tr("Modifier, supprimer, aide au calcul")}" title="${tr("Modifier, supprimer, aide au calcul")}">${icon("more")}</button>
        <button class="d-btn primary" data-add>${icon("plus")} ${tr("Nouvelle série")}</button></div></header>
    ${sessions.length ? `${chart.html}
    <section class="d-past"><h2>${tr("Historique")}</h2>
      <table class="d-history" style="--cols:${columns}"><thead><tr><th>${tr("Séance")}</th><th><div class="d-sets">${Array.from({ length: columns }, (_, i) => `<span>${tr("Série {0}", i + 1)}</span>`).join("")}</div></th><th class="n">${tr("Évolution")}</th></tr></thead><tbody>
      ${listed.map(s => { const date = s.sets[0].date; return `<tr><td><b>${esc((new Date(date).getFullYear() === thisYear ? dayMonth : dayMonthYear).format(date))}</b> <span class="weekday">${esc(weekday.format(date))}</span></td>
        <td><div class="d-sets">${s.sets.map(r => `<button data-record="${r.id}"><span class="best${r === best ? " record" : r === s.best ? "" : " other"}">${esc(setLabel(exercise, r))}${marks({ record: r === best, favorite: favorites.has(r.id), note: !!r.note?.trim() })}</span>${effort(r)}</button>`).join("")}</div></td>
        <td class="n">${change(s.change)}</td></tr>`; }).join("")}
      </tbody></table>
      ${listed.length < sessions.length ? `<button class="d-more" data-all>${tr("Afficher les {0} séances", num(sessions.length))}</button>` : ""}</section>`
    : `<section class="d-panel">${emptyPanel(tr("Aucune série enregistrée"), tr("Note ta première série pour voir ta progression ici."))}</section>`}`;

  const stop = chart.mount(root, r => openSet(exercise, r, best));
  root.addEventListener("click", event => {
    const button = (event.target as Element).closest<HTMLElement>("button");
    if (!button) return;
    const redraw = () => dispatchEvent(new HashChangeEvent("hashchange")), record = records.find(r => r.id === Number(button.dataset.record));
    if (chartChoice(button, view.chart)) redraw();
    else if (record) openSet(exercise, record, best);
    else if (button.hasAttribute("data-all")) { view.all = true; redraw(); }
    else if (button.hasAttribute("data-add")) recordDialog(exercise);
    else if (button.hasAttribute("data-analysis")) analysisDialog(exercise);
    else if (button.hasAttribute("data-menu")) exerciseMenu(exercise, () => { location.hash = "#e"; });
  });
  return stop;
}

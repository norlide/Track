// Home: logo and profile, the 30-day progress of each muscle group (a tap filters the list), then the exercises, most
// recently trained first, each with the best set of its last session and a button to log the next one.
import { CATEGORIES, catalogSearchKey } from "../domain/catalog.ts";
import { relativeTime } from "../domain/chart.ts";
import { buildDashboardExerciseRows, calculateCategoryProgress, workoutSessions } from "../domain/history.ts";
import { groupBy, type Exercise, type WorkoutRecord } from "../domain/model.ts";
import * as store from "../store.ts";
import * as cloud from "../cloud/session.ts";
import { exerciseDialog, recordDialog } from "./dialogs.ts";
import { $, esc, icon, siteLinks } from "./dom.ts";
import { accentOf, art, change, drawing, setLabel } from "./parts.ts";
import { plural, tr } from "../i18n.ts";

let filter: string | null = null;
let searching = false;
let query = "";

const exerciseCount = (n: number) => plural(n, "{0} exercice", "{0} exercices");

/** The 30-day trend of a muscle group: a card per group, on phones (a filter) and computers (a way to its exercises). */
export function muscleCard(name: string, progress: number | null, attrs: string, action: string) {
  const tone = !progress ? "" : progress > 0 ? "up" : "down", sign = (progress ?? 0) > 0 ? "+" : "";
  return `<button type="button" class="stat-card" style="--accent:${accentOf(name)}" ${attrs}
    aria-label="${esc(`${tr("{0} : {1}", tr(name), progress == null ? tr("pas assez de données") : tr("{0} % sur 30 jours", `${sign}${progress}`))}. ${action}`)}">
    ${drawing(name)}<span><small>${esc(tr(name))}</small><b class="${tone}">${progress == null ? "--" : `${sign}${progress}%`}${tone ? icon(tone === "up" ? "insights" : "trendDown") : ""}</b></span></button>`;
}

/** An exercise with the best set of its last session, and + to log a set without leaving the list. */
export function exerciseCard(exercise: Exercise, records: WorkoutRecord[]) {
  const last = workoutSessions(exercise, records)[0];
  return `<article class="exercise-card" style="--accent:${accentOf(exercise.category)}">${art(exercise.category)}
    <a href="#e/${exercise.id}"><b>${esc(exercise.name)}</b><span class="sr-only">${esc(tr(exercise.category))}</span><span class="last">${last
      ? `${esc(setLabel(exercise, last.best))}${last.record ? `<span class="badge-pr">PR</span>` : last.change ? change(last.change) : ""}`
      : tr("Aucune série")}</span></a>
    <button type="button" class="icon-btn accent" data-log="${exercise.id}" aria-label="${esc(tr("Noter une série : {0}", exercise.name))}">${icon("plus")}</button></article>`;
}

export function homeView(main: HTMLElement) {
  const s = store.data(), byExercise = groupBy(s.records, r => r.exerciseId);
  const progress = calculateCategoryProgress(s.exercises, s.records);
  const rows = buildDashboardExerciseRows(s.exercises, s.records);
  const account = cloud.currentAccount();
  const latest = rows[0]?.latestDate ?? -Infinity;
  const sub = Number.isFinite(latest) ? tr("Dernière séance {0}", relativeTime(latest).toLowerCase()) : exerciseCount(rows.length);
  main.innerHTML = `
    <h1 class="sr-only">${tr("Accueil")}</h1>
    <header class="home-top"${searching ? " hidden" : ""}>
      <img class="home-logo" src="img/logo.webp" alt="Track">
      <a class="badge-stage" href="#p/s" title="${tr("Version candidate 1.1 : dernières vérifications avant la version finale")}">${tr("Bêta")}</a>
      <a class="avatar" href="#p" aria-label="${tr("Profil et données")}">${account?.photo ? `<img src="${esc(account.photo)}" alt="" referrerpolicy="no-referrer">` : icon("user")}</a>
    </header>
    <section class="home-stats"${searching ? " hidden" : ""}>
      <h2>${tr("Progression sur 30 jours")}</h2>
      <div class="stat-cards">${CATEGORIES.map(c => muscleCard(c.name, progress.get(c.name) ?? null,
        `data-filter="${esc(c.name)}" aria-pressed="${filter === c.name}"`, tr("Filtrer les exercices"))).join("")}</div>
    </section>
    <div class="list-head">
      <div><h2>${tr("Mes exercices")}</h2><small class="muted count"></small></div>
      <button class="icon-btn" data-search aria-pressed="${searching}" aria-label="${tr("Rechercher")}">${icon("search")}</button>
      <button class="btn primary add" data-add>${icon("plus")} ${tr("Ajouter")}</button>
    </div>
    ${searching ? `<label class="search-field">${icon("search")}<input type="search" placeholder="${tr("Rechercher un exercice")}" aria-label="${tr("Rechercher un exercice")}" value="${esc(query)}" enterkeyhint="search">
        <button class="clear" data-clear aria-label="${query ? tr("Effacer la recherche") : tr("Fermer la recherche")}">${icon("close")}</button></label>` : ""}
    <div class="exercise-list"></div>
    ${searching ? "" : siteLinks("site-links")}`;

  const drawList = () => {
    const q = catalogSearchKey(query.trim());
    // While searching, the muscle group is ignored (the whole list is searched), as on the phone.
    const shown = rows.filter(r => (searching || filter == null || r.exercise.category === filter) && (!q || catalogSearchKey(r.exercise.name).includes(q)));
    $(".count", main).innerHTML = searching ? esc(q ? plural(shown.length, "{0} résultat", "{0} résultats") : tr("Tous les exercices"))
      : filter ? `${esc(tr(filter))}, ${exerciseCount(shown.length)} <button class="link" data-filter="">${tr("Tout voir")}</button>` : esc(sub);
    $(".exercise-list", main).innerHTML = shown.map(r => exerciseCard(r.exercise, byExercise.get(r.exercise.id) ?? [])).join("")
      || (s.exercises.length ? `<p class="empty">${tr("Aucun exercice trouvé.")}</p>`
        : `<div class="empty"><b>${tr("Bienvenue dans Track")}</b>${tr("Ajoute ton premier exercice, ou importe tes données du téléphone depuis le profil.")}</div>`);
  };
  drawList();

  const redraw = () => dispatchEvent(new HashChangeEvent("hashchange"));
  const input = main.querySelector<HTMLInputElement>("input[type=search]");
  if (input) {
    input.addEventListener("input", () => {
      const hadText = !!query; query = input.value; drawList();
      if (hadText !== !!query) $("[data-clear]", main).setAttribute("aria-label", query ? tr("Effacer la recherche") : tr("Fermer la recherche"));
    });
    input.addEventListener("keydown", event => { if (event.key === "Escape") { searching = false; query = ""; redraw(); } });
    if (document.activeElement === document.body || document.activeElement?.closest("[data-search]") || !document.activeElement) input.focus();
  }
  main.addEventListener("click", event => {
    const target = event.target as Element;
    const f = target.closest<HTMLElement>("[data-filter]"), log = target.closest<HTMLElement>("[data-log]");
    if (f) {
      const value = f.dataset.filter || filter, left = $(".stat-cards", main).scrollLeft;
      filter = filter === value ? null : value;
      redraw();
      const cards = document.querySelector<HTMLElement>("main .stat-cards");
      if (cards) cards.scrollLeft = left;
      cards?.querySelector<HTMLElement>(`[data-filter="${CSS.escape(value ?? "")}"]`)?.focus({ preventScroll: true });
    } else if (log) {
      const exercise = s.exercises.find(e => e.id === Number(log.dataset.log));
      if (exercise) recordDialog(exercise);
    } else if (target.closest("[data-search]")) {
      searching = !searching; query = "";
      redraw();
      if (searching) document.querySelector<HTMLInputElement>("main input[type=search]")?.focus();
      else document.querySelector<HTMLElement>("main [data-search]")?.focus();
    } else if (target.closest("[data-clear]")) {
      if (query) { query = ""; input!.value = ""; drawList(); input!.focus(); }
      else { searching = false; redraw(); document.querySelector<HTMLElement>("main [data-search]")?.focus(); }
    } else if (target.closest("[data-add]")) {
      exerciseDialog(undefined, created => { location.hash = `#e/${created.id}`; });
    }
  });
}

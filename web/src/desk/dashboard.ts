// Home of tablets and computers, kept light: the 30-day trend of each muscle group (a click filters), then the exercises
// trained last, each with a button to log a set. The figures and the goals are on their own page. Without data: how to start.
import { CATEGORIES, catalogSearchKey } from "../domain/catalog.ts";
import { relativeTime } from "../domain/chart.ts";
import { buildDashboardExerciseRows, calculateCategoryProgress } from "../domain/history.ts";
import { groupBy } from "../domain/model.ts";
import * as store from "../store.ts";
import * as cloud from "../cloud/session.ts";
import { exerciseDialog, recordDialog } from "../ui/dialogs.ts";
import { $, esc, icon } from "../ui/dom.ts";
import { exerciseCard, muscleCard } from "../ui/home.ts";
import { pageHead, searchField } from "./shell.ts";
import { plural, tr } from "../i18n.ts";

const SHOWN = 6;
const shown = { query: "", category: "" };

const welcome = () => `${pageHead(tr("Accueil"))}
  <section class="d-panel d-welcome">
    <div><h2>${tr("Commence ton suivi")}</h2>
      <p>${tr("Ajoute un premier exercice, ou retrouve ceux de ton téléphone. Tes séances, ta progression et tes objectifs s’afficheront ici.")}</p></div>
    <div class="d-start">
      <button data-add>${icon("plus")}<span><b>${tr("Ajouter un exercice")}</b><small>${tr("Depuis le catalogue ou en saisie libre")}</small></span>${icon("chevron")}</button>
      ${cloud.available() && !cloud.currentAccount() ? `<a href="#p">${icon("cloud")}<span><b>${tr("Se connecter avec Google")}</b><small>${tr("Synchronise ce navigateur avec l’app Android")}</small></span>${icon("chevron")}</a>` : ""}
      <a href="#p/s">${icon("upload")}<span><b>${tr("Importer un export")}</b><small>${tr("Le fichier JSON exporté depuis le téléphone")}</small></span>${icon("chevron")}</a>
    </div>
  </section>`;

export function dashboardView(main: HTMLElement) {
  const { exercises, records } = store.data();
  main.addEventListener("click", event => {
    const target = event.target as Element, log = target.closest<HTMLElement>("[data-log]"), group = target.closest<HTMLElement>("[data-filter]");
    if (target.closest("[data-add]")) exerciseDialog(undefined, created => { location.hash = `#e/${created.id}`; });
    else if (log) { const e = exercises.find(x => x.id === Number(log.dataset.log)); if (e) recordDialog(e); }
    else if (group) { shown.category = shown.category === group.dataset.filter ? "" : group.dataset.filter!; draw(); }
  });
  let draw = () => {};
  if (!exercises.length) { main.innerHTML = welcome(); return; }

  const muscles = calculateCategoryProgress(exercises, records), byExercise = groupBy(records, r => r.exerciseId);
  const rows = buildDashboardExerciseRows(exercises, records), latest = rows[0].latestDate;
  main.innerHTML = `${pageHead(tr("Accueil"), Number.isFinite(latest) ? tr("Dernière séance {0}", relativeTime(latest).toLowerCase()) : "",
    `${searchField(tr("Rechercher un exercice"), shown.query)}<button class="d-btn primary" data-add>${icon("plus")} ${tr("Ajouter un exercice")}</button>`)}
    <section class="d-muscles" aria-label="${tr("Progression sur 30 jours")}">${CATEGORIES.map(c => muscleCard(c.name, muscles.get(c.name) ?? null, `data-filter="${esc(c.name)}"`, tr("Voir ses exercices"))).join("")}</section>
    <div class="d-section"><h2></h2><a class="d-link" href="#e">${tr("Tous les exercices")}</a></div>
    <div class="d-recent"></div>`;
  draw = () => {
    const q = catalogSearchKey(shown.query.trim());
    const list = q ? rows.filter(r => catalogSearchKey(r.exercise.name).includes(q)) : shown.category ? rows.filter(r => r.exercise.category === shown.category) : rows.slice(0, SHOWN);
    $(".d-section h2", main).textContent = q ? plural(list.length, "{0} résultat", "{0} résultats") : tr(shown.category) || tr("Derniers exercices");
    $(".d-recent", main).innerHTML = list.map(r => exerciseCard(r.exercise, byExercise.get(r.exercise.id) ?? [])).join("") || `<p class="d-nothing">${tr("Aucun exercice trouvé.")}</p>`;
    main.querySelectorAll<HTMLElement>("[data-filter]").forEach(b => b.setAttribute("aria-pressed", String(!q && b.dataset.filter === shown.category)));
  };
  draw();
  $("input[type=search]", main).addEventListener("input", event => { shown.query = (event.target as HTMLInputElement).value; draw(); });
}

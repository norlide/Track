// Records: the "Objectifs" tab (level and goals) and the "Mes records" tab (the best set of each exercise, large, in the
// colour of its muscle group). The phone's "Amis" tab and its step counter card need the Android app.
import { CATEGORIES, catalogSearchKey } from "../domain/catalog.ts";
import { relativeTime } from "../domain/chart.ts";
import { groupBy, type Exercise, type Goal, type WorkoutRecord } from "../domain/model.ts";
import { calculateProgressionScore, progressLabel, progressScale, PROGRESSION_LEVELS, type ProgressionScore } from "../domain/progression.ts";
import { goalProgress } from "../domain/stats.ts";
import { calculatePerformance } from "../domain/workout.ts";
import * as store from "../store.ts";
import { confirmDialog, goalDialog, openDialog, recordActionDialog, recordDialog, sheetHead } from "./dialogs.ts";
import { $, esc, icon, num } from "./dom.ts";
import { weightLabel } from "./exercise.ts";
import { accentOf, art, drawing, groupTiles, loadLabel, marks } from "./parts.ts";
import { LOCALE, plural, tr } from "../i18n.ts";

let recordsFilter: string | null = null;
let searching = false;
let query = "";
/** Goals just ticked keep their place for a moment, with a short success animation (GoalsTab). */
const celebrating = new Set<string>();

/** "110 kg × 1", "+10 kg × 5" or "Poids du corps × 10" on a bodyweight exercise. */
export function goalTargetLabel(goal: Goal, exercise: Exercise | undefined) {
  const load = !exercise?.isBodyweight ? `${num(goal.targetWeight)} kg` : goal.targetWeight ? `${goal.targetWeight > 0 ? "+" : "−"}${num(Math.abs(goal.targetWeight))} kg` : tr("Poids du corps");
  return `${load} × ${goal.targetReps}`;
}
export const goalModeLabel = (goal: Goal) => goal.autoValidate ? tr("validation auto{0}", goal.exactMatch ? tr(" précise") : "") : tr("validation manuelle");

export const goalsReached = (goals: Goal[]) => {
  const done = goals.filter(g => g.isCompleted).length;
  return goals.length ? plural(done, "{0} sur {1} atteint", "{0} sur {1} atteints", num(goals.length)) : "";
};

const bar = (fraction: number, label: string) => `<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.floor(fraction * 100)}" aria-label="${esc(label)}"><i style="width:${(fraction * 100).toFixed(1)}%"></i></div>`;

export function recordsView(main: HTMLElement, tab: "goals" | "best") {
  main.innerHTML = `
    <header class="records-top"><h1>${tr("Records")}</h1>${tab === "best" ? `
      <button class="icon-btn" data-methods aria-label="${tr("Comment Track calcule les records")}">${icon("info")}</button>
      <button class="icon-btn" data-search aria-pressed="${searching}" aria-label="${tr("Rechercher")}">${icon("search")}</button>` : ""}</header>
    <nav class="seg tabs" aria-label="${tr("Sections des records")}">
      <a href="#r"${tab === "goals" ? ' aria-current="page"' : ""}>${tr("Objectifs")}</a>
      <a href="#r/best"${tab === "best" ? ' aria-current="page"' : ""}>${tr("Mes records")}</a>
    </nav>
    <div class="content"></div>`;
  if (tab === "goals") goalsTab($(".content", main)); else bestTab(main, $(".content", main));
}

/** The level, how far the next one is, and what it is made of. */
export function levelCard(score: ProgressionScore) {
  return `<section class="level-card" aria-label="${tr("Ton niveau")}">
    <div class="level-top"><p><span>${tr("Ton niveau")}</span><b>${esc(score.level.title)}</b></p><button class="link" data-levels>${tr("Détails")}</button></div>
    ${bar(score.progress, tr("Progression vers le niveau suivant"))}
    <p class="level-foot"><b>${tr("{0} points", num(score.points))}</b><span>${score.nextLevel ? tr("Encore {0} pour {1}", num(score.nextLevel.minimumPoints - score.points), esc(score.nextLevel.title)) : tr("Dernier niveau atteint")}</span></p>
    ${score.exercises.length ? "" : `<p class="level-hint">${tr("Enregistre un exercice sur deux jours pour mesurer tes progrès.")}</p>`}
  </section>`;
}

/** A goal: its card opens its details, the round button marks it as reached. */
export function goalCard(goal: Goal, exercise: Exercise | undefined, records: WorkoutRecord[]) {
  const done = goal.isCompleted, p = done ? null : goalProgress(goal, exercise, records);
  return `<article class="goal-card${done ? " done" : ""}${celebrating.has(goal.id) ? " celebrate" : ""}" data-goal="${esc(goal.id)}" style="--accent:${exercise ? accentOf(exercise.category) : "var(--purple)"}">
    <div class="goal-top">${exercise ? art(exercise.category) : `<span class="art">${icon("flag")}</span>`}
      <button class="goal-open" data-goal-menu="${esc(goal.id)}"><b>${esc(goal.name)}</b><small>${done ? tr("Objectif atteint") : esc(`${goalTargetLabel(goal, exercise)}, ${goalModeLabel(goal)}`)}</small><span class="sr-only"> ${tr(": options de l’objectif")}</span></button>
      <button class="goal-check" data-toggle="${esc(goal.id)}" aria-pressed="${done}" aria-label="${done ? tr("Marquer l’objectif comme non atteint") : tr("Marquer l’objectif comme atteint")}">${icon("check")}</button></div>
    ${p ? `<div class="goal-bar">${bar(p.fraction, tr("Avancement"))}<b>${Math.floor(p.fraction * 100)}%</b></div>` : ""}
  </article>`;
}

/** The goals in progress first, then those reached. */
export function goalCards() {
  const { exercises, goals, records } = store.data();
  const byId = new Map(exercises.map(e => [e.id, e])), byExercise = groupBy(records, r => r.exerciseId);
  const later = (g: Goal) => Number(g.isCompleted && !celebrating.has(g.id));
  return goals.toSorted((a, b) => later(a) - later(b)).map(g => { const e = byId.get(g.linkedExerciseId ?? -1); return goalCard(g, e, byExercise.get(e?.id ?? -1) ?? []); }).join("");
}

const emptyState = (title: string, text: string) => `<div class="empty"><b>${esc(title)}</b>${esc(text)}</div>`;

/** The clicks on the level and on the goals, the same on phones and computers. */
export function goalActions(root: HTMLElement, score: ProgressionScore) {
  root.addEventListener("click", async event => {
    const t = event.target as Element, goals = store.data().goals;
    const toggle = t.closest<HTMLElement>("[data-toggle]")?.dataset.toggle, menu = t.closest<HTMLElement>("[data-goal-menu]")?.dataset.goalMenu;
    if (t.closest("[data-add-goal]")) goalDialog();
    else if (t.closest("[data-levels]")) levelsDialog(score);
    else if (toggle) {
      if (goals.some(g => g.id === toggle && !g.isCompleted)) {
        celebrating.add(toggle);
        setTimeout(() => { celebrating.delete(toggle); if (location.hash === "#r") dispatchEvent(new HashChangeEvent("hashchange")); }, 650);
      }
      await store.toggleGoal(toggle);
      document.querySelector<HTMLElement>(`main [data-toggle="${CSS.escape(toggle)}"]`)?.focus();
    } else if (menu) { const g = goals.find(x => x.id === menu); if (g) goalMenu(g); }
  });
}

function goalsTab(root: HTMLElement) {
  const { exercises, records, goals } = store.data(), score = calculateProgressionScore(exercises, records);
  root.innerHTML = `${levelCard(score)}
    <div class="section-title"><h2>${tr("Mes objectifs")}</h2>${goals.length ? `<small class="muted">${goalsReached(goals)}</small>` : ""}</div>
    ${goals.length ? `<div class="goal-list">${goalCards()}</div>` : emptyState(tr("Aucun objectif pour le moment"), tr("Ajoute un objectif de poids ou de répétitions pour fixer ton prochain cap."))}
    <div class="cta purple"><button class="btn primary" data-add-goal>${icon("plus")} ${tr("Nouvel objectif")}</button></div>`;
  goalActions(root, score);
}

/** A goal in detail: target, where the exercise stands, then edit and delete. */
export function goalMenu(goal: Goal) {
  const { exercises, records } = store.data();
  const exercise = exercises.find(e => e.id === goal.linkedExerciseId), p = goalProgress(goal, exercise, records);
  const mode = goalModeLabel(goal);
  openDialog(`${sheetHead(exercise ? art(exercise.category) : `<span class="art purple">${icon("flag")}</span>`, goal.name, exercise?.name ?? tr("Objectif personnel"), true)}
    <p class="goal-detail"><b>${esc(goalTargetLabel(goal, exercise))}</b><span>${esc(mode[0].toUpperCase() + mode.slice(1))}</span></p>
    ${p ? `<div class="goal-bar">${bar(p.fraction, tr("Avancement"))}<b>${Math.floor(p.fraction * 100)}%</b></div><p class="muted small">${tr("Ta meilleure performance : {0} kg sur {1} kg.", num(p.best, 1), num(p.target, 1))}</p>` : ""}
    ${exercise ? `<button class="btn wide menu-item" data-open-exercise>${icon("dumbbell")} ${tr("Voir l’exercice")}</button>` : ""}
    <button class="btn wide menu-item" data-edit>${icon("edit")} ${tr("Modifier")}</button>
    <button class="btn wide menu-item danger-soft" data-delete>${icon("trash")} ${tr("Supprimer")}</button>`, (d, close) => {
    d.querySelector("[data-open-exercise]")?.addEventListener("click", () => { close(); location.hash = `#e/${exercise!.id}`; });
    $("[data-edit]", d).addEventListener("click", () => { close(); goalDialog(goal); });
    $("[data-delete]", d).addEventListener("click", async () => {
      close();
      if (await confirmDialog(tr("Supprimer l'objectif ?"), tr("Voulez-vous vraiment supprimer cet objectif ?"))) store.deleteGoal(goal.id);
    });
  });
}

/** LevelsDialog: level, exercises (3 first, then all), every level and how it works. */
export function levelsDialog(score: ProgressionScore) {
  const exerciseRow = (p: ProgressionScore["exercises"][number]) =>
    `<div class="levels-row"><span>${esc(p.exercise.name)}</span><b class="purple">${tr("+{0} pts", p.points.toLocaleString(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 }))}</b></div>`;
  openDialog(`<div class="levels">
    <div class="levels-head"><div><h3>${tr("Ta progression")}</h3><small class="muted">${tr("1 % de progrès = 1 point")}</small></div>${icon("trophy")}</div>
    <div class="levels-box">
      <div class="levels-row"><span><small class="muted">${tr("Ton niveau")}</small><b class="big">${esc(score.level.title)}</b></span><b class="purple">${tr("{0} pts", score.points)}</b></div>
      <div class="bar purple"><i style="width:${(score.progress * 100).toFixed(1)}%"></i></div>
      <small class="muted">${esc(progressScale(score))}</small>
      <small class="muted">${esc(progressLabel(score))}</small>
      <small class="muted">${score.nextLevel ? tr("Encore {0} pts pour {1}", score.nextLevel.minimumPoints - score.points, esc(score.nextLevel.title)) : tr("Dernier niveau atteint")}</small>
    </div>
    <h4 class="levels-label">${tr("Tes exercices")}</h4>
    ${score.exercises.length ? `${score.exercises.slice(0, 3).map(exerciseRow).join("")}
      ${score.exercises.length > 3 ? `<div class="more-exercises" hidden>${score.exercises.slice(3).map(exerciseRow).join("")}</div>
        <button class="link purple" data-more>${tr("Voir les {0} exercices", score.exercises.length)}</button>` : ""}`
      : `<p class="muted small">${tr("Enregistre un exercice sur deux jours pour voir tes progrès.")}</p>`}
    <details class="disclosure"><summary>${tr("Tous les niveaux")}</summary>
      ${PROGRESSION_LEVELS.map(l => `<div class="levels-row${l === score.level ? " purple" : " muted"}"><span>${esc(l.title)}${l === score.level ? tr(" · actuel") : ""}</span><span>${tr("{0} pts", l.minimumPoints)}</span></div>`).join("")}</details>
    <details class="disclosure"><summary>${tr("Comment ça marche ?")}</summary>
      <p class="muted small">${tr("1 % de progrès en 1RM estimé = 1 point, jusqu’à 100 pts par exercice.")}</p>
      <p class="muted small">${tr("On compare ton meilleur résultat au meilleur du premier jour.")}</p>
      <p class="muted small">${tr("2 jours distincts · 1 à 12 reps · poids du corps renseigné si nécessaire.")}</p>
      <p class="muted small">${tr("Total arrondi à l’entier inférieur ; il change si tu modifies ton historique.")}</p></details>
    <button class="btn text purple wide" data-close>${tr("Fermer")}</button></div>`, d => {
    d.querySelector("[data-more]")?.addEventListener("click", event => {
      const more = $<HTMLElement>(".more-exercises", d), button = event.currentTarget as HTMLElement;
      more.hidden = !more.hidden;
      button.textContent = more.hidden ? tr("Voir les {0} exercices", score.exercises.length) : tr("Voir moins");
    });
  });
}

export function methodsDialog() {
  openDialog(`<h3>${tr("Comment Track calcule")}</h3>
    <p><b>${tr("Performance (records, médailles, objectifs)")}</b></p>
    <p class="muted">${tr("Formule d'Epley : charge × (1 + répétitions ÷ 30), quel que soit le nombre de répétitions. Ainsi, un exercice fait uniquement en séries longues a quand même un record. En mode pro, le RIR ou le RPE noté s'ajoute aux répétitions faites (4 au plus, sans dépasser 12 au total) : 100 kg × 5 à RIR 2 compte comme 100 kg × 7.")}</p>
    <p><b>${tr("1RM estimé (score de progression, analyse PC)")}</b></p>
    <p class="muted">${tr("Même formule, mais seulement de 1 à 12 répétitions : au-delà, l'estimation est trop imprécise. Un record de 15 répétitions ou plus n'entre donc pas dans le score de progression. En mode pro, le RIR ou le RPE compte de la même façon.")}</p>
    <p><b>${tr("Exercices au poids du corps")}</b></p>
    <p class="muted">${tr("Charge = poids du corps enregistré dans la série + lest. Sans poids du corps enregistré, la performance ne compte que le lest et la série n'a pas de 1RM estimé. Renseigne ton poids dans le profil pour que tes séries soient comparables.")}</p>
    <div class="actions"><button class="btn text purple" data-close>${tr("Fermer")}</button></div>`);
}

/** Best set of every exercise that has one (GymViewModel.exerciseRecords: highest performance, first one on a tie). */
export function personalRecords(exercises: Exercise[], records: WorkoutRecord[]) {
  const byExercise = new Map<number, WorkoutRecord[]>();
  for (const r of records) { const list = byExercise.get(r.exerciseId); if (list) list.push(r); else byExercise.set(r.exerciseId, [r]); }
  return exercises.flatMap(exercise => {
    let best: WorkoutRecord | undefined, bestPerf = -Infinity;
    for (const r of byExercise.get(exercise.id) ?? []) {
      const perf = calculatePerformance(exercise, r);
      if (perf > bestPerf) { best = r; bestPerf = perf; }
    }
    return best ? [{ exercise, record: best, performance: bestPerf }] : [];
  });
}

/** Strongest first within a muscle group, the groups in their usual order. */
export function byGroup<T extends { exercise: Exercise; performance: number }>(list: T[]) {
  const rank = (x: T) => { const i = CATEGORIES.findIndex(c => c.name === x.exercise.category); return i < 0 ? CATEGORIES.length : i; };
  return list.toSorted((a, b) => rank(a) - rank(b) || a.exercise.category.localeCompare(b.exercise.category, LOCALE) || b.performance - a.performance);
}

function bestTab(main: HTMLElement, root: HTMLElement) {
  const s = store.data();
  const favorites = new Set(s.favoriteRecordIds ?? []);
  const all = byGroup(personalRecords(s.exercises, s.records));
  root.innerHTML = `
    ${searching ? `<label class="search-field purple">${icon("search")}<input type="search" placeholder="${tr("Rechercher un record")}" aria-label="${tr("Rechercher un record")}" value="${esc(query)}" enterkeyhint="search">
        <button class="clear" data-clear aria-label="${query ? tr("Effacer la recherche") : tr("Fermer la recherche")}">${icon("close")}</button></label><p class="hint results" role="status"></p>`
    : groupTiles(CATEGORIES.map(c => c.name), recordsFilter)}
    <div class="pr-list"></div>`;

  const drawList = () => {
    const q = catalogSearchKey(query.trim());
    const visible = all.filter(x => (searching || recordsFilter == null || x.exercise.category === recordsFilter) && (!q || catalogSearchKey(x.exercise.name).includes(q)));
    const results = root.querySelector(".results");
    if (results) results.textContent = q ? plural(visible.length, "{0} résultat", "{0} résultats") : tr("Tous les records");
    $(".pr-list", root).innerHTML = visible.map(({ exercise, record }) => `
      <button class="pr-card" data-pr="${record.id}" style="--accent:${accentOf(exercise.category)}">
        <span class="pr-text"><b>${esc(exercise.name)}</b>
          <span class="pr-load"><strong>${esc(loadLabel(exercise, record))}</strong><span>× ${record.reps}</span></span>
          <span class="pr-foot">${marks({ record: true, favorite: favorites.has(record.id), note: !!record.note?.trim() })}${esc(relativeTime(record.date))}</span></span>
        ${drawing(exercise.category)}
      </button>`).join("")
      || (all.length ? emptyState(tr("Aucun record ici"), tr("Essaie un autre groupe musculaire ou un autre nom.")) : emptyState(tr("Aucun record pour l’instant"), tr("Tes meilleures séries apparaîtront ici dès la première série notée.")));
  };
  drawList();

  const redraw = () => dispatchEvent(new HashChangeEvent("hashchange"));
  const input = root.querySelector<HTMLInputElement>("input[type=search]");
  if (input) {
    input.addEventListener("input", () => { query = input.value; drawList(); $("[data-clear]", root).setAttribute("aria-label", query ? tr("Effacer la recherche") : tr("Fermer la recherche")); });
    input.addEventListener("keydown", event => { if (event.key === "Escape") { searching = false; query = ""; redraw(); } });
  }
  main.addEventListener("click", event => {
    const t = event.target as Element;
    const f = t.closest<HTMLElement>("[data-filter]"), pr = t.closest<HTMLElement>("[data-pr]")?.dataset.pr;
    if (f) {
      const value = f.dataset.filter || null, left = $(".tiles", root).scrollLeft;
      recordsFilter = recordsFilter === value ? null : value;
      redraw();
      const tiles = document.querySelector<HTMLElement>("main .tiles");
      if (tiles) tiles.scrollLeft = left;
      tiles?.querySelector<HTMLElement>(`[data-filter="${CSS.escape(f.dataset.filter ?? "")}"]`)?.focus({ preventScroll: true });
    } else if (t.closest("[data-methods]")) methodsDialog();
    else if (t.closest("[data-search]")) {
      searching = !searching; query = "";
      redraw();
      document.querySelector<HTMLElement>(searching ? "main input[type=search]" : "main [data-search]")?.focus();
    } else if (t.closest("[data-clear]")) {
      if (query) { query = ""; input!.value = ""; drawList(); input!.focus(); }
      else { searching = false; redraw(); }
    } else if (pr) {
      const x = all.find(x => x.record.id === Number(pr));
      if (x) recordSheet(x.exercise, x.record, x.performance);
    }
  });
}

/** PersonalRecordSheet: the record, its performance and date, favourite, share, and a way to its exercise. */
export function recordSheet(exercise: Exercise, record: WorkoutRecord, performance: number) {
  recordActionDialog(exercise, record, {
    label: `${weightLabel(exercise, record)} × ${record.reps}`,
    personalRecord: true,
    performance: `${num(performance, 1)} kg`,
    category: exercise.category,
    title: exercise.name,
    onEdit: () => recordDialog(exercise, record),
    onDelete: async () => {
      if (await confirmDialog(tr("Supprimer ce record ?"), tr("Voulez-vous vraiment effacer cette performance ?"))) store.deleteRecord(record.id);
    },
    onOpenExercise: () => { location.hash = `#e/${exercise.id}`; },
  });
}

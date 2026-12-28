// One exercise on a phone: what it is and its record, its chart, then its history, one line per session. A tap on a line
// shows its sets; a tap on a set (or on a point of the curve) opens its actions.
import type { Exercise, WorkoutRecord } from "../domain/model.ts";
import { estimateSmoothedExerciseProgressPercent, workoutSessions, type WorkoutSession } from "../domain/history.ts";
import { calculatePerformance, formatWeightDisplay } from "../domain/workout.ts";
import * as store from "../store.ts";
import { analysisDialog } from "./analysis.ts";
import { confirmDialog, deleteExerciseDialog, exerciseDialog, infoDialog, openDialog, recordActionDialog, recordDialog } from "./dialogs.ts";
import { $, clockTime, esc, icon, num } from "./dom.ts";
import { chartChoice, exerciseChart, newChartView, type ChartView } from "./exerciseChart.ts";
import { accentOf, change, drawing, effort, marks, setLabel, shortSet } from "./parts.ts";
import { LOCALE, tr } from "../i18n.ts";

/** What the screen remembers while it is redrawn (data change), reset when another exercise is opened. */
let view: { exercise: number; chart: ChartView; open: Set<string> } = { exercise: 0, chart: newChartView(), open: new Set() };

/** The phone's label ("PDC 80.0kg + 10.0kg"), with French numbers: "PDC 80 kg + 10 kg". */
export const weightLabel = (e: Exercise, r: WorkoutRecord) =>
  formatWeightDisplay(e, r).replace(/\d+(\.\d+)?kg/g, m => `${num(parseFloat(m))} kg`);

/** The record of an exercise: its best performance, the first time it was reached. */
export const recordOf = (exercise: Exercise, sessions: WorkoutSession[]) => sessions.toReversed()
  .reduce<WorkoutRecord | undefined>((b, s) => !b || Math.fround(calculatePerformance(exercise, s.best)) > Math.fround(calculatePerformance(exercise, b)) ? s.best : b, undefined);

/** Actions on a set of the history, or of the curve. */
export function openSet(exercise: Exercise, record: WorkoutRecord, best: WorkoutRecord | undefined) {
  recordActionDialog(exercise, record, {
    label: `${weightLabel(exercise, record)} × ${record.reps}`,
    personalRecord: !!best && Math.fround(calculatePerformance(exercise, record)) === Math.fround(calculatePerformance(exercise, best)),
    onEdit: () => recordDialog(exercise, record),
    onDelete: async () => {
      if (await confirmDialog(tr("Supprimer ce record ?"), tr("Voulez-vous vraiment effacer cette performance ?"))) store.deleteRecord(record.id);
    },
  });
}

/** The "…" menu of an exercise: edit, how Track calculates, delete. */
export function exerciseMenu(exercise: Exercise, onDeleted: () => void) {
  openDialog(`<h3>${esc(exercise.name)}</h3>
    <button class="btn wide menu-item" data-edit>${icon("edit")} ${tr("Modifier l’exercice")}</button>
    <button class="btn wide menu-item" data-methods>${icon("info")} ${tr("Comment Track calcule")}</button>
    <button class="btn wide menu-item danger-soft" data-delete>${icon("trash")} ${tr("Supprimer l’exercice")}</button>
    <div class="actions"><button class="btn text" data-close>${tr("Fermer")}</button></div>`, (d, close) => {
    $("[data-edit]", d).addEventListener("click", () => { close(); exerciseDialog(exercise); });
    $("[data-methods]", d).addEventListener("click", () => { close(); infoDialog(tr("Comment Track calcule"), [
      tr("Performance (records, objectifs, courbe Progression) : formule d'Epley, charge × (1 + répétitions ÷ 30), quel que soit le nombre de répétitions. Le RIR ou le RPE noté s'ajoute aux répétitions faites (4 au plus, sans dépasser 12 au total)."),
      tr("Évolution : la meilleure performance de la séance, comparée à celle de la séance d’avant."),
      tr("Rep max : poids estimé pour 1 à 20 répétitions à partir de ton record ou de ta série la plus récente sur la période."),
      tr("1RM estimé (score de progression) : même formule, mais seulement de 1 à 12 répétitions ; le RIR ou le RPE compte de la même façon."),
      tr("Exercices au poids du corps : charge = poids du corps enregistré dans la série + lest."),
    ]); });
    $("[data-delete]", d).addEventListener("click", async () => {
      close();
      if (await deleteExerciseDialog(exercise)) { await store.deleteExercise(exercise.id); onDeleted(); }
    });
  });
}

const month = new Intl.DateTimeFormat(LOCALE, { month: "short" });
/** "16" over "déc.", and the year once it is not this one. */
const dayMark = (millis: number) => {
  const d = new Date(millis), year = d.getFullYear() === new Date().getFullYear() ? "" : ` ${String(d.getFullYear()).slice(2)}`;
  return `<span class="day"><b>${d.getDate()}</b> ${esc(month.format(d))}${year}</span>`;
};

export function exerciseView(main: HTMLElement, id: number): () => void {
  const s = store.data();
  const exercise = s.exercises.find(e => e.id === id);
  if (!exercise) {
    main.innerHTML = `<header class="bar-top"><a class="icon-btn" href="#" aria-label="${tr("Retour")}">${icon("back")}</a></header>
      <h1 class="sr-only">${tr("Exercice introuvable")}</h1><div class="empty"><b>${tr("Cet exercice n'existe plus")}</b>${tr("Il a peut-être été supprimé sur un autre appareil.")}</div>`;
    return () => {};
  }
  if (view.exercise !== id) view = { exercise: id, chart: newChartView(), open: new Set() };
  const records = s.records.filter(r => r.exerciseId === id);
  const sessions = workoutSessions(exercise, records), best = recordOf(exercise, sessions);
  const favorites = new Set(s.favoriteRecordIds ?? []);
  const trend = estimateSmoothedExerciseProgressPercent(exercise, records), percent = trend == null ? null : Math.round(trend) || 0;
  const marksOf = (r: WorkoutRecord) => marks({ record: r === best, favorite: favorites.has(r.id), note: !!r.note });
  const performance = (r: WorkoutRecord) => `${num(calculatePerformance(exercise, r), 1)} kg`;
  const chart = exerciseChart(exercise, records, view.chart);

  const line = (session: WorkoutSession) => {
    const { day, sets, best: top } = session, single = sets.length === 1, open = view.open.has(day);
    return `<article class="session">
      <button class="session-line" ${single ? `data-record="${top.id}"` : `data-day="${day}" aria-expanded="${open}"`}>
        ${dayMark(sets[0].date)}
        <span class="grow"><span class="best${top === best ? " record" : ""}">${esc(setLabel(exercise, top))}${single ? effort(top) : ""}${marksOf(top)}</span>
          <small>${single ? tr("Performance {0}", performance(top)) : esc(sets.map(r => shortSet(exercise, r)).join(", "))}</small></span>
        ${change(session.change)}
      </button>
      ${open && !single ? `<div class="sets">${sets.map(r => `<button class="setrow" data-record="${r.id}">
          <span class="time">${esc(clockTime(r.date))}</span>
          <span class="grow"><span class="best${r === best ? " record" : ""}">${esc(weightLabel(exercise, r))} × ${r.reps}${effort(r)}${marksOf(r)}</span>
            <small class="perf">${tr("Performance : {0}", performance(r))}</small></span>${icon("chevron")}</button>`).join("")}</div>` : ""}
    </article>`;
  };

  main.innerHTML = `
    <header class="bar-top">
      <a class="icon-btn" href="#" aria-label="${tr("Retour")}">${icon("back")}</a><span class="grow"></span>
      <button class="icon-btn accent" data-analysis aria-label="${tr("Analyser avec une IA")}">${icon("insights")}</button>
      <button class="icon-btn" data-menu aria-label="${tr("Modifier, supprimer, aide au calcul")}">${icon("more")}</button>
    </header>
    <section class="ex-hero" style="--accent:${accentOf(exercise.category)}">
      <div><h1>${esc(exercise.name)}</h1>
        <p>${esc(tr(exercise.category))}${percent == null ? "" : `, ${tr("{0} % sur 30 jours", `${percent > 0 ? "+" : ""}${percent}`)}`}</p>
        ${best ? `<p class="pr">${icon("trophy")}<span class="sr-only">${tr("Record :")} </span>${esc(setLabel(exercise, best))}</p>` : ""}</div>
      ${drawing(exercise.category)}
    </section>
    <div class="ex-body">${chart.html}
    <section class="ex-history"><h2>${tr("Historique")}</h2>
      ${sessions.map(line).join("") || `<div class="empty"><b>${tr("Aucune série enregistrée")}</b>${tr("Note ta première série avec le bouton ci-dessous.")}</div>`}
    </section></div>
    <div class="cta"><button class="btn primary" data-add>${icon("plus")} ${tr("Nouvelle série")}</button></div>`;

  const stop = chart.mount(main, r => openSet(exercise, r, best));
  main.addEventListener("click", event => {
    const t = event.target as Element;
    const pick = (attr: string) => t.closest<HTMLElement>(`[${attr}]`)?.getAttribute(attr);
    // Redrawn by the router (same route: the scroll position is kept), which also stops this screen's chart.
    // Keyboard focus stays on the control that was used.
    const redraw = (selector: string) => {
      const ranges = main.querySelector(".seg.range")?.scrollLeft ?? 0;
      dispatchEvent(new HashChangeEvent("hashchange"));
      const seg = document.querySelector("main .seg.range");
      if (seg) seg.scrollLeft = ranges;
      document.querySelector<HTMLElement>(`main ${selector}`)?.focus({ preventScroll: true });
    };
    const choice = chartChoice(t, view.chart), day = pick("data-day"), record = pick("data-record");
    if (choice) redraw(choice);
    else if (t.closest("[data-add]")) recordDialog(exercise);
    else if (t.closest("[data-analysis]")) analysisDialog(exercise);
    else if (t.closest("[data-menu]")) exerciseMenu(exercise, () => { location.hash = "#"; });
    else if (day) {
      if (!view.open.delete(day)) view.open.add(day);
      redraw(`[data-day="${day}"]`);
    } else if (record) {
      const r = records.find(x => x.id === Number(record));
      if (r) openSet(exercise, r, best);
    }
  });
  return stop;
}

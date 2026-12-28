// The chart card of an exercise, on phones and computers: Progression (one point per session, its best set) or Rep max
// (the load estimated for 1 to 20 reps), over a chosen period.
import type { Exercise, WorkoutRecord } from "../domain/model.ts";
import { progressionLabelIndices } from "../domain/chart.ts";
import { CHART_RANGES, chartRangeForHistory, getRangeStart, workoutSessions, type ChartRange } from "../domain/history.ts";
import { calculatePerformance, estimatedWeightForReps } from "../domain/workout.ts";
import { mountPlot } from "./chart.ts";
import { $, num, shortDay } from "./dom.ts";
import { segments } from "./parts.ts";
import { plural, tr } from "../i18n.ts";

/** What the card shows, kept by its screen while it is redrawn. */
export interface ChartView { mode: string; range: ChartRange | null; basis: string }
export const newChartView = (): ChartView => ({ mode: "progression", range: null, basis: "max" });

const PERIODS: Record<ChartRange, string> = { WEEK: tr("en 1 semaine"), MONTH: tr("en 1 mois"), THREE_MONTHS: tr("en 3 mois"), SIX_MONTHS: tr("en 6 mois"), YEAR: tr("en 1 an"), ALL: tr("depuis le début") };
const RANGES = CHART_RANGES.map(r => [r.key, r.key === "ALL" ? tr("Tout") : r.label] as const);

export function exerciseChart(exercise: Exercise, records: WorkoutRecord[], view: ChartView) {
  const perfOf = (r: WorkoutRecord) => calculatePerformance(exercise, r);
  const range = chartRangeForHistory(records, view.range), start = getRangeStart(Date.now(), range);
  const inRange = records.filter(r => r.date >= start);
  const points = workoutSessions(exercise, inRange).reverse().map(s => ({ date: new Date(`${s.day}T12:00:00`).getTime(), value: perfOf(s.best), record: s.best }));
  const later = (a: WorkoutRecord, b: WorkoutRecord) => a.date - b.date || a.id - b.id;
  const base = inRange.reduce<WorkoutRecord | undefined>((b, r) => !b || (view.basis === "max" ? perfOf(r) > perfOf(b) : later(r, b) > 0) ? r : b, undefined);
  const reps = base ? Array.from({ length: 20 }, (_, i) => estimatedWeightForReps(perfOf(base), i + 1)) : [];
  const repMax = view.mode === "repmax";

  const html = `<section class="chart-card" aria-label="${tr("Évolution")}"${points.length ? ` data-testid="workout-${repMax ? "repmax" : "progression"}-chart"` : ""}>
    <div class="plot-head" aria-live="polite"></div>
    ${segments(tr("Graphique"), "data-mode", [["progression", tr("Progression")], ["repmax", tr("Rep max")]], view.mode, "mode")}
    ${points.length ? `<div class="plot-host" data-plot></div>` : `<div class="plot-host plot-empty"><span>${records.length ? tr("Aucune série sur cette période") : tr("Aucune série enregistrée")}</span>
      ${records.length ? `<button class="link" data-range="ALL">${tr("Voir tout l’historique")}</button>` : ""}</div>`}
    <div class="chart-tools">${repMax ? segments(tr("Série de référence"), "data-basis", [["max", tr("Record")], ["recent", tr("Plus récente")]], view.basis, "basis") : ""}
      ${segments(tr("Période"), "data-range", RANGES, range, "range")}</div></section>`;

  /** Draws the curve once the card is in the page; returns a function that stops it. */
  const mount = (root: ParentNode, openRecord: (record: WorkoutRecord) => void): () => void => {
    const host = root.querySelector<HTMLElement>("[data-plot]");
    if (!host) return () => {};
    const head = $(".plot-head", root);
    if (repMax) return mountPlot(host, head, {
      values: reps, labels: new Map([0, 4, 9, 14, 19].map(i => [i, String(i + 1)])),
      accent: "#34d399", seriesLabel: tr("Poids estimé"),
      header: i => plural((i ?? 0) + 1, "Pour {0} répétition", "Pour {0} répétitions"),
      valueLabel: i => `${num(reps[i], 1)} kg`, defaultIndex: 0,
    });
    const gained = points.at(-1)!.value - points[0].value;
    return mountPlot(host, head, {
      values: points.map(p => p.value),
      labels: new Map(progressionLabelIndices(points.length).map(i => [i, shortDay(points[i].date)])),
      accent: "#22d3ee", seriesLabel: tr("Performance"),
      header: i => i == null ? tr("Séance du {0}", shortDay(points.at(-1)!.date)) : tr("Séance du {0}", shortDay(points[i].date)),
      valueLabel: i => `${num(points[i].value, 1)} kg`,
      summary: points.length > 1 ? { text: `${gained > 0 ? "+" : ""}${num(gained, 1)} kg ${PERIODS[range]}`, tone: gained > 0.05 ? "up" : gained < -0.05 ? "down" : "" } : undefined,
      onSelect: i => { if (i != null) openRecord(points[i].record); },
    });
  };
  return { html, mount };
}

/** A click on one of the card's choices: updates `view` and tells whether the screen has to be drawn again. */
export function chartChoice(target: Element, view: ChartView): string | null {
  const button = target.closest<HTMLElement>("[data-mode], [data-range], [data-basis]");
  if (!button) return null;
  const { mode, range, basis } = button.dataset;
  if (mode) view.mode = mode; else if (range) view.range = range as ChartRange; else view.basis = basis!;
  return mode ? `[data-mode="${mode}"]` : range ? `[data-range="${range}"][aria-pressed]` : `[data-basis="${basis}"]`;
}

// Pieces the screens share: the muscle drawings, the load of a set, how it changed, its marks (record, favourite).
import { categoryOf } from "../domain/catalog.ts";
import { effortLabel } from "../domain/effort.ts";
import type { Exercise, WorkoutRecord } from "../domain/model.ts";
import { esc, icon, num } from "./dom.ts";
import { tr } from "../i18n.ts";

export const accentOf = (category: string) => categoryOf(category)?.color ?? "#a1a1aa";
/** The drawing of a muscle group, alone (a barbell for a group this version does not know). */
export const drawing = (category: string) => {
  const c = categoryOf(category);
  return c ? `<img src="img/${c.image}.webp" alt="" decoding="async">` : icon("dumbbell");
};
/** The drawing on a tile of its colour. */
export const art = (category: string) => `<span class="art" style="--accent:${accentOf(category)}">${drawing(category)}</span>`;

/** "75 kg"; the added load alone for a bodyweight exercise ("+15 kg", "−10 kg", "PDC"). */
export const loadLabel = (e: Exercise, r: WorkoutRecord) =>
  !e.isBodyweight ? `${num(r.weight)} kg` : r.weight ? `${r.weight > 0 ? "+" : "−"}${num(Math.abs(r.weight))} kg` : tr("PDC");
export const setLabel = (e: Exercise, r: WorkoutRecord) => `${loadLabel(e, r)} × ${r.reps}`;
/** The same without its unit, for a run of sets: "75 × 9, 75 × 6". */
export const shortSet = (e: Exercise, r: WorkoutRecord) => setLabel(e, r).replace(" kg", "");

/** "+5%", green and rising or red and falling; an arrow says it without the colour. Nothing to compare: empty. */
export function change(percent: number | null, title = tr("Par rapport à la séance d’avant")) {
  if (percent == null) return "";
  const tone = percent > 0 ? " up" : percent < 0 ? " down" : "";
  return `<span class="change${tone}" title="${esc(title)}">${percent ? icon(percent > 0 ? "insights" : "trendDown") : ""}${percent > 0 ? "+" : ""}${percent}%</span>`;
}

/** Discreet marks of a set: a gold cup for the record, a heart for a favourite, a sheet for a note. */
export const marks = (m: { record?: boolean; favorite?: boolean; note?: boolean }) => {
  const mark = (cls: string, name: Parameters<typeof icon>[0], label: string) => `<span class="mark ${cls}" title="${label}"><span class="sr-only">${label}</span>${icon(name)}</span>`;
  return `${m.record ? mark("cup", "trophy", tr("Record")) : ""}${m.favorite ? mark("fav", "heartOn", tr("Favori")) : ""}${m.note ? mark("note", "note", tr("Note")) : ""}`;
};

/** "RIR 2" in small, or nothing. */
export const effort = (r: WorkoutRecord) => effortLabel(r) ? `<span class="effort">${esc(effortLabel(r))}</span>` : "";

/** Choices side by side, one of them on. `items`: value and label. */
export const segments = (label: string, attr: string, items: readonly (readonly [string, string])[], value: string, cls = "") =>
  `<div class="seg ${cls}" role="group" aria-label="${esc(label)}">${items.map(([key, text]) =>
    `<button type="button" ${attr}="${esc(key)}" aria-pressed="${key === value}">${esc(text)}</button>`).join("")}</div>`;

/** The muscle groups as tiles with their drawing, "Tout" first. */
export const groupTiles = (groups: readonly string[], value: string | null, attr = "data-filter") =>
  `<div class="tiles" role="group" aria-label="${tr("Groupe musculaire")}"><button type="button" class="tile all" ${attr}="" aria-pressed="${!value}">${tr("Tout")}</button>${groups.map(name =>
    `<button type="button" class="tile" style="--accent:${accentOf(name)}" ${attr}="${esc(name)}" aria-pressed="${value === name}">${drawing(name)}<span>${esc(tr(name))}</span></button>`).join("")}</div>`;

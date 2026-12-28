// Dialogs of ExerciseDialogs.kt and GoalDialogs.kt (add or edit an exercise, a set, a goal), on native <dialog>.
import type { Exercise, Goal, WorkoutRecord } from "../domain/model.ts";
import { CATEGORIES, EXERCISE_CATALOG, categoryOf, catalogMatchRanges, catalogSearchKey, filterExerciseCatalog, type CatalogExercise } from "../domain/catalog.ts";
import { dataSummary, summaryLabel, type DataSummary } from "../domain/copies.ts";
import { deletionLoss, isTypedName, needsNameToDelete } from "../domain/deletion.ts";
import { dayKey } from "../domain/history.ts";
import { effortLabel, parseSetEffort, formatRpe, type EffortScale } from "../domain/effort.ts";
import { MAX_REPS, MAX_WEIGHT_KG, calculatePerformance, parseBodyweightLoad, parseWeight } from "../domain/workout.ts";
import * as store from "../store.ts";
import * as cloud from "../cloud/session.ts";
import { pref, setPref } from "../storage.ts";
import { $, clockTime, esc, errorText, icon, inputNum, num, onSubmit, toast } from "./dom.ts";
import { art, setLabel } from "./parts.ts";
import { liftShareDialog } from "./share.ts";
import { LOCALE, plural, tr } from "../i18n.ts";

/** Opens a modal dialog; it is removed from the page once closed. */
export function openDialog(html: string, setup: (dialog: HTMLDialogElement, close: () => void) => void = () => {}) {
  const dialog = document.createElement("dialog");
  dialog.innerHTML = html;
  document.body.append(dialog);
  const close = () => dialog.close();
  dialog.addEventListener("close", () => dialog.remove());
  dialog.addEventListener("click", event => {
    if (event.target === dialog || (event.target as Element).closest("[data-close]")) close();
  });
  setup(dialog, close);
  dialog.showModal();
  return dialog;
}

/** Top of a form: a drawing or an icon, what it does, on what, and the way out. With `focus`, the title takes the focus
 * instead of a field (whose keyboard would open). */
export const sheetHead = (picture: string, title: string, sub = "", focus = false) => `<div class="sheet-head">${picture}
  <div><h3${focus ? ' tabindex="-1" autofocus' : ""}>${esc(title)}</h3>${sub ? `<p>${esc(sub)}</p>` : ""}</div>
  <button type="button" class="icon-btn" data-close aria-label="${tr("Fermer")}">${icon("close")}</button></div>`;

export function confirmDialog(title: string, text: string, action = tr("Supprimer")): Promise<boolean> {
  return new Promise(resolve => {
    let answer = false;
    const dialog = openDialog(`<h3>${esc(title)}</h3><p class="muted">${esc(text)}</p>
      <div class="actions"><button class="btn" data-close>${tr("Annuler")}</button><button class="btn primary${action === tr("Supprimer") ? " danger" : ""}" data-ok>${esc(action)}</button></div>`,
    (d, close) => $("[data-ok]", d).addEventListener("click", () => { answer = true; close(); }));
    dialog.addEventListener("close", () => resolve(answer));
  });
}

/** Before deleting an exercise: what is lost and, for a long history, its name to type. */
export function deleteExerciseDialog(exercise: Exercise): Promise<boolean> {
  const sets = store.data().records.filter(r => r.exerciseId === exercise.id).length;
  const loss = deletionLoss(exercise.name, sets);
  if (!needsNameToDelete(sets)) return confirmDialog(tr("Supprimer l'exercice ?"), loss);
  return new Promise(resolve => {
    let answer = false;
    const dialog = openDialog(`<h3>${tr("Supprimer l'exercice ?")}</h3><p class="muted">${esc(loss)}</p>
      <form method="dialog">
        <label class="field"><span>${tr("Pour confirmer, tape le nom de l’exercice")}</span><input type="text" name="confirm-name" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
        <div class="actions"><button type="button" class="btn" data-close>${tr("Annuler")}</button><button class="btn primary danger" data-ok disabled>${tr("Supprimer")}</button></div>
      </form>`, (d, close) => {
      const input = $<HTMLInputElement>("input", d), ok = $<HTMLButtonElement>("[data-ok]", d);
      input.addEventListener("input", () => { ok.disabled = !isTypedName(input.value, exercise.name); });
      onSubmit($<HTMLFormElement>("form", d), () => { if (isTypedName(input.value, exercise.name)) { answer = true; close(); } });
    });
    dialog.addEventListener("close", () => resolve(answer));
  });
}

export function infoDialog(title: string, paragraphs: string[]) {
  openDialog(`<h3>${esc(title)}</h3>${paragraphs.map(p => `<p class="muted">${esc(p)}</p>`).join("")}
    <div class="actions"><button class="btn primary" data-close>${tr("Compris")}</button></div>`);
}

const lastSetDate = new Intl.DateTimeFormat(LOCALE, { dateStyle: "long" });

/**
 * This browser and the cloud differ and cannot be merged (SyncChoiceUi.kt): both versions are compared, the user picks
 * the one to keep, then confirms. One tap never replaces anything, and the replaced version is kept as a copy.
 */
export function showSyncConflict() {
  const engine = cloud.sync();
  const conflict = engine?.conflict;
  if (!engine || !conflict) return;
  const open = document.querySelector<HTMLDialogElement>("dialog[data-conflict]");
  if (open?.dataset.conflict === conflict.revision) return;
  // The cloud changed while the choice was open: compare again with what it contains now.
  open?.close();
  open?.remove();

  const version = (title: string, s: DataSummary, action: string) => `<section class="version">
      <h4>${title}</h4><b>${esc(summaryLabel(s))}</b>
      ${s.lastRecordAt == null ? "" : `<small>${tr("Dernière série : {0}", esc(lastSetDate.format(s.lastRecordAt)))}</small>`}
      <button class="btn" ${action}>${tr("Garder celle-ci")}</button></section>`;
  let stop = () => {};
  const dialog = openDialog("", (d, close) => {
    const compare = () => {
      d.innerHTML = `<h3>${tr("Quelle version garder ?")}</h3><p class="muted">${esc(conflict.message)}</p>
        ${version(tr("CE NAVIGATEUR"), dataSummary(store.data()), "data-keep-local")}
        ${version("CLOUD", conflict.cloud, "data-keep-cloud")}
        <div class="actions"><button class="btn" data-close>${tr("Plus tard")}</button></div>`;
      $("[data-keep-local]", d).addEventListener("click", () => confirm(true));
      $("[data-keep-cloud]", d).addEventListener("click", () => confirm(false));
    };
    const confirm = (keepLocal: boolean) => {
      const here = summaryLabel(dataSummary(store.data())), there = summaryLabel(conflict.cloud);
      const [title, text, copy, action] = keepLocal
        ? [tr("Remplacer le cloud ?"), tr("Contenu actuel du cloud : {0}. Il sera remplacé par celui de ce navigateur : {1}.", there, here),
          tr("Tes autres appareils recevront aussi cette version. Une copie du cloud actuel sera gardée dans ce navigateur : tu pourras la récupérer dans les paramètres."), tr("Remplacer le cloud")]
        : [tr("Remplacer les données de ce navigateur ?"), tr("Contenu actuel de ce navigateur : {0}. Il sera remplacé par celui du cloud : {1}.", here, there),
          tr("Une copie des données actuelles sera gardée dans ce navigateur : tu pourras la récupérer dans les paramètres."), tr("Remplacer ce navigateur")];
      d.innerHTML = `<h3>${title}</h3><p class="muted">${esc(text)}</p><p class="muted">${copy}</p>
        <div class="actions"><button class="btn" data-back>${tr("Annuler")}</button><button class="btn primary orange" data-confirm>${action}</button></div>`;
      $("[data-back]", d).addEventListener("click", compare);
      $("[data-confirm]", d).addEventListener("click", () => {
        close();
        if (keepLocal) void engine.keepLocal(conflict.revision);
        else { engine.dismissConflict(); void engine.restoreFromCloud(); }
      });
      // The keyboard starts on the button that replaces nothing.
      $("[data-back]", d).focus();
    };
    compare();
    d.addEventListener("close", () => stop());
  });
  dialog.dataset.conflict = conflict.revision;
  // Settled meanwhile (another tab, another device): there is nothing left to choose.
  stop = cloud.onChange(() => { if (cloud.sync()?.conflict?.revision !== conflict.revision) dialog.close(); });
}

// ---------- exercise ----------

/** New exercise: pick one from the catalogue or type a name (AddExerciseDialog), or edit an existing one. */
export function exerciseDialog(existing?: Exercise, onCreated?: (e: Exercise) => void) {
  if (!existing) return addExerciseDialog(onCreated);
  openDialog(`
    ${sheetHead(art(existing.category), tr("Modifier l’exercice"), existing.name, true)}
    <form method="dialog" class="log-form">
      <label class="field outlined"><span>${tr("Nom")}</span><input type="text" name="name" maxlength="200" autocomplete="off" required value="${esc(existing.name)}"></label>
      <span class="field-title">${tr("Catégorie")}</span>
      <div class="cat-grid">${categoryGrid(existing.category)}</div>
      <div class="pro-row"><span>${tr("Poids de corps")}</span><label class="toggle"><input type="checkbox" role="switch" name="bw" aria-label="${tr("Poids de corps")}"${existing.isBodyweight ? " checked" : ""}><i></i></label></div>
      <p class="hint">${tr("Au poids du corps, la charge d’une série est ton poids + le lest.")}</p>
      <p class="error" hidden></p>
      <button class="btn primary big">${tr("Valider")}</button>
    </form>`, (d, close) => {
    const form = $<HTMLFormElement>("form", d);
    const name = form.elements.namedItem("name") as HTMLInputElement;
    const bw = form.elements.namedItem("bw") as HTMLInputElement;
    let category = existing.category;
    bindCategoryGrid(d, value => { category = value; });
    onSubmit(form, async () => {
      const error = $(".error", d);
      if (!name.value.trim()) { error.hidden = false; error.textContent = tr("Donne un nom à l’exercice."); return; }
      try { await store.editExercise(existing.id, name.value, category, bw.checked); close(); }
      catch (e) { error.hidden = false; error.textContent = errorText(e); }
    });
  });
}

/** Muscle groups as a 3-column grid of tiles (custom entry of PremiumAddExerciseDialog). */
const categoryGrid = (selected: string) => CATEGORIES.map(c =>
  `<button type="button" class="cat-tile${c.name === selected ? " on" : ""}" data-cat="${esc(c.name)}" aria-pressed="${c.name === selected}" style="--cat:${c.color}"><img src="img/${c.image}.webp" alt="">${esc(tr(c.name))}</button>`).join("");

function bindCategoryGrid(root: HTMLElement, onPick: (category: string) => void) {
  root.querySelectorAll<HTMLElement>("[data-cat]").forEach(tile => tile.addEventListener("click", () => {
    root.querySelectorAll<HTMLElement>("[data-cat]").forEach(t => { t.classList.toggle("on", t === tile); t.setAttribute("aria-pressed", String(t === tile)); });
    onPick(tile.dataset.cat!);
  }));
}

/** Name with the matched letters highlighted (highlightCatalogMatch). */
function highlighted(label: string, query: string) {
  let html = "", at = 0;
  for (const [from, to] of catalogMatchRanges(label, query)) {
    html += esc(label.slice(at, from)) + `<mark>${esc(label.slice(from, to))}</mark>`;
    at = to;
  }
  return html + esc(label.slice(at));
}

/**
 * New exercise (PremiumAddExerciseDialog): from the catalogue, browsed by muscle or searched, or typed
 * freely. An exercise already in the list cannot be picked again from the catalogue.
 */
function addExerciseDialog(onCreated?: (e: Exercise) => void) {
  const existingKeys = new Set(store.data().exercises.map(e => catalogSearchKey(e.name)));
  const alreadyAdded = (entry: CatalogExercise) => existingKeys.has(catalogSearchKey(entry.name)) || existingKeys.has(catalogSearchKey(entry.french));
  let mode: "catalog" | "custom" = "catalog";
  let query = "";
  let expanded: string | null = null;
  let selected: CatalogExercise | null = null;
  let category = CATEGORIES[0].name;
  let saving = false;
  openDialog(`
    ${sheetHead(`<span class="art">${icon("dumbbell")}</span>`, tr("Nouvel exercice"), "", true)}
    <div class="segmented" role="group" aria-label="${tr("Mode de création")}">
      <button type="button" data-mode="catalog">${tr("Catalogue")}</button><button type="button" data-mode="custom">${tr("Saisie libre")}</button>
    </div>
    <form method="dialog" class="log-form">
      <div data-pane="catalog">
        <label class="search-input">${icon("search")}<input type="search" name="q" autocomplete="off" aria-label="${tr("Rechercher un exercice")}" placeholder="${tr("Rechercher un exercice")}"></label>
        <p class="hint list-hint"></p>
        <div class="muscles" role="list"></div>
      </div>
      <div data-pane="custom" hidden>
        <label class="field outlined"><span>${tr("Nom")}</span><input type="text" name="name" maxlength="200" autocomplete="off"></label>
        <span class="field-title">${tr("Catégorie")}</span>
        <div class="cat-grid">${categoryGrid(category)}</div>
        <div class="pro-row"><span>${tr("Poids de corps")}</span><label class="toggle"><input type="checkbox" role="switch" name="bw" aria-label="${tr("Poids de corps")}"><i></i></label></div>
        <p class="hint bw-hint" hidden>${tr("Le poids du corps se définit dans le profil.")}</p>
      </div>
      <p class="error" hidden></p>
      <button class="btn primary big" data-create>${tr("Créer")}</button>
    </form>`, (d, close) => {
    const form = $<HTMLFormElement>("form", d);
    const search = form.elements.namedItem("q") as HTMLInputElement;
    const name = form.elements.namedItem("name") as HTMLInputElement;
    const bw = form.elements.namedItem("bw") as HTMLInputElement;
    const muscles = $(".muscles", d);
    const create = $<HTMLButtonElement>("[data-create]", d);
    const canCreate = () => !saving && (mode === "catalog" ? selected != null : name.value.trim() !== "");
    const drawButton = () => { create.disabled = !canCreate(); create.textContent = saving ? tr("Enregistrement…") : tr("Créer"); };
    const drawMode = () => {
      d.querySelectorAll<HTMLElement>("[data-mode]").forEach(b => { b.classList.toggle("on", b.dataset.mode === mode); b.setAttribute("aria-pressed", String(b.dataset.mode === mode)); });
      d.querySelectorAll<HTMLElement>("[data-pane]").forEach(p => { p.hidden = p.dataset.pane !== mode; });
      drawButton();
    };
    const drawCatalog = () => {
      const results = filterExerciseCatalog(query, null);
      const searching = query.trim() !== "";
      // Only a visible entry not yet added can be created: a search that hides it cancels the choice.
      if (selected && (!results.includes(selected) || alreadyAdded(selected) || (!searching && expanded !== selected.category))) selected = null;
      $(".list-hint", d).textContent = searching ? tr("Résultats par muscle") : tr("Choisis un muscle");
      if (!results.length) {
        muscles.innerHTML = `<div class="empty-small"><p class="muted">${tr("Aucun exercice trouvé.")}</p><button type="button" class="link-btn" data-custom>${tr("Créer un exercice personnalisé")}</button></div>`;
        drawButton();
        return;
      }
      muscles.innerHTML = CATEGORIES.map(cat => {
        const entries = results.filter(e => e.category === cat.name);
        if (!entries.length) return "";
        const open = searching || expanded === cat.name;
        const hasSelection = selected?.category === cat.name;
        return `<div class="muscle${open ? " open" : ""}${hasSelection ? " picked" : ""}" style="--cat:${cat.color}" role="listitem">
          <button type="button" class="muscle-head" data-muscle="${esc(cat.name)}" aria-expanded="${open}"${searching ? " disabled" : ""}>
            <span class="muscle-icon"><img src="img/${cat.image}.webp" alt=""></span>
            <span class="muscle-text"><b>${esc(tr(cat.name))}</b><small>${plural(entries.length, "{0} exercice", "{0} exercices")}</small></span>
            <svg class="i expand" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          ${open ? `<div class="entries">${entries.map(e => {
            const added = alreadyAdded(e);
            const on = e === selected;
            const details = [e.isBodyweight ? tr("Poids de corps") : "", added ? tr("Déjà ajouté") : ""].filter(Boolean).join(" · ");
            return `<button type="button" class="entry${on ? " on" : ""}" data-entry="${esc(e.name)}" aria-pressed="${on}"${added ? " disabled" : ""}>
              <span><span class="entry-name">${highlighted(e.name, query)}</span>${details ? `<small>${details}</small>` : ""}</span>${on ? icon("check") : ""}</button>`;
          }).join("")}</div>` : ""}
        </div>`;
      }).join("");
      drawButton();
    };
    d.querySelectorAll<HTMLElement>("[data-mode]").forEach(b => b.addEventListener("click", () => { mode = b.dataset.mode as typeof mode; drawMode(); }));
    search.addEventListener("input", () => { query = search.value; drawCatalog(); });
    muscles.addEventListener("click", event => {
      const target = event.target as Element;
      if (target.closest("[data-custom]")) { name.value = query.trim(); mode = "custom"; drawMode(); name.focus(); return; }
      const head = target.closest<HTMLElement>("[data-muscle]");
      if (head) {
        expanded = expanded === head.dataset.muscle ? null : head.dataset.muscle!;
        drawCatalog();
        // The opened muscle moves to the top of the list so its exercises are visible.
        muscles.querySelector<HTMLElement>(`[data-muscle="${CSS.escape(expanded ?? "")}"]`)?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        return;
      }
      const entry = target.closest<HTMLElement>("[data-entry]");
      if (entry) {
        const pick = EXERCISE_CATALOG.find(e => e.name === entry.dataset.entry)!;
        selected = selected === pick ? null : pick;
        drawCatalog();
      }
    });
    name.addEventListener("input", drawButton);
    bw.addEventListener("change", () => { $(".bw-hint", d).hidden = !bw.checked; });
    bindCategoryGrid(d, value => { category = value; });
    drawMode();
    drawCatalog();
    onSubmit(form, async () => {
      if (!canCreate()) return;
      const error = $(".error", d);
      const values = mode === "catalog" ? { name: selected!.name, category: selected!.category, bw: selected!.isBodyweight } : { name: name.value, category, bw: bw.checked };
      saving = true; drawButton();
      try {
        const created = await store.addExercise(values.name, values.category, values.bw);
        if (created) onCreated?.(created);
        close();
      } catch (e) { error.hidden = false; error.textContent = errorText(e); }
      finally { saving = false; if (d.open) drawButton(); }
    });
  });
}

// ---------- set ----------

const localInputValue = (millis: number) => {
  const d = new Date(millis);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

const fullDate = new Intl.DateTimeFormat(LOCALE, { day: "2-digit", month: "long", year: "numeric" });

export interface RecordActions {
  label: string;
  personalRecord: boolean;
  onEdit: () => void;
  onDelete: () => void;
  /** Personal record sheet (PersonalRecordSheet): exercise name, category and performance on top. */
  title?: string;
  category?: string;
  performance?: string;
  onOpenExercise?: () => void;
}

/** Actions on one set (RecordActionDialog): favourite, edit, delete, share as an image (LiftShareDialog). Media stay on the phone. */
export function recordActionDialog(exercise: Exercise, record: WorkoutRecord, actions: RecordActions) {
  const effort = effortLabel(record);
  const favorite = () => (store.data().favoriteRecordIds ?? []).includes(record.id);
  openDialog(`<div class="record-actions">
      ${actions.title ? `<p class="record-kicker">${tr("RECORD PERSONNEL")}</p><p class="record-exercise">${esc(actions.title)}</p>
        <p class="muted">${esc(tr(actions.category ?? ""))}</p>` : ""}
      <p class="record-title">${esc(actions.label)}</p>
      ${actions.performance ? `<p class="record-perf">${tr("Performance :")} <b>${esc(actions.performance)}</b></p>` : ""}
      ${effort ? `<p class="record-effort">${esc(effort)}</p>` : ""}
      <p class="muted">${esc(fullDate.format(record.date))}</p>
      ${record.note?.trim() ? `<p class="record-note">${esc(record.note)}</p>` : ""}
      <button class="btn wide fav" data-fav></button>
      <button class="btn wide" data-edit-set>${icon("edit")} ${tr("Modifier")}</button>
      <button class="btn wide danger-soft" data-delete-set>${icon("trash")} ${tr("Supprimer")}</button>
      <button class="btn wide" data-share>${icon("share")} ${tr("Partager")}</button>
      ${actions.onOpenExercise ? `<button class="btn wide" data-open-exercise>${icon("chevron")} ${tr("Voir l’exercice")}</button>` : ""}
      <button class="btn text" data-close>${tr("Fermer")}</button>
    </div>`, (d, close) => {
    const drawFavorite = () => {
      const on = favorite(), button = $("[data-fav]", d);
      button.classList.toggle("on", on);
      button.setAttribute("aria-pressed", String(on));
      button.innerHTML = `${icon(on ? "heartOn" : "heart")} ${on ? tr("Retirer des Favoris") : tr("Ajouter aux Favoris")}`;
    };
    drawFavorite();
    $("[data-fav]", d).addEventListener("click", async () => { await store.toggleFavorite(record.id); drawFavorite(); });
    $("[data-edit-set]", d).addEventListener("click", () => { close(); actions.onEdit(); });
    $("[data-delete-set]", d).addEventListener("click", () => { close(); actions.onDelete(); });
    d.querySelector("[data-open-exercise]")?.addEventListener("click", () => { close(); actions.onOpenExercise?.(); });
    $("[data-share]", d).addEventListener("click", () => { close(); liftShareDialog(exercise, record, actions.personalRecord); });
  });
}

const TODAY = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", year: "numeric" });
/** "Aujourd’hui, 15:00", "Hier, 18:30", "12 déc. 2026, 18:30". */
const whenLabel = (millis: number) => {
  const day = dayKey(millis), yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return `${day === dayKey(Date.now()) ? tr("Aujourd’hui") : day === dayKey(yesterday.getTime()) ? tr("Hier") : TODAY.format(millis)}, ${clockTime(millis)}`;
};

/** Reserve or effort in one tap; the field beside them takes any other value of the scale. */
const QUICK: Record<EffortScale, string[]> = { RIR: ["0", "1", "2", "3", "4", "5"], RPE: [7, 8, 8.5, 9, 9.5, 10].map(formatRpe) };

/**
 * Add or edit a set (AddRecordDialog): the load typed, the reps typed or stepped, then what is optional: bodyweight of a
 * bodyweight exercise, reserve or effort (pro mode), date, note. A line tells what the set is worth as it is typed.
 */
export function recordDialog(exercise: Exercise, existing?: WorkoutRecord) {
  const s = store.data();
  const others = s.records.filter(r => r.exerciseId === exercise.id && r.id !== existing?.id).sort((a, b) => a.date - b.date || a.id - b.id);
  const defaultBodyweight = existing && existing.bodyweightKg > 0 ? existing.bodyweightKg
    : (s.currentBodyweightKg ?? 0) > 0 ? s.currentBodyweightKg! : exercise.bodyweightKg > 0 ? exercise.bodyweightKg : null;
  // The load of the last set prefills a new one, for 8 reps.
  const last = existing ?? others.at(-1);
  const highest = Math.max(0, ...others.map(r => calculatePerformance(exercise, r)));
  const today = existing ? [] : others.filter(r => dayKey(r.date) === dayKey(Date.now()));
  let proMode = existing ? existing.rir != null || existing.rpe != null || pref("proMode", false) : pref("proMode", false);
  let scale: EffortScale = existing?.rpe != null ? "RPE" : existing?.rir != null ? "RIR" : pref<EffortScale>("effortScale", "RIR");
  const effortValue = existing?.rir != null ? String(existing.rir) : existing?.rpe != null ? formatRpe(existing.rpe) : "";
  // A set that already has a RIR / RPE opens on its own scale; changing them then does
  // not touch the device preferences (as on Android).
  const savedEffort = existing != null && (existing.rir != null || existing.rpe != null);
  // With a mouse the load is ready to be typed over. On a touch screen the keyboard would hide half of the form: it opens
  // by itself only when there is no load to start from.
  const typeNow = !last || matchMedia("(pointer: fine)").matches;
  openDialog(`
    ${sheetHead(art(exercise.category), existing ? tr("Modifier la série") : tr("Nouvelle série"), exercise.name, !typeNow)}
    <form method="dialog" class="log-form set-form">
      ${today.length ? `<ul class="today" aria-label="${tr("Séries d’aujourd’hui")}">${today.map(r => `<li${calculatePerformance(exercise, r) === highest ? ' class="record"' : ""}>${esc(setLabel(exercise, r))}</li>`).join("")}</ul>` : ""}
      <label class="load"><span>${exercise.isBodyweight ? tr("Lest") : tr("Poids")}</span>
        <span><input type="text" inputmode="decimal" name="weight" autocomplete="off" value="${last ? inputNum(last.weight) : ""}" placeholder="0"${typeNow ? " autofocus" : ""}><em>kg</em></span></label>
      <div class="reps"><button type="button" data-step="-1" aria-label="${tr("Une répétition de moins")}">${icon("minus")}</button>
        <label><span>${tr("Répétitions")}</span><input type="text" inputmode="numeric" name="reps" autocomplete="off" value="${existing ? existing.reps : 8}"></label>
        <button type="button" class="more" data-step="1" aria-label="${tr("Une répétition de plus")}">${icon("plus")}</button></div>
      ${exercise.isBodyweight ? `<label class="inline-field"><span>${tr("Ton poids du corps")}</span><span><input type="text" inputmode="decimal" name="bodyweight" autocomplete="off" value="${defaultBodyweight ? inputNum(defaultBodyweight) : ""}"><em>kg</em></span></label>` : ""}
      <div class="effort-row"><b>${tr("Effort")}</b>
        <button type="button" class="icon-btn" data-info aria-label="${tr("À propos du RIR et du RPE")}">${icon("info")}</button>
        <div class="seg small" role="group" aria-label="${tr("Échelle d’effort")}"><button type="button" data-scale="">${tr("Aucun")}</button><button type="button" data-scale="RIR">RIR</button><button type="button" data-scale="RPE">RPE</button></div>
      </div>
      <div class="pro"${proMode ? "" : " hidden"}>
        <span class="effort-label"></span>
        <div class="effort-picks"><span class="picks"></span><input type="text" inputmode="decimal" name="effort" autocomplete="off" placeholder="${tr("Autre")}" value="${esc(effortValue)}"></div>
        <p class="hint effort-hint"></p>
      </div>
      <div class="set-extra">
        <label class="extra-btn when">${icon("calendar")}<span class="when-text"></span><input type="datetime-local" name="date" required aria-label="${tr("Date de la série")}" value="${localInputValue(existing?.date ?? Date.now())}"></label>
        <button type="button" class="extra-btn" data-note aria-expanded="${!!existing?.note}">${icon("lines")}<span>${existing?.note ? tr("Note") : tr("Ajouter une note")}</span></button>
      </div>
      <textarea name="note" maxlength="5000" rows="2" aria-label="${tr("Note")}" placeholder="${tr("Ta note sur cette série")}"${existing?.note ? "" : " hidden"}>${esc(existing?.note ?? "")}</textarea>
      <div class="set-end"><p class="error" hidden></p><p class="worth" role="status"></p>
        <button class="btn primary big">${existing ? tr("Valider") : tr("Enregistrer")}</button></div>
    </form>`, (d, close) => {
    const form = $<HTMLFormElement>("form", d);
    const field = (n: string) => form.elements.namedItem(n) as HTMLInputElement | null;
    const error = $(".error", d), worth = $(".worth", d);
    let effortError = false;

    /** What is typed, or null while it is not a set. At bodyweight the load can be negative (assistance): otherwise an
     * assisted set made on another device could not be edited here. */
    const typed = () => {
      const weightText = field("weight")!.value;
      const weight = exercise.isBodyweight ? (weightText.trim() ? parseBodyweightLoad(weightText) : 0) : parseWeight(weightText);
      const reps = /^\s*\d+\s*$/.test(field("reps")!.value) ? Number(field("reps")!.value) : null;
      const bodyweightKg = exercise.isBodyweight ? parseWeight(field("bodyweight")!.value) : 0;
      const date = new Date(field("date")!.value).getTime();
      if (weight == null || reps == null || reps < 1 || reps > MAX_REPS || bodyweightKg == null || !Number.isFinite(date)
        || (exercise.isBodyweight && (bodyweightKg <= 0 || bodyweightKg + weight < 0))) return null;
      return { weight, reps, bodyweightKg, date };
    };
    const effortTyped = () => proMode ? parseSetEffort(scale, field("effort")!.value) : { rir: null, rpe: null };

    const drawWorth = () => {
      const set = typed(), effort = effortTyped() ?? { rir: null, rpe: null };
      const value = set ? calculatePerformance(exercise, { id: 0, exerciseId: exercise.id, note: null, ...set, ...effort }) : 0;
      const kg = (n: number) => `${num(n, 1)} kg`, same = Math.abs(value - highest) < 0.05;
      worth.classList.toggle("record", value > 0 && highest > 0 && value > highest && !same);
      worth.textContent = !set || !(value > 0) ? exercise.isBodyweight ? tr("Entre ton poids et tes répétitions") : tr("Entre un poids et des répétitions")
        : !highest ? tr("Performance {0}", kg(value))
        : same ? tr("Record égalé, {0} de performance", kg(value))
        : value > highest ? tr("Nouveau record, +{0} de performance", kg(value - highest))
        : tr("Performance {0}, ton record est à {1}", kg(value), kg(highest));
    };
    const drawScale = () => {
      d.querySelectorAll<HTMLElement>("[data-scale]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.scale === (proMode ? scale : ""))));
      $<HTMLElement>(".pro", d).hidden = !proMode;
      const value = field("effort")!.value.trim();
      $(".picks", d).innerHTML = QUICK[scale].map(v => `<button type="button" data-effort="${v}" aria-pressed="${v === value}" aria-label="${scale === "RIR" ? tr("{0} en réserve", v) : tr("Effort {0} sur 10", v)}">${v}</button>`).join("");
      field("effort")!.setAttribute("aria-label", scale === "RIR" ? tr("RIR, autre valeur") : tr("RPE, autre valeur"));
      field("effort")!.classList.toggle("on", !!value && !QUICK[scale].includes(value));
      $(".effort-label", d).textContent = scale === "RIR" ? tr("Reps en réserve (RIR)") : tr("Effort ressenti (RPE)");
      const hint = $(".effort-hint", d);
      hint.classList.toggle("bad", effortError);
      hint.textContent = effortError
        ? (scale === "RIR" ? tr("Le RIR doit être un nombre entier entre 0 et 10.") : tr("Le RPE doit être entre 1 et 10, par pas de 0,5."))
        : scale === "RIR" ? tr("Facultatif : les répétitions qu’il te restait avant l’échec.") : tr("Facultatif : ton effort sur 10, demi-points acceptés. 10 = échec.");
    };
    const drawWhen = () => {
      const date = new Date(field("date")!.value).getTime();
      $(".when-text", d).textContent = Number.isFinite(date) ? whenLabel(date) : tr("Choisir la date");
    };
    drawScale(); drawWhen(); drawWorth();

    for (const name of ["weight", "reps", "bodyweight", "effort"]) field(name)?.addEventListener("focus", event => (event.target as HTMLInputElement).select());
    form.addEventListener("input", event => {
      const input = event.target as HTMLInputElement;
      if (input.name === "reps") input.value = input.value.replace(/\D/g, "").slice(0, 4);
      // Same filtering as the Android field: digits only for a RIR, a decimal separator for a RPE.
      if (input.name === "effort") {
        input.value = scale === "RIR" ? input.value.replace(/\D/g, "").slice(0, 2) : input.value.replace(/[^\d.,]/g, "").slice(0, 4);
        effortError = false;
        drawScale();
      }
      if (input.name === "date") drawWhen();
      error.hidden = true;
      drawWorth();
    });
    // The date is a button over the browser's own field: a tap anywhere on it opens the calendar.
    field("date")!.addEventListener("click", () => { try { field("date")!.showPicker(); } catch { /* the field itself stays usable */ } });
    form.addEventListener("click", event => {
      const button = (event.target as Element).closest<HTMLElement>("button");
      if (!button) return;
      if (button.dataset.step) {
        const reps = field("reps")!;
        reps.value = String(Math.min(MAX_REPS, Math.max(1, (Number(reps.value) || 0) + Number(button.dataset.step))));
        error.hidden = true;
        drawWorth();
      } else if (button.dataset.scale != null) {
        // One scale at a time: a RIR never goes with a RPE, and changing scale starts from an empty value.
        const next = button.dataset.scale as EffortScale | "";
        if (next === (proMode ? scale : "")) return;
        proMode = next !== "";
        if (next && next !== scale) { scale = next; field("effort")!.value = ""; }
        effortError = false;
        if (!savedEffort) { setPref("proMode", proMode); setPref("effortScale", scale); }
        drawScale(); drawWorth();
        // On a small screen, the values open under the bar with the save button.
        if (proMode) $(".pro", d).scrollIntoView({ block: "center" });
      } else if (button.dataset.effort) {
        const value = button.dataset.effort, input = field("effort")!;
        input.value = input.value.trim() === value ? "" : value;
        effortError = false;
        drawScale(); drawWorth();
        $(`[data-effort="${value}"]`, d).focus();
      } else if (button.hasAttribute("data-note")) {
        const note = $("textarea", d);
        note.hidden = !note.hidden;
        button.setAttribute("aria-expanded", String(!note.hidden));
        if (!note.hidden) note.focus();
      } else if (button.hasAttribute("data-info")) infoDialog(tr("RIR et RPE"), [
        tr("Note l'effort de ta série avec l'une des deux échelles : RIR = répétitions que tu aurais encore pu faire (RIR 2 = il en restait 2) ; RPE = effort ressenti sur 10 (RPE 10 = plus aucune répétition possible, RPE 8 = il en restait 2)."),
        tr("Ta marge est ajoutée aux répétitions faites pour la performance et le 1RM estimé : 100 kg × 5 à RIR 2 compte comme 100 kg × 7. Au-delà de 4 répétitions en réserve (RPE inférieur à 6), seules 4 sont comptées."),
        tr("⚠️ Évaluer sa marge est difficile : une mauvaise estimation fausse tes records et ton 1RM estimé. À réserver aux pratiquants expérimentés."),
      ]);
    });
    onSubmit(form, async () => {
      const show = (text: string) => { error.hidden = false; error.textContent = text; };
      const set = typed(), effort = effortTyped();
      if (!set) return show(tr("Saisis un poids valide ({0} kg au plus) et de 1 à {1} répétitions.{2}", num(MAX_WEIGHT_KG), num(MAX_REPS), exercise.isBodyweight ? tr(" Renseigne aussi ton poids du corps (supérieur à 0).") : ""));
      if (!effort) { effortError = true; drawScale(); return field("effort")!.focus(); }
      const note = (form.elements.namedItem("note") as unknown as HTMLTextAreaElement).value.trim() || null;
      const values = { exerciseId: exercise.id, ...set, note, ...effort };
      try {
        const before = store.data().goals.filter(g => g.isCompleted).length;
        const saved = existing ? await store.updateRecord({ ...existing, ...values }) : await store.addRecord(values);
        if (!saved) return show(tr("Série refusée : vérifie les valeurs."));
        close();
        if (store.data().goals.filter(g => g.isCompleted).length > before) toast(tr("🎯 Objectif atteint !"));
      } catch (e) { show(errorText(e)); }
    });
  });
}

// ---------- goal ----------

/** Add or edit a goal (GoalDialogs.kt): target weight × reps, linked exercise, automatic or manual, exact or equivalent. */
/** Picks the exercise linked to a goal (ExerciseSearchDialog): searched by name, accents ignored. */
function exerciseSearchDialog(selectedId: number | null, onPick: (exercise: Exercise | null) => void) {
  const exercises = store.data().exercises.toSorted((a, b) => a.name.localeCompare(b.name, LOCALE));
  openDialog(`
    <h3>${tr("Rechercher un exo")}</h3>
    <label class="search-input">${icon("search")}<input type="search" name="q" autocomplete="off" aria-label="${tr("Nom de l'exercice")}" placeholder="${tr("Nom de l'exercice")}"></label>
    <div class="pick-list" role="list"></div>
    <div class="actions"><button type="button" class="btn" data-none>${tr("Aucun")}</button><button type="button" class="btn" data-close>${tr("Fermer")}</button></div>`, (d, close) => {
    const search = $<HTMLInputElement>("input", d);
    const list = $(".pick-list", d);
    const draw = () => {
      const q = catalogSearchKey(search.value);
      const shown = exercises.filter(e => !q || catalogSearchKey(e.name).includes(q));
      // Each entry stays a button inside its list item: a button given the role of a list item is no longer announced as
      // something to press.
      list.innerHTML = shown.length ? shown.map(e => `<div role="listitem" class="pick-item"><button type="button" class="entry${e.id === selectedId ? " on" : ""}" data-id="${e.id}" style="--cat:${categoryOf(e.category)?.color ?? "var(--blue)"}">
          <span><span class="entry-name">${highlighted(e.name, search.value)}</span><small>${esc(tr(e.category))}${e.id === selectedId ? tr(" · Sélection actuelle") : ""}</small></span>${e.id === selectedId ? icon("check") : ""}</button></div>`).join("")
        : `<p class="muted empty-small">${tr("Aucun exercice trouvé.")}</p>`;
    };
    search.addEventListener("input", draw);
    list.addEventListener("click", event => {
      const id = (event.target as Element).closest<HTMLElement>("[data-id]")?.dataset.id;
      if (id) { onPick(exercises.find(e => String(e.id) === id) ?? null); close(); }
    });
    $("[data-none]", d).addEventListener("click", () => { onPick(null); close(); });
    draw();
    search.focus();
  });
}

/**
 * Add or edit a goal (PremiumGoalDialog): name, target weight × reps, optional linked exercise. Linking
 * an exercise turns on automatic validation, by equivalent performance (Epley) or exact match.
 */
export function goalDialog(existing?: Goal) {
  const exercises = store.data().exercises;
  let linked = exercises.find(e => e.id === existing?.linkedExerciseId) ?? null;
  let autoValidate = existing?.autoValidate ?? false;
  let exactMatch = existing?.exactMatch ?? false;
  let warning = false;
  let attempted = false;
  openDialog(`
    ${sheetHead(`<span class="art purple">${icon("flag")}</span>`, existing ? tr("Modifier l’objectif") : tr("Nouvel objectif"))}
    <form method="dialog" class="log-form goal-form">
      <label class="field outlined"><span>${tr("Nom de l’objectif")}</span><input type="text" name="name" maxlength="200" autocomplete="off" value="${esc(existing?.name ?? "")}" autofocus></label>
      <div class="grid2">
        <label class="field outlined"><span class="weight-label"></span><span class="with-suffix"><input type="text" inputmode="decimal" name="weight" autocomplete="off" value="${existing ? inputNum(existing.targetWeight) : ""}"><em>kg</em></span></label>
        <label class="field outlined"><span>${tr("Répétitions")}</span><input type="text" inputmode="numeric" name="reps" autocomplete="off" value="${existing?.targetReps ?? ""}"></label>
      </div>
      <p class="hint bw-hint" hidden>${tr("Pour un exercice au poids du corps, ce champ représente le lest.")}</p>
      <span class="field-title small">${tr("Lier un exo (facultatif)")}</span>
      <div class="link-card">
        <button type="button" class="link-main" data-search><span class="link-name"></span><small class="link-cat"></small></button>
        <button type="button" class="icon-btn" data-search aria-label="${tr("Rechercher")}">${icon("search")}</button>
        <button type="button" class="link-btn danger" data-unlink>${tr("Retirer")}</button>
      </div>
      <div class="auto-card">
        <span><b>${tr("Validation auto")}</b><small class="auto-state"></small></span>
        <label class="toggle purple"><input type="checkbox" role="switch" name="auto" aria-label="${tr("Validation auto")}"><i></i></label>
      </div>
      <div class="chips match-chips"><button type="button" class="chip" data-exact="false">${tr("Équivalente")}</button><button type="button" class="chip" data-exact="true">${tr("Précise")}</button></div>
      <p class="goal-hint"></p>
      <p class="error" hidden></p>
      <button class="btn big goal-submit">${existing ? tr("Mettre à jour") : tr("Créer")}</button>
    </form>`, (d, close) => {
    const form = $<HTMLFormElement>("form", d);
    const get = (n: string) => form.elements.namedItem(n) as HTMLInputElement;
    const auto = get("auto");
    const complete = () => get("name").value.trim() !== "" && parseWeight(get("weight").value) != null && /^\s*\d+\s*$/.test(get("reps").value) && Number(get("reps").value) > 0;
    const draw = () => {
      const can = linked != null;
      $(".weight-label", d).textContent = linked?.isBodyweight ? tr("Lest cible") : tr("Poids cible");
      $(".bw-hint", d).hidden = !linked?.isBodyweight;
      $(".link-name", d).textContent = linked?.name ?? tr("Aucun exercice lié");
      $(".link-cat", d).textContent = linked?.category ?? "";
      $<HTMLElement>("[data-unlink]", d).hidden = !can;
      $(".link-card", d).classList.toggle("warn", warning && !can);
      auto.checked = can && autoValidate;
      $(".auto-card", d).classList.toggle("off", !can);
      $(".auto-state", d).textContent = can ? (autoValidate ? tr("Active") : tr("Désactivée")) : tr("Exercice requis");
      $<HTMLElement>(".match-chips", d).hidden = !(can && autoValidate);
      d.querySelectorAll<HTMLElement>("[data-exact]").forEach(b => {
        const on = (b.dataset.exact === "true") === exactMatch;
        b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
      });
      const hint = $(".goal-hint", d);
      hint.dataset.tone = !can ? "none" : !autoValidate ? "off" : exactMatch ? "exact" : "equivalent";
      hint.textContent = !can ? tr("Ajoute un exercice pour activer la validation auto.")
        : !autoValidate ? tr("Active la validation auto pour ne pas devoir valider toi même.")
        : exactMatch ? tr("Même charge et même nombre de répétitions.") : tr("Valide si la performance est au moins équivalente.");
      $(".goal-submit", d).classList.toggle("ready", complete());
      for (const n of ["name", "weight", "reps"]) {
        const bad = attempted && (n === "name" ? !get(n).value.trim() : n === "weight" ? parseWeight(get(n).value) == null : !(Number(get(n).value) > 0));
        get(n).closest(".field")!.classList.toggle("bad", bad);
      }
    };
    const setAuto = (on: boolean) => { if (linked) autoValidate = on; else warning = true; draw(); };
    d.querySelectorAll("[data-search]").forEach(b => b.addEventListener("click", () => exerciseSearchDialog(linked?.id ?? null, pick => {
      linked = pick; warning = false; autoValidate = pick != null; draw();
    })));
    $("[data-unlink]", d).addEventListener("click", () => { linked = null; warning = false; draw(); });
    auto.addEventListener("change", () => setAuto(auto.checked));
    const card = $(".auto-card", d);
    // The whole card is a large target for the pointer; the switch inside it is the one control for the keyboard and
    // screen readers (a focusable card around it would nest one control in another).
    card.addEventListener("click", event => { if (!(event.target as Element).closest(".toggle")) setAuto(!autoValidate); });
    d.querySelectorAll<HTMLElement>("[data-exact]").forEach(b => b.addEventListener("click", () => { exactMatch = b.dataset.exact === "true"; draw(); }));
    form.addEventListener("input", draw);
    draw();
    onSubmit(form, async () => {
      if (!complete()) { attempted = true; draw(); return; }
      const input = {
        name: get("name").value.trim(), targetWeight: parseWeight(get("weight").value)!, targetReps: Number(get("reps").value),
        linkedExerciseId: linked?.id ?? null, autoValidate: linked != null && autoValidate, exactMatch,
      };
      try {
        const goal = existing ? await store.updateGoal(existing.id, input) : await store.addGoal(input);
        close();
        if (goal?.isCompleted && !existing?.isCompleted) toast(tr("🎯 Déjà atteint avec une de tes séries !"));
      } catch (e) { const error = $(".error", d); error.hidden = false; error.textContent = errorText(e); }
    });
  });
}

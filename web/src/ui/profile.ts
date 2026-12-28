// Profile and data (ProfileDialog.kt, DataExportUi.kt): bodyweight, Google account and cloud sync, JSON export and
// import, copies kept before an import, install, erase.
import { PRIVACY_URL, TERMS_URL } from "../domain/legal.ts";
import { isEmptySnapshot, type Snapshot } from "../domain/model.ts";
import { fromExportJson, toExportJson } from "../domain/snapshot.ts";
import { parseWeight } from "../domain/workout.ts";
import * as cloud from "../cloud/session.ts";
import { isUpToDate, syncLabel } from "../cloud/sync-engine.ts";
import * as store from "../store.ts";
import { dataSummary, summaryLabel } from "../domain/copies.ts";
import { restoreCopies } from "../storage.ts";
import { confirmDialog, openDialog, showSyncConflict } from "./dialogs.ts";
import { analysisDialog } from "./analysis.ts";
import { $, errorText, esc, icon, inputNum, onSubmit, siteLinks, toast, versionLabel } from "./dom.ts";
import { LANGUAGES, LOCALE, lang, setLang, tr, type Lang, trKey } from "../i18n.ts";

const summary = (s: Snapshot) => summaryLabel(dataSummary(s));
export const fullDate = new Intl.DateTimeFormat(LOCALE, { dateStyle: "long", timeStyle: "short" });
/** The terms checkbox of the sign-in card, kept while the card is redrawn. */
let legalChecked = false;
export const legalAccepted = () => legalChecked;

/** Chrome / Android offer this event when the site can be installed. */
let installPrompt: (Event & { prompt: () => Promise<void> }) | null = null;
addEventListener("beforeinstallprompt", event => { event.preventDefault(); installPrompt = event as typeof installPrompt; });
export const installed = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

/** Français or English (beta); each name in its own language. */
export const languageChoice = () => `<div class="seg languages" role="group" aria-label="${tr("Langue de l’application")}">${LANGUAGES.map(l =>
  `<button type="button" data-lang="${l.tag}" lang="${l.tag}" aria-pressed="${l.tag === lang}">${l.name}${l.beta ? " (beta)" : ""}</button>`).join("")}</div>`;

async function replaceWith(next: Snapshot, source: string, what: string, done = tr("Données importées ✅")) {
  const current = store.data();
  const text = isEmptySnapshot(current)
    ? tr("{0} : {1}.", what, summary(next))
    : tr("{0} : {1}. Elles remplacent les données de ce navigateur ({2}). Une copie de ces dernières est gardée dans les paramètres.{3}", what, summary(next), summary(current), cloud.currentAccount() ? tr(" Le cloud et tes autres appareils suivront à la prochaine synchronisation.") : "");
  if (!await confirmDialog(tr("Remplacer les données ?"), text, tr("Remplacer"))) return;
  await store.replaceAll(next, source);
  toast(done);
}

/** Imports a Track export (the phone's JSON file), after asking: from the settings, a drop on the page or "Open with". */
export async function importFile(f: File) {
  try {
    if (f.size > 100 * 1024 * 1024) throw new Error(tr("Fichier trop volumineux (100 Mo au plus)."));
    await replaceWith(fromExportJson(await f.text()), trKey("import d’un fichier"), tr("Fichier « {0} »", f.name));
  } catch (e) { toast(errorText(e)); }
}

/** Downloads this browser's data as the phone's export file. */
export function exportData() {
  const blob = new Blob([toExportJson(store.data())], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `track-donnees-${new Date().toLocaleDateString("sv-SE")}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export const TERMS = TERMS_URL;
export const PRIVACY = PRIVACY_URL;

/** Bodyweight dialog of the profile (BodyweightDialog): empty clears it. */
function bodyweightDialog() {
  const current = store.data().currentBodyweightKg;
  openDialog(`<h3>${tr("Poids du corps")}</h3>
    <form method="dialog" class="log-form">
      <label class="field outlined"><span>${tr("Poids du corps (kg)")}</span><span class="with-suffix"><input type="text" inputmode="decimal" name="kg" autocomplete="off" autofocus value="${current ? inputNum(current) : ""}" placeholder="${tr("Ex. : 75,5")}"><em>kg</em></span></label>
      <p class="hint">${tr("Proposé dans les séries des exercices au poids du corps.")}</p>
      <p class="error" hidden></p>
      <div class="actions"><button type="button" class="btn" data-close>${tr("Annuler")}</button><button class="btn primary">${tr("Enregistrer")}</button></div>
    </form>`, (d, close) => {
    onSubmit($<HTMLFormElement>("form", d), async () => {
      const text = $<HTMLInputElement>("input", d).value;
      const kg = text.trim() ? parseWeight(text) : null;
      if (text.trim() && (kg == null || kg <= 0)) { const e = $(".error", d); e.hidden = false; e.textContent = tr("Poids invalide."); return; }
      await store.setBodyweight(kg);
      close();
      toast(tr("Poids enregistré"));
    });
  });
}

/** What the user agrees to, with the versions, for the sign-in card and guest mode (ui/terms.ts). */
export const legalSentence = () => {
  const [terms, privacy] = cloud.legalVersionsForSignIn();
  return `${tr("J’ai lu et j’accepte les")} <a href="${TERMS}" target="_blank" rel="noopener">${tr("conditions d’utilisation")}</a> ${tr("(v{0}) et la", esc(terms))} <a href="${PRIVACY}" target="_blank" rel="noopener">${tr("politique de confidentialité")}</a> ${tr("(v{0}) de Track.", esc(privacy))}`;
};

export const legalCheckbox = () => `<label class="switch legal"><input type="checkbox" data-legal${legalChecked ? " checked" : ""}>
    <span>${legalSentence()}</span></label>`;

export const legalNotice = () => {
  const legal = cloud.legalState();
  if (legal.kind === "upToDate") return "";
  return `<div class="legal-notice">
    <b>${legal.kind === "required" || legal.inForce ? tr("Nouvelles conditions d’utilisation en vigueur") : tr("Nouvelles conditions le {0}", esc(legal.published.effectiveAt ?? ""))}</b>
    <p>${tr("Version {0}. Lis-les et accepte-les.", esc(legal.published.terms))}
      <a href="${TERMS}" target="_blank" rel="noopener">${tr("Conditions")}</a> · <a href="${PRIVACY}" target="_blank" rel="noopener">${tr("Confidentialité")}</a></p>
    <button class="btn wide primary" data-legal-accept>${tr("J’accepte")}</button></div>`;
};

/** "Mon profil" (ProfileUi.kt): photo, name and cloud state, bodyweight, settings, sign in or out. */
function drawProfile(main: HTMLElement) {
  const user = cloud.currentAccount();
  const status = cloud.status();
  const kg = store.data().currentBodyweightKg ?? 0;
  const auto = cloud.autoSync();
  const tone = !auto ? "bad" : isUpToDate(status) ? "ok" : status.kind === "error" || status.kind === "choiceRequired" ? "bad" : "busy";
  const busy = ["syncing", "restoring", "signingIn"].includes(status.kind);
  main.innerHTML = `
    <div class="profile">
      <div class="profile-top"><span class="overline">${tr("MON PROFIL")}</span><a class="icon-btn plain" href="#" aria-label="${tr("Fermer le profil")}">${icon("close")}</a></div>
      <div class="profile-avatar${user ? " real" : ""}">${user?.photo ? `<img src="${esc(user.photo)}" alt="${tr("Photo de profil")}" referrerpolicy="no-referrer">` : icon("user")}</div>
      <h1 class="profile-name">${esc(user ? user.name ?? tr("Athlète") : tr("Mode Invité"))}</h1>
      ${user ? `<p class="profile-email">${esc(user.email ?? "")}</p>
        <p class="sync-pill ${tone}" role="status"><i></i>${!auto ? tr("Sauvegarde désactivée") : tr("Cloud : {0}", esc(syncLabel(status)))}</p>` : ""}
      ${legalNotice()}
      <section class="panel bodyweight-panel">
        <span><small>${tr("Poids du corps")}</small><b class="${kg > 0 ? "" : "unset"}">${kg > 0 ? `${esc(inputNum(kg))} kg` : tr("Non défini")}</b></span>
        <button type="button" class="link-btn" data-bodyweight>${tr("Modifier {0}", icon("edit"))}</button>
      </section>
      <section class="panel">
        <a class="action-row" href="#w"><span class="action-icon">${icon("replay")}</span><span class="grow">${tr("Mes rewinds")}</span>${icon("chevron")}</a>
        <button type="button" class="action-row" data-analysis><span class="action-icon">${icon("insights")}</span><span class="grow">${tr("Analyser avec une IA")}</span>${icon("chevron")}</button>
        <a class="action-row" href="#p/s"><span class="action-icon">${icon("settings")}</span><span class="grow">${tr("Paramètres")}</span>${icon("chevron")}</a>
      </section>
      ${user ? `<button type="button" class="text-btn danger" data-cloud-out>${icon("logout")} ${tr("Se déconnecter")}</button>`
        : cloud.available() ? `<div class="sign-in">
          <p class="hint">${tr("Connecte-toi avec le compte Google de l’app Android : ce navigateur et le téléphone partageront les mêmes exercices, séries, objectifs et favoris.")}</p>
          ${legalCheckbox()}
          <button class="btn wide primary big-login" data-cloud-in${busy || !legalChecked ? " disabled" : ""}>${busy ? `<span class="spinner" aria-hidden="true"></span> ${tr("Connexion…")}` : tr("{0} Se connecter avec Google", icon("cloud"))}</button>
          ${signInProblemHtml()}</div>` : ""}
      <div class="profile-foot"><span>${tr("Version {0}", esc(versionLabel(__APP_VERSION__)))}</span><a class="text-btn" href="#">${tr("Fermer")}</a></div>
      ${siteLinks("site-links")}
    </div>`;
}

/** Why the last sign-in failed, kept under the button (a toast would vanish with the link). */
export function signInProblemHtml() {
  const problem = cloud.signInProblem();
  if (!problem) return "";
  return `<p class="error sign-in-problem" role="alert">${esc(problem.message)}${problem.url
    ? ` <a href="${esc(problem.url)}" rel="noopener">${esc(problem.url.replace(/^https:\/\//, ""))}</a>` : ""}</p>`;
}

/** Settings (ProfileSettings): cloud and data, application. */
function drawSettings(main: HTMLElement) {
  const user = cloud.currentAccount();
  const status = cloud.status();
  const engine = cloud.sync();
  const last = engine?.lastBackup();
  const busy = ["syncing", "restoring", "signingIn"].includes(status.kind);
  const s = store.data();
  main.innerHTML = `
    <div class="profile settings">
      <header class="settings-head"><a class="icon-btn round" href="#p" aria-label="${tr("Retour")}">${icon("back")}</a>
        <span><h1>${tr("Paramètres")}</h1><small>${tr("Préférences de l’application")}</small></span></header>
      <section class="card notice">
        <b>${tr("Track web · version {0}", esc(versionLabel(__APP_VERSION__)))}</b>
        <p class="hint">${cloud.available()
          ? tr("Tes données sont gardées dans ce navigateur et, si tu te connectes avec ton compte Google, synchronisées avec l’app Android comme sur un deuxième téléphone.")
          : tr("Tes données restent dans ce navigateur. Exporte-les régulièrement.")}</p>
      </section>
      <h2 class="overline">${tr("CLOUD ET DONNÉES")}</h2>
      <section class="panel">
        ${user ? `
          <div class="row account">${user.photo ? `<img src="${esc(user.photo)}" alt="" referrerpolicy="no-referrer">` : icon("user")}
            <span class="grow">${esc(user.name ?? tr("Compte Google"))}<small>${esc(user.email ?? "")}</small></span></div>
          <p class="sync-state ${isUpToDate(status) ? "ok" : status.kind === "error" || status.kind === "choiceRequired" ? "bad" : ""}" role="status">
            ${busy ? '<span class="spinner" aria-hidden="true"></span>' : icon(isUpToDate(status) ? "check" : "cloud")} ${esc(syncLabel(status))}</p>
          ${last ? `<p class="hint">${tr("Dernière sauvegarde : {0}", esc(fullDate.format(last)))}</p>` : ""}
          <div class="pro-row setting"><span class="grow">${tr("Sauvegarde auto")}<small>${tr("Après chaque modification et à chaque retour sur le site.")}</small></span>
            <label class="toggle"><input type="checkbox" role="switch" data-auto aria-label="${tr("Sauvegarde auto")}"${cloud.autoSync() ? " checked" : ""}><i></i></label></div>
          <button class="btn wide primary" data-sync${busy ? " disabled" : ""}>${icon("cloud")} ${tr("Synchroniser maintenant")}</button>
          ${engine?.conflict ? `<button class="btn wide" data-choice>${tr("Choisir la version à conserver")}</button>` : ""}`
        : `<p class="hint">${cloud.available() ? tr("Connecte-toi depuis ton profil pour accéder aux paramètres Cloud et de synchronisation.") : tr("La synchronisation cloud n’est pas configurée pour ce site.")}</p>`}
        <p class="hint">${tr("{0}. Le fichier JSON est le même que l’export du téléphone (Profil → Exporter mes données) : l’app PC Track Analytics le lit aussi. Sur ordinateur, tu peux aussi le glisser sur la page.", esc(summary(s)))}</p>
        <button class="btn wide" data-export>${icon("download")} ${tr("Exporter mes données")}</button>
        <button class="btn wide" data-import>${icon("upload")} ${tr("Importer un export du téléphone")}</button>
        <input type="file" accept="application/json,.json" hidden>
      </section>
      <div class="copies"></div>
      <h2 class="overline">${tr("LANGUE")}</h2>
      <section class="panel"><div class="language"><b>${tr("Langue de l’application")}</b>
        ${languageChoice()}
        <p class="hint">${tr("La traduction est en bêta : certains textes peuvent encore évoluer. Les exercices et les notes déjà enregistrés gardent leur texte.")}</p></div></section>
      <h2 class="overline">${tr("APPLICATION")}</h2>
      <section class="panel">
        ${installed() ? `<p class="hint">${tr("Track est installé sur cet appareil.")}</p>`
          : `<button class="btn wide" data-install>${tr("Installer Track sur cet appareil")}</button>
             <p class="hint">${tr("Sur iPhone : bouton Partager, puis « Sur l’écran d’accueil ».")}</p>`}
        <button class="btn wide danger" data-erase>${icon("trash")} ${tr("Effacer les données de ce navigateur")}</button>
      </section>
      <h2 class="overline">${tr("CONFIDENTIALITÉ")}</h2>
      <section class="panel">
        <a class="action-row" href="${TERMS}" target="_blank" rel="noopener"><span class="grow">${tr("Conditions d’utilisation")}</span>${icon("chevron")}</a>
        <a class="action-row" href="${PRIVACY}" target="_blank" rel="noopener"><span class="grow">${tr("Politique de confidentialité")}</span>${icon("chevron")}</a>
      </section>
      <p class="hint about">${tr("Track · logiciel libre (GPL-3.0) ·")} <a href="https://github.com/norlide/Track">${tr("code source")}</a> ${tr("· version {0}", esc(versionLabel(__APP_VERSION__)))}</p>
    </div>`;
  drawCopies(main);
}

/** The copies kept before a replacement, in the `.copies` element of the screen. */
export function drawCopies(main: HTMLElement) {
  restoreCopies(cloud.currentAccount()?.uid ?? null).then(copies => {
    if (!copies.length) return;
    $(".copies", main).innerHTML = `<h2 class="overline">${tr("ANCIENNES COPIES")}</h2><section class="card flat">${copies.map(c => `
      <div class="row"><span class="grow">${esc(fullDate.format(c.at))}<small>${c.owner ? tr("Cloud, remplacé par ce navigateur") : tr("Ce navigateur, avant : {0}", esc(tr(c.source)))} · ${esc(summary(c.snapshot))}</small></span>
      <button class="btn" data-restore="${esc(c.key)}">${tr("Restaurer")}</button></div>`).join("")}</section>`;
    copiesShown = copies;
  }).catch(() => {});
}

let copiesShown: Awaited<ReturnType<typeof restoreCopies>> = [];

/**
 * Returns the function that stops following the cloud status when the screen is left. Computers draw the profile and the
 * settings as one page (`drawAll`, src/desk/account.ts), with the same data attributes for the actions below.
 */
export function profileView(main: HTMLElement, page: "profile" | "settings" = "profile", drawAll?: (main: HTMLElement) => void): () => void {
  const draw = () => {
    if (drawAll) { drawAll(main); drawCopies(main); bindFile(); }
    else if (page === "settings") {
      // Keep the scroll position and the file input: only redraw when the cloud card changes.
      drawSettings(main);
      bindFile();
    } else drawProfile(main);
  };
  // The sign-in checkbox (LoginScreen on the phone): the versions it names come from the site when it can be read.
  if (page === "profile" && cloud.available() && !cloud.currentAccount()) void cloud.fetchPublishedLegal().then(published => { if (published) draw(); });
  // Firebase is downloaded while the user reads the card: the Google window then opens right on the tap (Safari and
  // iPhone block a window opened after a download).
  if (page === "profile" && cloud.available() && !cloud.currentAccount()) cloud.preload();
  const bindFile = () => {
    const file = $<HTMLInputElement>("input[type=file]", main);
    file.addEventListener("change", async () => {
      const f = file.files?.[0];
      file.value = "";
      if (f) await importFile(f);
    });
  };
  draw();
  const stopCloud = cloud.onChange(draw);

  main.addEventListener("change", event => {
    const t = event.target as HTMLInputElement;
    if (t.matches("[data-auto]")) cloud.setAutoSync(t.checked);
    if (t.matches("[data-legal]")) {
      legalChecked = t.checked;
      main.querySelector<HTMLButtonElement>("[data-cloud-in]")!.disabled = !legalChecked || cloud.isSigningIn();
    }
  });

  main.addEventListener("click", async event => {
    const t = event.target as Element;
    if (t.closest("[data-export]")) {
      exportData();
    } else if (t.closest("[data-import]")) $<HTMLInputElement>("input[type=file]", main).click();
    else if (t.closest("[data-bodyweight]")) bodyweightDialog();
    else if (t.closest("[data-analysis]")) analysisDialog();
    else if (t.closest("[data-restore]")) {
      const copy = copiesShown.find(c => c.key === t.closest<HTMLElement>("[data-restore]")!.dataset.restore);
      if (copy) await replaceWith(copy.snapshot, trKey("restauration d’une copie"), tr("Copie du ") + fullDate.format(copy.at), tr("Copie récupérée ✅"));
    }
    else if (t.closest("[data-install]")) {
      if (installPrompt) { await installPrompt.prompt(); installPrompt = null; }
      else toast(tr("Utilise le menu du navigateur : « Installer l’application » ou « Ajouter à l’écran d’accueil »."));
    } else if (t.closest("[data-lang]")) setLang(t.closest<HTMLElement>("[data-lang]")!.dataset.lang as Lang);
    else if (t.closest("[data-erase]")) {
      if (await confirmDialog(tr("Effacer les données de ce navigateur ?"), tr("Exercices, séries, objectifs, copies et réglages de ce site seront supprimés de ce navigateur. Ta sauvegarde cloud et le téléphone ne sont pas touchés."), tr("Effacer"))) {
        await store.eraseAll();
        location.reload();
      }
    } else if (t.closest("[data-cloud-out]")) {
      if (await confirmDialog(tr("Se déconnecter ?"), tr("La synchronisation s’arrête. Tes données restent dans ce navigateur et dans le cloud."), tr("Se déconnecter"))) {
        try { await cloud.signOut(); } catch (e) { toast(errorText(e)); }
      }
    } else if (t.closest("[data-legal-accept]")) {
      try { await cloud.acceptLegal(); toast(tr("Merci, c’est enregistré.")); } catch (e) { toast(errorText(e)); }
    } else if (t.closest("[data-cloud-in]")) {
      // A failure is shown under the button (cloud.signInProblem), with the address to use when there is one.
      try { await cloud.signIn(); } catch { /* drawn by the profile */ }
    } else if (t.closest("[data-sync]")) {
      void cloud.sync()?.triggerSync();
    } else if (t.closest("[data-choice]")) {
      showSyncConflict();
    }
  });
  return stopCloud;
}

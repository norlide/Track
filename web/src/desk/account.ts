// Profile and settings on one page: what each part is about on the left, its settings on the right. The actions are
// those of the phone's profile (ui/profile.ts), found by their data attributes.
import * as cloud from "../cloud/session.ts";
import { isUpToDate, syncLabel } from "../cloud/sync-engine.ts";
import * as store from "../store.ts";
import { esc, icon, inputNum, versionLabel } from "../ui/dom.ts";
import { PRIVACY, TERMS, fullDate, installed, languageChoice, legalAccepted, legalCheckbox, legalNotice, signInProblemHtml } from "../ui/profile.ts";
import { pageHead } from "./shell.ts";
import { plural, tr } from "../i18n.ts";

const setting = (title: string, text: string, control: string) => `<div class="d-setting"><div><b>${title}</b>${text ? `<p>${text}</p>` : ""}</div>${control}</div>`;
const group = (title: string, text: string, content: string) => `<section class="d-group"><div><h2>${title}</h2><p>${text}</p></div><div class="d-panel">${content}</div></section>`;

export function drawAccount(main: HTMLElement) {
  const user = cloud.currentAccount(), status = cloud.status(), engine = cloud.sync(), last = engine?.lastBackup();
  const busy = ["syncing", "restoring", "signingIn"].includes(status.kind);
  const tone = !cloud.autoSync() || status.kind === "error" || status.kind === "choiceRequired" ? "bad" : isUpToDate(status) ? "ok" : "";
  const data = store.data(), kg = data.currentBodyweightKg ?? 0, spinner = '<span class="spinner" aria-hidden="true"></span>';
  const account = user ? `
      <div class="d-who">${user.photo ? `<img src="${esc(user.photo)}" alt="" referrerpolicy="no-referrer">` : `<span>${icon("user")}</span>`}
        <div><b>${esc(user.name ?? tr("Compte Google"))}</b><p>${esc(user.email ?? "")}</p></div><button class="d-btn" data-cloud-out>${tr("Se déconnecter")}</button></div>
      ${legalNotice()}
      ${setting(tr("Synchronisation"), `<span class="d-status ${tone}" role="status">${esc(syncLabel(status))}</span>${last ? `<br>${tr("Dernière sauvegarde : {0}", esc(fullDate.format(last)))}` : ""}`,
        `<button class="d-btn" data-sync${busy ? " disabled" : ""}>${busy ? spinner : ""}${tr("Synchroniser")}</button>`)}
      ${engine?.conflict ? setting(tr("Sauvegardes différentes"), tr("Ce navigateur et le cloud ont tous les deux changé."), `<button class="d-btn primary" data-choice>${tr("Choisir")}</button>`) : ""}
      ${setting(tr("Sauvegarde auto"), tr("Après chaque modification et à chaque retour sur le site."), `<label class="toggle"><input type="checkbox" role="switch" data-auto aria-label="${tr("Sauvegarde auto")}"${cloud.autoSync() ? " checked" : ""}><i></i></label>`)}`
    : cloud.available() ? `${legalNotice()}<div class="d-signin"><b>${tr("Mode invité")}</b><p>${tr("Connecte-toi avec le compte Google de l’app Android : ce navigateur et le téléphone partageront les mêmes exercices, séries, objectifs et favoris.")}</p>
        ${legalCheckbox()}
        <button class="d-btn primary" data-cloud-in${busy || !legalAccepted() ? " disabled" : ""}>${busy ? tr("{0} Connexion…", spinner) : tr("Se connecter avec Google")}</button>${signInProblemHtml()}</div>`
    : setting(tr("Mode invité"), tr("La synchronisation cloud n’est pas configurée pour ce site."), "");
  main.innerHTML = `${pageHead(tr("Compte et paramètres"))}
    <div class="d-account">
    ${group(tr("Compte"), tr("Retrouve tes données sur tous tes appareils."), account)}
    ${group(tr("Entraînement"), tr("Ton poids et tes bilans."), `
      ${setting(tr("Poids du corps"), tr("Proposé dans les séries des exercices au poids du corps."), `<span class="d-value">${kg > 0 ? `${esc(inputNum(kg))} kg` : tr("Non défini")}</span><button class="d-btn" data-bodyweight>${tr("Modifier")}</button>`)}
      ${setting(tr("Mes rewinds"), tr("Le bilan de chaque mois et de chaque année."), `<a class="d-btn" href="#w">${tr("Ouvrir")}</a>`)}
      ${setting(tr("Analyser avec une IA"), tr("Prépare un fichier de tes séances pour l’assistant de ton choix."), `<button class="d-btn" data-analysis>${tr("Ouvrir")}</button>`)}`)}
    ${group(tr("Langue"), tr("Bêta : certains textes peuvent encore évoluer."), setting(tr("Langue de l’application"), tr("Les exercices et les notes déjà enregistrés gardent leur texte."), languageChoice()))}
    ${group(tr("Données"), `${plural(data.exercises.length, "{0} exercice", "{0} exercices")}, ${plural(data.records.length, "{0} série", "{0} séries")}, ${plural(data.goals.length, "{0} objectif", "{0} objectifs")}.`, `
      ${setting(tr("Exporter"), tr("Un fichier JSON, lu aussi par le téléphone et par Track Analytics."), `<button class="d-btn" data-export>${icon("download")} ${tr("Exporter mes données")}</button>`)}
      ${setting(tr("Importer"), tr("L’export du téléphone. Tu peux aussi glisser le fichier sur la page."), `<button class="d-btn" data-import>${icon("upload")} ${tr("Importer un export")}</button>`)}
      <input type="file" accept="application/json,.json" aria-label="${tr("Fichier d’export")}" hidden><div class="copies"></div>
      ${setting(tr("Effacer"), tr("Supprime tout ce que ce navigateur garde. Le cloud et le téléphone ne sont pas touchés."), `<button class="d-btn danger" data-erase>${tr("Effacer les données")}</button>`)}`)}
    ${group(tr("Application"), tr("Track web, version {0}.", esc(versionLabel(__APP_VERSION__))), `
      ${installed() ? "" : setting(tr("Installer Track"), tr("Dans sa propre fenêtre, et utilisable hors ligne."), `<button class="d-btn" data-install>${tr("Installer")}</button>`)}
      <div class="d-links"><a href="${TERMS}" target="_blank" rel="noopener">${tr("Conditions d’utilisation")}</a><a href="${PRIVACY}" target="_blank" rel="noopener">${tr("Politique de confidentialité")}</a><a href="https://github.com/norlide/Track">${tr("Code source (GPL-3.0)")}</a></div>`)}
    </div>`;
}

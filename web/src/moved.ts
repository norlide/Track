// Track web used to be published on GitHub Pages too. That copy no longer gets new versions: it says where the app is
// now. No automatic redirect: the browser keeps the data of each address apart, and a guest's sets are only here.
import { HOSTED_APP_URL } from "./cloud/config.ts";
import { tr } from "./i18n.ts";

export const isOldAddress = (hostname: string) => hostname === "norlide.github.io";

export function showMoved(exportData: () => unknown) {
  if (!isOldAddress(location.hostname)) return;
  const notice = document.createElement("section");
  notice.id = "moved";
  notice.className = "card notice";
  notice.innerHTML = `<p><b>${tr("Track web a déménagé.")}</b> ${tr("Cette adresse ne reçoit plus de nouvelles versions. Avec un compte Google, connecte-toi à la nouvelle adresse pour retrouver tes données. Sans compte, exporte-les ici, puis importe le fichier là-bas.")}</p>
    <div class="actions"><button type="button" class="btn">${tr("Exporter mes données")}</button><a class="btn primary" href="${HOSTED_APP_URL}">${tr("Ouvrir la nouvelle adresse")}</a></div>`;
  notice.querySelector("button")!.addEventListener("click", exportData);
  document.body.prepend(notice);
}

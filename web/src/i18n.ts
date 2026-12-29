// Language of the interface (I18n.kt on the phone): French is the source language and the key of each text; English, in
// beta, comes from the catalogue src/i18n/en.ts. i18n.test.ts checks that no text of the catalogue is missing or unused.
import { ENGLISH } from "./i18n/en.ts";

export type Lang = "fr" | "en";
export const LANGUAGES: { tag: Lang; name: string; beta: boolean }[] = [
  { tag: "fr", name: "Français", beta: false },
  { tag: "en", name: "English", beta: true },
];
/** Device preference, not part of the account: kept even when the site's data is erased. */
export const LANGUAGE_KEY = "track.language";

/** The first of the browser's languages that Track speaks; English when it speaks none of them. */
export const preferredLang = (languages: readonly string[]): Lang =>
  languages.map(tag => tag.toLowerCase().split("-")[0]).find((tag): tag is Lang => tag === "fr" || tag === "en") ?? "en";

/** The language chosen in the settings, else on another norlide.com site (cookie of langue.js in track-site), else the browser's. */
function initial(): Lang {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(LANGUAGE_KEY) ?? "null");
    if (kept === "fr" || kept === "en") return kept;
  } catch { /* storage refused or unreadable */ }
  return (document.cookie.match(/(?:^|; )norlide_lang=(fr|en)(?:\.(?:new|keep))?(?:;|$)/)?.[1] as Lang | undefined) ?? preferredLang(navigator.languages);
}
/** Read once: changing it reloads the page, as the phone recreates its screen. */
export const lang: Lang = typeof document === "undefined" ? "fr" : initial();
/** British English: day before month and 24 h, as in French. */
export const LOCALE = lang === "en" ? "en-GB" : "fr-FR";
/** After a number: "34 %" in French, "34%" in English. */
export const PERCENT = lang === "en" ? "%" : " %";

export function setLang(next: Lang) {
  if (next === lang) return;
  try { localStorage.setItem(LANGUAGE_KEY, JSON.stringify(next)); } catch { return; }
  // The site and the other norlide.com pages follow this choice until the browser closes (privacy policy, section 14).
  if (/(^|\.)norlide\.com$/.test(location.hostname)) document.cookie = `norlide_lang=${next}; Domain=norlide.com; Path=/; SameSite=Lax; Secure`;
  location.reload();
}

const fill = (text: string, args: unknown[]) => args.length ? text.replace(/\{(\d)\}/g, (_, i: string) => String(args[Number(i)])) : text;

/**
 * The French text in the chosen language, its {0}, {1}… replaced by the values: a translation may reorder them. A text
 * whose translation depends on the place ends with @@ and a word for it ("Il y a {0} mois@@un mois"), never shown.
 */
export const tr = (french: string, ...args: unknown[]) =>
  fill(lang === "en" && Object.hasOwn(ENGLISH, french) ? ENGLISH[french] : french.split("@@")[0], args);
/** Marks a text that is stored or compared in French, and translated with tr() where it is shown. */
export const trKey = <T extends string>(french: T): T => french;
/** The singular (0 and 1 in French, 1 in English) or the plural; {0} is the number, written in the chosen language, {1}… the values after. */
export const plural = (n: number, one: string, other: string, ...args: unknown[]) =>
  tr((lang === "en" ? n === 1 : Math.abs(n) < 2) ? one : other, n.toLocaleString(LOCALE), ...args);

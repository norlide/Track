// Every text shown goes through tr(): each has its English, with the same placeholders, and none is left over
// (I18nCatalogTest.kt on the phone).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { ENGLISH } from "./i18n/en.ts";
import { lang, plural, preferredLang, tr } from "./i18n.ts";

const TEXT = String.raw`"(?:[^"\\]|\\.)*"`;
const CALLS = [new RegExp(String.raw`(?<![\w.])(?:tr|trKey|ex)\((${TEXT})`, "g"), new RegExp(String.raw`(?<![\w.])plural\([^"]*?, (${TEXT}), (${TEXT})[,)]`, "g")];
const root = new URL(".", import.meta.url);
const sources = readdirSync(root, { recursive: true, encoding: "utf8" }).map(f => f.replaceAll("\\", "/"))
  .filter(f => f.endsWith(".ts") && !f.endsWith(".test.ts") && !f.startsWith("i18n"));
const used = new Set(sources.flatMap(f => {
  const code = readFileSync(new URL(f, root), "utf8");
  return CALLS.flatMap(call => [...code.matchAll(call)].flatMap(m => m.slice(1).map(text => JSON.parse(text) as string)));
}));
const placeholders = (text: string) => [...new Set(text.match(/\{\d\}|%s/g))].sort().join();

test("every text has an English translation", () => {
  assert.ok(used.size > 700, `only ${used.size} texts found`);
  assert.deepEqual([...used].filter(text => !Object.hasOwn(ENGLISH, text)), []);
});

test("the English catalogue has no unused text", () => {
  assert.deepEqual(Object.keys(ENGLISH).filter(text => !used.has(text)), []);
});

test("a translation keeps the placeholders, and has no French spacing", () => {
  for (const [french, english] of Object.entries(ENGLISH)) {
    assert.equal(placeholders(english), placeholders(french), french);
    assert.doesNotMatch(english, /[«»]| [:;?!](?:\s|$)|@@/, french);
  }
});

test("the browser's first language that Track speaks is used, else English", () => {
  for (const [languages, expected] of [[["fr-BE", "en"], "fr"], [["en-US", "fr"], "en"], [["nl-BE", "fr-BE", "en"], "fr"], [["de-DE"], "en"], [["fy"], "en"], [[], "en"]] as const)
    assert.equal(preferredLang(languages), expected, languages.join());
});

test("outside a browser the texts are French, and its texts are shown as written", () => {
  assert.equal(lang, "fr");
  assert.equal(tr("Aperçu {0} sur {1}", 2, 3), "Aperçu 2 sur 3");
  assert.equal(tr("Il y a {0} mois@@un mois", 1), "Il y a 1 mois");
  assert.equal(tr("Dos au mur"), "Dos au mur");
  assert.deepEqual([0, 1, 2].map(n => plural(n, "{0} série", "{0} séries")), ["0 série", "1 série", "2 séries"]);
});

// The monthly rewind itself (MonthlyRewindScreen.kt and its pages): the month's plate rolls onto a pegboard calendar,
// then the records engraved on a loaded bar, the volume cast on a kettlebell, and the summary. The scenes are 3D
// renders (tools/rewind-art) without any figure: the figures are drawn here, in the scene's own coordinates.
import { addMonths, lengthOfMonth, type MonthlyRewind, type RewindRecord, type YearMonth } from "../domain/rewind.ts";
import { dayHung, easeInOut, OPENING_DONE, OPENING_HUNG, OPENING_ROLL, OPENING_SECONDS, perspective, platePose, rewindPages, smooth, span, statsShown,
  type Point, type RewindPage } from "../domain/rewindStory.ts";
import { openDialog } from "./dialogs.ts";
import { $, esc, icon, num } from "./dom.ts";
import { weightLabel } from "./exercise.ts";
import bar from "../assets/rewind/bar.webp";
import barWide from "../assets/rewind/bar-wide.webp";
import kettlebell from "../assets/rewind/kettlebell.webp";
import kettlebellWide from "../assets/rewind/kettlebell-wide.webp";
import pegboard from "../assets/rewind/pegboard.webp";
import pegboardWide from "../assets/rewind/pegboard-wide.webp";
import plateImage from "../assets/rewind/plate.webp";
import disc from "../assets/rewind/disc.webp";
import peg from "../assets/rewind/peg.webp";
import { lang, LOCALE, PERCENT, plural, tr } from "../i18n.ts";

const PAGE_MS = 7_000;
const TURN_MS = 450;
const DISPLAY = '"Track Display", "Roboto Condensed", "Arial Narrow", sans-serif';
/** Size of the scenes' coordinates: on a phone, wider than the screen so that the object stays whole on a short one. */
const TALL = { width: 540, height: 860 }, WIDE = { width: 1600, height: 1000 };
/** Front of the golden plate in each scene (the corners of the square around it), from tools/rewind-art. */
const BAR_FACE = {
  tall: [{ x: 85.1, y: 151.7 }, { x: 450, y: 163.8 }, { x: 442.5, y: 541.7 }, { x: 94, y: 589.9 }],
  wide: [{ x: 214.4, y: 177.2 }, { x: 738.7, y: 183.3 }, { x: 728, y: 723.9 }, { x: 227.2, y: 802.9 }],
};
/** Flat side of the kettlebell: its centre, and the size of the lettering compared with the phone's scene. */
const KETTLE_FACE = { tall: { x: 270, y: 512.6, scale: 1 }, wide: { x: 480, y: 668.5, scale: 1.24 } };
/** Where the object starts, and where the text does, in the phone's scenes. */
const OBJECT_TOP = 152, TEXT_AT: Partial<Record<RewindPage, number>> = { records: 598, volume: 622 };
/** Height of the month's name once in the header, in pixels (62 dp × 0.42 on the phone, in a narrower font here). */
const SMALL_TITLE = 32;

const whole = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });
const longMonth = new Intl.DateTimeFormat(LOCALE, { month: "long", timeZone: "UTC" });
const inSentence = (month: YearMonth) => longMonth.format(Date.parse(`${month}-01`));
export const monthName = (month: YearMonth) => { const name = inSentence(month); return name.charAt(0).toLocaleUpperCase(LOCALE) + name.slice(1); };
const percent = (value: number) => `+${decimal.format(value)}${PERCENT}`;
const gain = (pr: RewindRecord) => pr.gainPercent == null ? "PR" : percent(pr.gainPercent);
// Same label as the history: "PDC 82,5 kg − 10 kg" for an assisted set (not "+ -10 kg").
const load = (pr: RewindRecord) => pr.exercise.isBodyweight ? `${weightLabel(pr.exercise, pr.record)} × ${pr.record.reps}` : tr("{0} kg × {1} reps", num(pr.record.weight), pr.record.reps);

function monthGap(d: MonthlyRewind) {
  if (!d.previousTrainingDays) return "";
  const gap = d.trainingDays.length - d.previousTrainingDays, before = inSentence(addMonths(d.month, -1));
  return gap > 0 ? tr("{0} de plus qu’en {1}", gap, before) : gap < 0 ? tr("{0} de moins qu’en {1}", -gap, before) : tr("Autant qu’en {0}", before);
}
function volumeGap(d: MonthlyRewind) {
  if (d.previousVolumeKg <= 0) return "";
  const change = Math.round((d.volumeKg / d.previousVolumeKg - 1) * 100), before = inSentence(addMonths(d.month, -1));
  return change > 0 ? tr("{0} % de plus qu’en {1}", whole.format(change), before) : change < 0 ? tr("{0} % de moins qu’en {1}", whole.format(-change), before) : tr("Autant qu’en {0}", before);
}

// ---------- lettering on the objects ----------

let pen: CanvasRenderingContext2D | null = null;
/** Font size at which `text` fits in `room`, never above `size`. `spacing`: letter spacing, in em. */
function fit(text: string, size: number, room: number, font: string, spacing = 0) {
  pen ??= document.createElement("canvas").getContext("2d");
  if (!pen) return size;
  pen.font = `${font.replace("$", String(size))}`;
  const width = pen.measureText(text).width + text.length * spacing * size;
  return width > room ? size * room / width : size;
}
const HEAVY = "900 $px " + DISPLAY, PLATE_FONT = "800 $px Roboto, system-ui, sans-serif";
let ids = 0;

/** The month's plate, its raised lettering drawn in three passes: shadow, lit edge, iron. */
function plate(d: MonthlyRewind) {
  const id = `rw-arc-${++ids}`, days = d.trainingDays.length, month = `${monthName(d.month)} ${d.month.slice(0, 4)}`.toLocaleUpperCase(LOCALE);
  const unit = plural(days, "JOUR", "JOURS");
  const words = `<text font-size="30" letter-spacing="6"><textPath href="#${id}-up" startOffset="50%">TRACK</textPath></text>
    <text font-size="${fit(month, 22, 380, PLATE_FONT, 0.18).toFixed(1)}" letter-spacing="4"><textPath href="#${id}-down" startOffset="50%">${esc(month)}</textPath></text>
    <text x="106" y="226" font-size="${fit(String(days), 74, 100, PLATE_FONT).toFixed(1)}">${days}</text>
    <text x="294" y="211" font-size="${fit(unit, 31, 98, PLATE_FONT).toFixed(1)}">${unit}</text>`;
  return `<img src="${plateImage}" alt="" draggable="false"><svg viewBox="0 0 400 400" aria-hidden="true">
    <defs><path id="${id}-up" d="M66 200A134 134 0 0 1 334 200"/><path id="${id}-down" d="M50 200A150 150 0 0 0 350 200"/></defs>
    <g font-family="Roboto, system-ui, sans-serif" font-weight="800" text-anchor="middle">
      <g fill="#000000a6" transform="translate(1.7 2.3)">${words}</g><g fill="#ffffff8c" transform="translate(-.8 -1)">${words}</g><g fill="#c3c7cf">${words}</g></g></svg>`;
}

/** Text cut into the golden plate, in a 400 × 400 square that `perspective` lays on its face. */
function engraving(top: RewindRecord) {
  const loaded = top.record.weight !== 0;
  const value = loaded ? `${top.exercise.isBodyweight && top.record.weight > 0 ? "+" : ""}${num(top.record.weight)}` : String(top.record.reps);
  const unit = loaded ? "KG" : "REPS";
  let caption = top.exercise.name.toLocaleUpperCase(LOCALE);
  let size = fit(caption, 25, 318, HEAVY, 0.06);
  // A very long name is cut rather than unreadable.
  if (size < 16) {
    size = 16;
    while (caption.length > 3 && fit(`${caption}…`, 16, 318, HEAVY, 0.06) < 16) caption = caption.slice(0, -1).trimEnd();
    caption += "…";
  }
  const words = `<text x="200" y="124" font-size="${fit(value, 82, 150, HEAVY).toFixed(1)}">${esc(value)}</text>
    <text x="93" y="214" font-size="${fit(unit, 40, 82, HEAVY).toFixed(1)}">${unit}</text>
    <text font-size="${size.toFixed(1)}" letter-spacing="${(size * 0.06).toFixed(2)}"><textPath href="#rw-caption" startOffset="50%">${esc(caption)}</textPath></text>`;
  return `<svg class="rw-engraving" viewBox="0 0 400 400" width="400" height="400" role="img" aria-label="${esc(`${top.exercise.name}, ${load(top)}`)}">
    <defs><path id="rw-caption" d="M82 200A118 118 0 0 0 318 200"/></defs>
    <g font-family='${DISPLAY}' font-weight="900" text-anchor="middle"><g fill="#fff3c4b8" transform="translate(1.3 1.7)">${words}</g><g fill="#1d1200ed">${words}</g></g></svg>`;
}

/** The tonnage, cast on the kettlebell. */
function casting(tonnes: string) {
  const words = `<text y="6" font-size="${fit(tonnes, 94, 196, HEAVY).toFixed(1)}">${tonnes}</text><text y="58" font-size="27" letter-spacing="1.6">${tr("TONNES")}</text>`;
  return `<svg class="rw-casting" width="1" height="1" role="img" aria-label="${tr("{0} tonnes", tonnes)}"><g font-family='${DISPLAY}' font-weight="900" text-anchor="middle">
    <g fill="#000000d9" transform="translate(1.5 2.5)">${words}</g><g fill="#ffffff8c" transform="translate(-.8 -1)">${words}</g><g fill="#e6e2ee">${words}</g></g></svg>`;
}

// ---------- pages ----------

const fitted = (tag: string, className: string, text: string, style = "") => `<${tag} class="rw-n ${className}" data-fit${style ? ` style="${style}"` : ""}>${esc(text)}</${tag}>`;
const heading = (text: string) => `<h2 class="rw-n rw-title" data-fit tabindex="-1">${esc(text)}</h2>`;
const scene = (tall: string, wide: string, art = "", shade = "") =>
  `<div class="rw-set"><div class="rw-scene"><img alt="" draggable="false" data-tall="${tall}" data-wide="${wide}">${art}</div><div class="rw-shade ${shade}"></div></div>`;

function calendar(d: MonthlyRewind) {
  const days = lengthOfMonth(d.month), offset = (new Date(Date.parse(`${d.month}-01`)).getUTCDay() + 6) % 7, trained = new Set(d.trainingDays);
  const cells = Array.from({ length: days }, (_, i) => i + 1).map(day => `<span${day === 1 ? ` style="grid-column:${offset + 1}"` : ""}><img class="rw-peg" src="${peg}" alt="" draggable="false">${
    trained.has(day) ? `<i class="rw-day" data-day="${day}"><img src="${disc}" alt="" draggable="false"><b class="rw-n">${day}</b></i>` : ""}</span>`);
  return `<div class="rw-calendar" role="img" aria-label="${tr("Jours d’entraînement : {0}.", d.trainingDays.join(", "))}" data-rows="${Math.ceil((offset + days) / 7)}">
    <div class="rw-weekdays">${[...lang === "en" ? "MTWTFSS" : "LMMJVSD"].map(l => `<b>${l}</b>`).join("")}</div><div class="rw-grid">${cells.join("")}</div></div>`;
}

const wallStat = (value: string, label: string) => `<p>${fitted("b", "", value)}<span>${esc(label)}</span></p>`;

function cover(d: MonthlyRewind) {
  const days = d.trainingDays.length, gap = monthGap(d), year = d.month.slice(0, 4);
  return `<div class="rw-wall" aria-hidden="true">${scene(pegboard, pegboardWide, "", "flat")}
      <div class="rw-wall-body"><div class="rw-count">${fitted("b", "", String(days))}<p>${plural(days, "jour d’entraînement", "jours d’entraînement")}${gap ? `<span>${esc(gap)}</span>` : ""}</p></div>
        ${calendar(d)}
        <div class="rw-stats">${d.longestStreak > 1 ? wallStat(String(d.longestStreak), tr("jours d’affilée, au mieux")) : ""}${wallStat(whole.format(d.setCount), plural(d.setCount, "série en tout", "séries en tout"))}</div></div></div>
    <div class="rw-cover"><div class="rw-home"></div>
      <div class="rw-cover-text"><h2 tabindex="-1" autofocus>${fitted("span", "rw-month", monthName(d.month))}<small>${year}</small></h2>
      <p class="rw-days">${days} ${plural(days, "jour d’entraînement", "jours d’entraînement")}${gap ? `<span>${esc(gap)}.</span>` : ""}</p></div></div>
    <p class="rw-header-year" aria-hidden="true">${year}</p>
    <div class="rw-plate" data-plate>${plate(d)}</div>`;
}

function records(d: MonthlyRewind) {
  const [top, ...others] = d.records, more = d.records.length - 3;
  return `${scene(bar, barWide, engraving(top))}<div class="rw-copy">${heading(tr("Tes limites ont bougé"))}
    <div class="rw-top-pr">${fitted("b", "gold", gain(top))}<p>${esc(load(top))}<span>${tr("ton nouveau record")}</span></p></div>
    ${others.slice(0, 2).map(pr => `<div class="rw-pr"><p><b>${esc(pr.exercise.name)}</b><span>${esc(load(pr))}</span></p><b class="rw-n gold">${gain(pr)}</b></div>`).join("")}
    ${more > 0 ? `<p class="rw-note">${tr("Et {0} {1} ce mois-ci", more, plural(more, "autre PR", "autres PR"))}</p>` : ""}</div>`;
}

function volume(d: MonthlyRewind) {
  const gap = volumeGap(d);
  return `${scene(kettlebell, kettlebellWide, casting(decimal.format(d.volumeKg / 1000)))}<div class="rw-copy">${heading(tr("Du travail, du concret"))}
    ${d.categories.slice(0, 4).map(([name, sets], i) => {
      const share = sets / d.setCount * 100;
      // The more a muscle worked, the bigger its name.
      return `<p class="rw-share" style="--size:${Math.min(56, 14 + share * 0.85).toFixed(1)};--i:${i}">${fitted("span", "", tr(name))}<b class="rw-n">${whole.format(share)}${PERCENT}</b></p>`;
    }).join("")}
    ${gap ? `<p class="rw-strong">${esc(gap)}</p>` : ""}
    <p class="rw-note">${tr("Part des séries. {0} {1}, {2} {3}.", whole.format(d.reps), plural(d.reps, "répétition", "répétitions"), d.exerciseCount, plural(d.exerciseCount, "exercice", "exercices"))}</p></div>`;
}

function recap(d: MonthlyRewind) {
  const line = (label: string, value: string, accent = false) => `<div><dt>${label}</dt><dd${accent ? ` class="accent"` : ""}>${value}</dd></div>`;
  return `<div class="rw-recap"><h2 tabindex="-1">${tr("{0}, c’est plié.", esc(monthName(d.month)))}</h2><div class="rw-plate" data-recap-plate>${plate(d)}</div>
    <div class="rw-recap-text"><dl>${d.volumeKg > 0 ? line(tr("Volume soulevé"), `${decimal.format(d.volumeKg / 1000)} t`) : ""}${line(tr("Séries"), whole.format(d.setCount))}${
      d.records.length ? line(plural(d.records.length, "Nouveau PR", "Nouveaux PR"), String(d.records.length), true) : ""}</dl>
    <button type="button" class="rw-end" data-finish>${tr("C’est parti pour la suite")}</button></div></div>`;
}

const PAGES: Record<RewindPage, (d: MonthlyRewind) => string> = { cover, records, volume, recap };

// ---------- the story ----------

/** To wait for before opening the story: the figures are measured to fit on their object, so their font comes first (a
 * second at most: offline before any rewind, the next best font does). */
export const rewindFont = () => Promise.race([document.fonts.load('900 40px "Track Display"').catch(() => []), new Promise(done => setTimeout(done, 1000))]);

/** Advances by itself; tap to turn (left edge: back), hold to read, swipe, or use the arrows. */
export function rewindStory(d: MonthlyRewind, onClosed: () => void = () => {}) {
  const pages = rewindPages(d), last = pages.length - 1;
  let index = 0, paused = false, holding = false, elapsed = 0, before = performance.now(), frame = 0;

  return openDialog(`<div class="rw-story">
      <div class="rw-lamp"></div>
      <div class="rw-track">${pages.map(page => `<section class="rw-page rw-page-${page}" data-page="${page}"><div class="rw-sheet">${PAGES[page](d)}</div></section>`).join("")}</div>
      <div class="rw-top">
        <div class="rw-progress" aria-hidden="true">${pages.map(() => "<span><i></i></span>").join("")}</div>
        <div class="rw-buttons"><button type="button" data-pause></button><button type="button" data-finish aria-label="${tr("Fermer le rewind")}">${icon("close")}</button></div>
      </div>
      <button type="button" class="rw-arrow prev" data-prev aria-label="${tr("Page précédente")}">${icon("chevron")}</button>
      <button type="button" class="rw-arrow next" data-next aria-label="${tr("Page suivante")}">${icon("chevron")}</button>
      <p class="sr-only" role="status"></p>
    </div>`, dialog => {
    dialog.classList.add("rewind-dialog");
    dialog.setAttribute("aria-label", tr("Rewind de {0} {1}", inSentence(d.month), d.month.slice(0, 4)));
    const story = $(".rw-story", dialog), track = $(".rw-track", dialog), status = $("[role=status]", dialog);
    const sections = [...dialog.querySelectorAll<HTMLElement>(".rw-page")], fills = [...dialog.querySelectorAll<HTMLElement>(".rw-progress i")];
    const first = sections[0], sheet = $(".rw-sheet", first), wall = $(".rw-wall", first), wallBody = $(".rw-wall-body", first);
    const month = $(".rw-month", first), coverYear = $("h2 small", first), headerYear = $(".rw-header-year", first), daysText = $(".rw-days", first), stats = $(".rw-stats", first);
    const rolling = $("[data-plate]", first), hung = [...first.querySelectorAll<HTMLElement>(".rw-day")];
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    /** Whether the plate has already rolled in: it only does when the rewind opens. */
    let arrived = false;
    let spots = { rest: { x: 0, y: 0 }, radius: 1, turn: { x: 0, y: 0 }, peg: { x: 0, y: 0 }, pegRadius: 1, title: { x: 0, y: 0, scale: 1 }, wide: false };

    const at = (element: HTMLElement): Point => {
      const a = element.getBoundingClientRect(), b = sheet.getBoundingClientRect();
      return { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2 };
    };

    // ---------- layout: everything follows the size of the scene ----------
    const layout = () => {
      const width = story.clientWidth, height = story.clientHeight;
      if (!width || !height) return;
      const wide = width >= 640 && width > height * 1.15, header = $(".rw-top", dialog).offsetHeight;
      const natural = Math.max(Math.min(height / TALL.height, width / 375), Math.min(width, 600) / TALL.width);
      const unit = wide ? Math.min(1.5, Math.max(0.5, Math.min(height / 900, width / 1440))) : natural;
      const wideScale = Math.min(Math.max(width / WIDE.width, height / WIDE.height), height / WIDE.height * 1.2);
      story.classList.toggle("wide", wide);
      const set = (element: HTMLElement, values: Record<string, number>) => { for (const [key, value] of Object.entries(values)) element.style.setProperty(`--${key}`, `${value.toFixed(2)}px`); };
      set(story, { u: unit, header, h: height, copy: WIDE.width * 0.52 * wideScale });

      for (const section of sections) {
        const page = section.dataset.page as RewindPage, textAt = TEXT_AT[page], art = section.querySelector<HTMLElement>(".rw-scene");
        if (!art) continue;
        const image = $<HTMLImageElement>("img", art), source = image.dataset[wide ? "wide" : "tall"]!;
        if (image.getAttribute("src") !== source) image.src = source;
        let scale = natural, x: number, y = 0;
        if (wide) {
          // The object stays on the left; the wall of the calendar has none and covers everything.
          scale = textAt ? wideScale : Math.max(width / WIDE.width, height / WIDE.height);
          x = textAt ? 0 : (width - WIDE.width * scale) / 2;
          y = (height - WIDE.height * scale) / 2;
        } else {
          const titleEnd = header + 35 * Math.min(1.2, Math.max(0.8, natural)) * 1.12;
          // Short screen: the scene goes below the title and shrinks as much, without pushing the text down.
          if (textAt && titleEnd > natural * OBJECT_TOP) {
            scale = Math.max((natural * textAt - titleEnd) / (textAt - OBJECT_TOP), Math.min(width, 600) / TALL.width);
            y = titleEnd - scale * OBJECT_TOP;
          }
          x = (width - TALL.width * scale) / 2;
        }
        const size = wide ? WIDE : TALL;
        Object.assign(art.style, { width: `${size.width}px`, height: `${size.height}px`, transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${scale.toFixed(4)})` });
        set(section, { unit: scale, drop: y, from: y + scale * (textAt ?? 0), left: x, right: Math.max(0, width - x - size.width * scale), end: y + size.height * scale });
        section.classList.toggle("dropped", y > 1);
        const cut = section.querySelector<SVGElement>(".rw-engraving"), cast = section.querySelector<SVGElement>(".rw-casting");
        if (cut) cut.style.transform = `matrix3d(${perspective(BAR_FACE[wide ? "wide" : "tall"], 400).map(v => +v.toFixed(8)).join(",")})`;
        if (cast) { const f = KETTLE_FACE[wide ? "wide" : "tall"]; cast.style.transform = `translate(${f.x}px, ${f.y}px) scale(${f.scale})`; }
      }

      // The calendar: six weeks take the same height as five, a little tighter.
      const grid = $(".rw-calendar", first), rows = Number(grid.dataset.rows);
      const room = wide ? Math.min(width * 0.44, 760) : Math.min(520, width) - 48;
      const row = wide ? Math.min(room / 7, (height - header - 90) / rows) : Math.min(room / 7 * 1.14, Math.max(unit * 44, (height - header - unit * 290 - 24) / rows));
      const side = Math.min(room / 7, row * 0.92);
      grid.style.width = `${wide ? Math.min(room, row * 1.12 * 7) : room}px`;
      set(grid, { row, side });

      for (const element of dialog.querySelectorAll<HTMLElement>("[data-fit]")) {
        element.style.fontSize = "";
        const wanted = element.scrollWidth, available = element.clientWidth;
        if (wanted > available && available > 0) element.style.fontSize = `${(parseFloat(getComputedStyle(element).fontSize) * available / wanted * 0.98).toFixed(2)}px`;
      }

      // Where the plate starts and where it hangs.
      month.style.transform = "";
      const home = $(".rw-home", first), title = month.getBoundingClientRect(), page = sheet.getBoundingClientRect(), slots = [...first.querySelectorAll<HTMLElement>(".rw-grid > span")];
      const slot = slots[d.trainingDays[0] - 1], target = at(slot), column = Math.round((target.x - at(slots[0]).x) / slot.offsetWidth) + (new Date(Date.parse(`${d.month}-01`)).getUTCDay() + 6) % 7;
      // The farther edge of the week, to have some way to roll.
      const turn = { x: target.x + ((column >= 3 ? 0 : 6) - column) * slot.offsetWidth, y: target.y };
      const rest = at(home), radius = home.offsetWidth / 2;
      const small = SMALL_TITLE / parseFloat(getComputedStyle(month).fontSize);
      const left = wide ? Math.round(48 * Math.max(1, unit)) : Math.max(24, (width - 520) / 2 + 24);
      spots = { rest, radius, turn, peg: target, pegRadius: side * 0.46, title: { x: left - (title.left - page.left), y: header - 24 - (title.top - page.top) - month.offsetHeight * small / 2, scale: small }, wide };
      rolling.style.width = rolling.style.height = `${home.offsetWidth}px`;
      headerYear.style.transform = `translate(${(left + textWidth(month) * small + 8).toFixed(1)}px, ${(header - 24).toFixed(1)}px) translateY(-50%)`;
      paint();
    };
    const textWidth = (element: HTMLElement) => { const range = document.createRange(); range.selectNodeContents(element); return range.getBoundingClientRect().width; };

    // ---------- the opening ----------
    const openingTime = () => {
      const t = index === 0 ? elapsed / 1000 : 0;
      // Animations turned off: the plate, then the calendar at once.
      return reduced.matches && t >= OPENING_ROLL ? OPENING_SECONDS : t;
    };
    const paintOpening = () => {
      const t = openingTime(), { rest, radius, turn, peg: target, pegRadius, title } = spots, done = t >= OPENING_HUNG;
      if (t >= 0.9) arrived = true;
      wall.style.opacity = String(smooth(span(t, OPENING_ROLL + 0.1, OPENING_ROLL + 0.9)));
      wall.setAttribute("aria-hidden", String(!done));
      const leaving = span(t, OPENING_ROLL, OPENING_ROLL + 0.35), rolled = arrived || reduced.matches ? 1 : 1 - (1 - span(t, 0, 0.9)) ** 3;
      daysText.style.opacity = String((1 - leaving) * rolled);
      daysText.style.visibility = leaving === 1 ? "hidden" : "";
      coverYear.style.opacity = String(1 - leaving);
      // On a wide screen the plate rolls over the name: it fades instead of crossing the plate.
      const moved = spots.wide ? (t >= OPENING_ROLL + 0.4 ? 1 : 0) : easeInOut(span(t, OPENING_ROLL, OPENING_ROLL + 0.9));
      month.style.opacity = String(!spots.wide ? 1 : moved ? span(t, OPENING_ROLL + 0.75, OPENING_ROLL + 0.95) : 1 - leaving);
      month.style.transform = `translate(${(title.x * moved).toFixed(2)}px, ${(title.y * moved).toFixed(2)}px) scale(${(1 - (1 - title.scale) * moved).toFixed(4)})`;
      headerYear.style.opacity = String(span(t, OPENING_ROLL + 0.75, OPENING_ROLL + 0.95));
      const away = (1 - rolled) * -(rest.x + radius);
      const pose = t < OPENING_ROLL ? { x: rest.x + away, y: rest.y, radius, degrees: away / radius * 180 / Math.PI } : platePose(t, rest, radius, turn, target, pegRadius);
      rolling.style.transform = `translate(${(pose.x - radius).toFixed(2)}px, ${(pose.y - radius).toFixed(2)}px) rotate(${pose.degrees.toFixed(2)}deg) scale(${(pose.radius / radius).toFixed(4)})`;
      // On arrival, the iron takes the colour of the training days.
      const turned = smooth(span(t, OPENING_HUNG - 0.4, OPENING_HUNG - 0.05));
      rolling.style.opacity = String(done ? 0 : 1 - turned);
      hung.forEach((day, i) => {
        const shown = i === 0 ? Math.max(turned, dayHung(t, 0, hung.length)) : dayHung(t, i, hung.length);
        day.style.opacity = String(shown);
        if (i === 0) day.style.transform = done ? "" : `translate(${(pose.x - target.x).toFixed(2)}px, ${(pose.y - target.y).toFixed(2)}px)`;
        else day.style.transform = `scale(${(1.5 - 0.5 * shown).toFixed(3)})`;
      });
      const shown = statsShown(t, hung.length);
      const count = $(".rw-count", wallBody);
      count.style.opacity = String(span(t, OPENING_ROLL + 0.55, OPENING_ROLL + 1.15));
      stats.style.opacity = String(shown);
      stats.style.transform = `translateY(${(7 * (1 - shown)).toFixed(1)}px)`;
    };
    const duration = () => index === 0 ? OPENING_SECONDS * 1000 : PAGE_MS;
    const paint = () => {
      paintOpening();
      fills.forEach((fill, i) => { fill.style.transform = `scaleX(${i < index || (i === index && index === last) ? 1 : i === index ? Math.min(elapsed / duration(), 1) : 0})`; });
    };

    // ---------- turning the pages ----------
    const drawPause = () => {
      const button = $("[data-pause]", dialog);
      button.innerHTML = icon(paused ? "play" : "pause");
      button.setAttribute("aria-label", paused ? tr("Reprendre le défilement") : tr("Mettre en pause"));
    };
    const show = (animate = true) => {
      elapsed = 0;
      track.style.transition = animate && !reduced.matches ? `transform ${TURN_MS}ms cubic-bezier(.4, 0, .2, 1)` : "none";
      track.style.transform = `translateX(${-index * 100}%)`;
      sections.forEach((section, i) => { section.classList.toggle("active", i === index); section.inert = i !== index; });
      // A blue lamp behind the plate; it goes out on the pages of figures.
      story.classList.toggle("lit", index === 0 || index === last);
      $<HTMLButtonElement>("[data-prev]", dialog).hidden = index === 0;
      $<HTMLButtonElement>("[data-next]", dialog).hidden = index === last;
      // The keyboard follows: the focus never stays on a page or a button that is gone.
      const focused = document.activeElement as HTMLElement | null;
      if (animate && (!focused || !story.contains(focused) || focused.hidden || focused.closest("[inert]"))) $("h2", sections[index]).focus({ preventScroll: true });
      status.textContent = tr("Page {0} sur {1}", index + 1, pages.length);
      paint();
    };
    // Recorded at once, not on the "close" event, which the browser fires a moment later (a reload could lose it).
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      onClosed();
    };
    const go = (next: number) => { if (next >= 0 && next <= last && next !== index) { index = next; show(); } };
    const turnPage = (back: boolean) => {
      // While the plate waits, a tap makes it roll; paused, the calendar is there at once.
      if (!back && index === 0 && elapsed < OPENING_ROLL * 1000) { elapsed = (paused ? OPENING_DONE : OPENING_ROLL) * 1000; paint(); }
      else go(index + (back ? -1 : 1));
    };
    const tick = (now: number) => {
      if (!paused && !holding && !document.hidden && index < last) {
        // A frame late by more than a quarter of a second (slow start) does not skip the animation.
        elapsed += Math.min(now - before, 250);
        if (elapsed >= duration()) go(index + 1); else paint();
      }
      before = now;
      frame = requestAnimationFrame(tick);
    };

    let press: { x: number; y: number; time: number } | null = null;
    track.addEventListener("pointerdown", e => {
      if (e.button !== 0 || (e.target as Element).closest("button")) return;
      holding = true;
      press = { x: e.clientX, y: e.clientY, time: performance.now() };
    });
    const release = (e: PointerEvent) => {
      holding = false;
      if (!press) return;
      const dx = e.clientX - press.x, dy = e.clientY - press.y, held = performance.now() - press.time;
      press = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(index + (dx < 0 ? 1 : -1));
      // A short press turns the page, a long one only paused it.
      else if (held < 260 && Math.hypot(dx, dy) < 12) turnPage(e.clientX - story.getBoundingClientRect().left < story.clientWidth * 0.3);
    };
    dialog.addEventListener("pointerup", release);
    dialog.addEventListener("pointercancel", () => { holding = false; press = null; });
    dialog.addEventListener("contextmenu", e => { if (holding) e.preventDefault(); });
    dialog.addEventListener("keydown", e => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      turnPage(e.key === "ArrowLeft");
    });
    $("[data-pause]", dialog).addEventListener("click", () => { paused = !paused; drawPause(); });
    $("[data-next]", dialog).addEventListener("click", () => turnPage(false));
    $("[data-prev]", dialog).addEventListener("click", () => turnPage(true));
    dialog.querySelectorAll("[data-finish]").forEach(button => button.addEventListener("click", () => { finish(); dialog.close(); }));
    dialog.addEventListener("close", finish);

    const observer = new ResizeObserver(layout);
    drawPause();
    show(false);
    observer.observe(story);
    frame = requestAnimationFrame(now => { before = now; tick(now); });
  });
}

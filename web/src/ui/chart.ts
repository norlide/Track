// The exercise charts (WorkoutPlot in WorkoutChartUi.kt): a value above, a monotone curve with a soft area, rounded
// axis ticks, and a point selected by tapping (or with the arrow keys) anywhere above it.
import { workoutChartScale, workoutChartTangents } from "../domain/chart.ts";
import { esc, num } from "./dom.ts";
import { tr } from "../i18n.ts";

export interface PlotOptions {
  values: number[];
  /** Labels under the curve, by point index (dates or repetitions). */
  labels: Map<number, string>;
  accent: string;
  seriesLabel: string;
  /** Line under the big value, for the shown point (null: nothing selected). */
  header: (selected: number | null) => string;
  /** Big value of the shown point, "72,5 kg". */
  valueLabel: (index: number) => string;
  /** Under the big value while nothing is selected, in place of the header: "+20,5 kg en 3 mois". */
  summary?: { text: string; tone: "up" | "down" | "" };
  /** Point shown while nothing is selected (the last one by default). */
  defaultIndex?: number;
  onSelect?: (index: number | null) => void;
}

const HEIGHT = 168; // on phones; larger screens set --plot-h (styles.css)
const RIGHT = 12, TOP = 12, BOTTOM = 30;
const LABEL_CHAR = 6.6; // average width of a 12px label character, to keep labels apart without measuring
const SURFACE = "#18181b";

const heightOf = (host: HTMLElement) => parseInt(getComputedStyle(host).getPropertyValue("--plot-h")) || HEIGHT;

/** Draws the curve into `host`, its value into `head`, and keeps it sized to the host's width (and to the screen's --plot-h); returns a function that stops it. */
export function mountPlot(host: HTMLElement, head: HTMLElement, options: PlotOptions): () => void {
  let selected: number | null = null;
  const draw = () => {
    const hadFocus = host.contains(document.activeElement);
    head.innerHTML = plotHead(options, selected);
    host.innerHTML = plotHtml(options, selected, Math.max(260, Math.round(host.clientWidth) || 340), heightOf(host));
    if (hadFocus) host.querySelector<SVGElement>("svg")?.focus();
  };
  const select = (index: number | null) => {
    if (index === selected) { if (index != null) options.onSelect?.(index); return; }
    selected = index;
    draw();
    options.onSelect?.(index);
  };
  // The point under a tap, with the curve drawn now: a redraw between press and release (the chart fits its width
  // once laid out) replaces the curve, and the browser then fires no click at all. The tap is read from the press
  // and the release on the host; click stays for screen readers and other clicks without a pointer.
  const pick = (clientX: number, clientY: number) => {
    const svg = host.querySelector<SVGElement>("svg");
    if (!svg) return;
    const box = svg.getBoundingClientRect(), width = Number(svg.dataset.width), height = Number(svg.dataset.height);
    if (clientX < box.left || clientX > box.right || clientY < box.top || clientY > box.bottom) return;
    const x = (clientX - box.left) * width / box.width, y = (clientY - box.top) * height / box.height;
    const positions = JSON.parse(svg.dataset.x!) as number[];
    const left = Number(svg.dataset.left);
    const inPlot = x >= left - 12 && x <= width - RIGHT + 12 && y >= TOP - 12 && y <= height - BOTTOM;
    // Nearest point by horizontal position, so small markers remain easy to reach.
    select(inPlot ? positions.reduce((best, p, i) => Math.abs(p - x) < Math.abs(positions[best] - x) ? i : best, 0) : null);
  };
  let press: { id: number; x: number; y: number } | null = null, tappedAt = -Infinity;
  host.addEventListener("pointerdown", event => {
    press = event.button === 0 && (event.target as Element).closest("svg") ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
  });
  host.addEventListener("pointercancel", () => { press = null; });
  host.addEventListener("pointerup", event => {
    const p = press;
    press = null;
    // A drag (scrolling the page on a phone) is not a tap.
    if (!p || p.id !== event.pointerId || Math.hypot(event.clientX - p.x, event.clientY - p.y) > 10) return;
    tappedAt = event.timeStamp;
    pick(event.clientX, event.clientY);
  });
  host.addEventListener("click", event => {
    if (event.timeStamp - tappedAt < 1000 || !(event.target as Element).closest("svg")) return;
    pick(event.clientX, event.clientY);
  });
  host.addEventListener("keydown", event => {
    if (!(event.target as Element).closest("svg")) return;
    const last = options.values.length - 1, current = selected ?? options.defaultIndex ?? last;
    const next = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: last }[event.key];
    if (next != null) { event.preventDefault(); selected = Math.min(last, Math.max(0, next)); draw(); }
    else if (event.key === "Enter" && selected != null) options.onSelect?.(selected);
    else if (event.key === "Escape" && selected != null) { selected = null; draw(); }
  });
  draw();
  const observer = new ResizeObserver(() => {
    const svg = host.querySelector<SVGElement>("svg");
    if (svg && Math.abs(Number(svg.dataset.width) - host.clientWidth) > 1) draw();
  });
  observer.observe(host);
  // The height follows the window, whose resize can leave the host's width as it was.
  const resized = () => { if (Number(host.querySelector<SVGElement>("svg")?.dataset.height) !== heightOf(host)) draw(); };
  addEventListener("resize", resized);
  return () => { observer.disconnect(); removeEventListener("resize", resized); };
}

function plotHead(o: PlotOptions, selected: number | null) {
  const value = o.valueLabel(selected ?? o.defaultIndex ?? o.values.length - 1);
  return `<b class="plot-value">${esc(value)}</b>${selected == null && o.summary
    ? `<span class="plot-sub ${o.summary.tone}">${esc(o.summary.text)}</span>` : `<span class="plot-sub">${esc(o.header(selected))}</span>`}`;
}

function plotHtml(o: PlotOptions, selected: number | null, width: number, height = HEIGHT): string {
  const { values, accent } = o;
  if (!values.length) return "";
  const scale = workoutChartScale(values), range = scale.maximum - scale.minimum;
  const tangents = workoutChartTangents(values);
  const axisLabels = scale.ticks.toReversed().map(t => num(t));
  const left = Math.max(34, Math.max(...axisLabels.map(l => l.length * LABEL_CHAR)) + 14);
  const bottom = height - BOTTOM, plotWidth = Math.max(0, width - left - RIGHT), plotHeight = bottom - TOP;
  const points = values.map((v, i) => ({
    x: left + (values.length === 1 ? 0.5 : i / (values.length - 1)) * plotWidth,
    y: TOP + (1 - (v - scale.minimum) / range) * plotHeight,
  }));
  const f = (n: number) => n.toFixed(1);
  const valueToY = plotHeight / range / 3;
  let line = `M${f(points[0].x)},${f(points[0].y)}`;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], control = (b.x - a.x) / 3;
    line += `C${f(a.x + control)},${f(a.y - tangents[i - 1] * valueToY)} ${f(b.x - control)},${f(b.y + tangents[i] * valueToY)} ${f(b.x)},${f(b.y)}`;
  }
  const marker = selected ?? o.defaultIndex ?? values.length - 1;
  const shown = points[marker];
  const grid = axisLabels.map((label, i) => {
    const y = TOP + plotHeight * i / (axisLabels.length - 1);
    return `<line x1="${f(left)}" x2="${width}" y1="${f(y)}" y2="${f(y)}" stroke="#fff" stroke-opacity=".07"/><text x="0" y="${f(y + 4)}">${esc(label)}</text>`;
  }).join("");
  let previousEnd = -Infinity;
  const xLabels = [...o.labels].sort((a, b) => a[0] - b[0]).map(([index, label]) => {
    const p = points[index];
    if (!p) return "";
    const w = label.length * LABEL_CHAR, x = Math.min(Math.max(0, p.x - w / 2), Math.max(0, width - w));
    if (x < previousEnd + 8) return "";
    previousEnd = x + w;
    return `<text x="${f(x)}" y="${height - 8}">${esc(label)}</text>`;
  }).join("");
  const dots = points.length <= 12 ? points.map((p, i) => i === marker ? "" :
    `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="3.5" fill="${SURFACE}"/><circle cx="${f(p.x)}" cy="${f(p.y)}" r="2" fill="${accent}" fill-opacity=".8"/>`).join("") : "";
  const value = o.valueLabel(marker);
  const id = `g${Math.random().toString(36).slice(2, 8)}`;
  return `<svg class="plot" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" tabindex="0" role="img"
      aria-label="${esc(tr("{0}, {1}, {2}. {3} points. Flèches gauche et droite pour parcourir.", o.seriesLabel, o.header(selected), value, values.length))}"
      data-width="${width}" data-height="${height}" data-left="${f(left)}" data-x="${esc(JSON.stringify(points.map(p => Math.round(p.x))))}">
      <defs><linearGradient id="${id}" x1="0" x2="0" y1="${TOP}" y2="${bottom}" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="${accent}" stop-opacity=".32"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></linearGradient></defs>
      ${grid}
      ${points.length > 1 ? `<path d="${line}L${f(points.at(-1)!.x)},${f(bottom)}L${f(points[0].x)},${f(bottom)}Z" fill="url(#${id})"/>
        <path d="${line}" fill="none" stroke="${accent}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
      ${shown ? `<line x1="${f(shown.x)}" x2="${f(shown.x)}" y1="${f(shown.y)}" y2="${f(bottom)}" stroke="${accent}" stroke-opacity=".3" stroke-dasharray="3 5"/>` : ""}
      ${dots}
      ${shown ? `<circle cx="${f(shown.x)}" cy="${f(shown.y)}" r="9" fill="${accent}" fill-opacity=".2"/><circle cx="${f(shown.x)}" cy="${f(shown.y)}" r="4.5" fill="#fafafa"/>` : ""}
      ${xLabels}
    </svg>`;
}

// What the monthly rewind shows and when (MonthlyRewindStory.kt, MonthlyRewindOpening.kt, MonthlyRewindArt.kt), without
// the drawing: the pages, the opening where the month's plate rolls onto the calendar, the perspective of the engraving.
import type { MonthlyRewind } from "./rewind.ts";

export type RewindPage = "cover" | "records" | "volume" | "recap";
/** A page without data is skipped. The phone's steps page needs its pedometer. */
export const rewindPages = (d: MonthlyRewind): RewindPage[] =>
  ["cover", ...(d.records.length ? ["records" as const] : []), ...(d.volumeKg > 0 ? ["volume" as const] : []), "recap"];

/** Plates on each side of the bar of a month's icon: one per four training days, five at most. */
export const tilePlates = (days: number) => days <= 0 ? 0 : Math.min(5, Math.floor((days + 3) / 4));

// The opening, in seconds: the plate is read, shrinks while rolling to the edge, comes back along the week and hangs on
// the peg of the first training day. The other days follow.
export const OPENING_SECONDS = 11;
export const OPENING_ROLL = 2.3;
const SHRUNK = OPENING_ROLL + 0.95;
export const OPENING_HUNG = OPENING_ROLL + 2;
/** Everything is in place, even with 31 training days. */
export const OPENING_DONE = 6.2;

export const span = (t: number, from: number, to: number) => Math.min(1, Math.max(0, (t - from) / (to - from)));
export const smooth = (p: number) => p * p * (3 - 2 * p);
export const easeInOut = (p: number) => p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2;
const mix = (a: number, b: number, p: number) => a + (b - a) * p;

/** Time between the first and the last day hung: bounded, so that a busy month does not drag on. */
const hangTime = (count: number) => Math.min(1.1, Math.max(0, 0.11 * (count - 1)));
/** The `index`-th of `count` training days: 0 = not there yet, 1 = hung. The first one is the big plate itself. */
export function dayHung(t: number, index: number, count: number) {
  if (index === 0) return t >= OPENING_HUNG ? 1 : 0;
  const start = OPENING_HUNG + 0.12 + hangTime(count) * index / (count - 1);
  return 1 - (1 - span(t, start, start + 0.42)) ** 3;
}
export const statsShown = (t: number, count: number) => {
  const start = OPENING_HUNG + 0.15 + hangTime(count);
  return smooth(span(t, start, start + 0.5));
};

export interface Point { x: number; y: number }
/** The plate between its first place and the peg, by way of `turn`. It rolls without slipping, even while shrinking. */
export function platePose(t: number, rest: Point, restRadius: number, turn: Point, peg: Point, pegRadius: number) {
  const p = easeInOut(span(t, OPENING_ROLL, SHRUNK)), q = easeInOut(span(t, SHRUNK, OPENING_HUNG));
  const radius = mix(restRadius, pegRadius, p);
  // Sum of dx / radius, the radius changing at the same pace as the position.
  const shrinking = Math.abs(pegRadius - restRadius) < 1e-6 ? (turn.x - rest.x) * p / restRadius
    : (turn.x - rest.x) / (pegRadius - restRadius) * Math.log(radius / restRadius);
  const angle = shrinking + (peg.x - turn.x) * q / pegRadius;
  const [a, b, k] = q > 0 ? [turn, peg, q] : [rest, turn, p];
  return { x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), radius, degrees: angle * 180 / Math.PI };
}

/** Homography from a `size` × `size` square to four corners (clockwise from the top left), as a CSS matrix3d. */
export function perspective(corners: Point[], size: number): number[] {
  const rows: number[][] = [];
  [[0, 0], [size, 0], [size, size], [0, size]].forEach(([x, y], i) => {
    const { x: u, y: v } = corners[i];
    rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  });
  // Gauss-Jordan with partial pivoting.
  for (let c = 0; c < 8; c++) {
    let pivot = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(rows[r][c]) > Math.abs(rows[pivot][c])) pivot = r;
    [rows[c], rows[pivot]] = [rows[pivot], rows[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = rows[r][c] / rows[c][c];
      for (let k = c; k < 9; k++) rows[r][k] -= f * rows[c][k];
    }
  }
  const h = rows.map((row, i) => row[8] / row[i]);
  return [h[0], h[3], 0, h[6], h[1], h[4], 0, h[7], 0, 0, 1, 0, h[2], h[5], 0, 1];
}

// Ported from the tests of the rewind's story and opening on the phone, plus the perspective of the engraving.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { MonthlyRewind } from "./rewind.ts";
import { dayHung, OPENING_DONE, OPENING_HUNG, OPENING_ROLL, perspective, platePose, rewindPages, statsShown, tilePlates } from "./rewindStory.ts";

const near = (actual: number, expected: number, delta = 1e-6) => assert.ok(Math.abs(actual - expected) < delta, `${actual} ≠ ${expected}`);
const data = (over: Partial<MonthlyRewind>) => ({ records: [], volumeKg: 0, ...over }) as unknown as MonthlyRewind;

test("a page without data is skipped", () => {
  assert.deepEqual(rewindPages(data({})), ["cover", "recap"]);
  assert.deepEqual(rewindPages(data({ volumeKg: 10 })), ["cover", "volume", "recap"]);
  assert.deepEqual(rewindPages(data({ volumeKg: 10, records: [{} as never] })), ["cover", "records", "volume", "recap"]);
});

test("one plate per four training days, five at most", () => {
  assert.deepEqual([0, 1, 4, 5, 8, 9, 13, 17, 31].map(tilePlates), [0, 1, 1, 2, 2, 3, 4, 5, 5]);
});

test("the plate leaves its place, reaches the edge and lands exactly on the peg", () => {
  const rest = { x: 200, y: 400 }, turn = { x: 340, y: 300 }, peg = { x: 60, y: 300 };
  const at = (t: number) => platePose(t, rest, 160, turn, peg, 20);
  const start = at(0);
  near(start.x, rest.x); near(start.y, rest.y); near(start.radius, 160); near(start.degrees, 0);
  const landed = at(OPENING_HUNG);
  near(landed.x, peg.x); near(landed.y, peg.y); near(landed.radius, 20);
  // Rolling without slipping: a small step to the right turns it clockwise by dx / radius.
  const a = at(OPENING_ROLL + 0.4), b = at(OPENING_ROLL + 0.401);
  near((b.degrees - a.degrees) * Math.PI / 180, (b.x - a.x) / a.radius, 1e-3);
});

test("the days are hung one after the other and all in place in time", () => {
  for (const count of [1, 4, 17, 31]) {
    assert.equal(dayHung(OPENING_HUNG - 0.01, 0, count), 0);
    for (let i = 0; i < count; i++) near(dayHung(OPENING_DONE, i, count), 1);
    near(statsShown(OPENING_DONE, count), 1);
  }
  assert.ok(dayHung(OPENING_HUNG + 0.6, 3, 17) > dayHung(OPENING_HUNG + 0.6, 6, 17));
});

test("the engraving's square lands on the corners of the plate", () => {
  const corners = [{ x: 85.1, y: 151.7 }, { x: 450, y: 163.8 }, { x: 442.5, y: 541.7 }, { x: 94, y: 589.9 }];
  const m = perspective(corners, 400);
  [[0, 0], [400, 0], [400, 400], [0, 400]].forEach(([x, y], i) => {
    const w = m[3] * x + m[7] * y + m[15];
    near((m[0] * x + m[4] * y + m[12]) / w, corners[i].x, 1e-6);
    near((m[1] * x + m[5] * y + m[13]) / w, corners[i].y, 1e-6);
  });
});

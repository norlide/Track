import assert from "node:assert/strict";
import { test } from "node:test";
import { workoutSessions } from "./history.ts";
import type { Exercise, WorkoutRecord } from "./model.ts";

const bench: Exercise = { id: 1, name: "Développé couché", category: "Pecs", isBodyweight: false, bodyweightKg: 0 };
let id = 0;
const set = (day: string, weight: number, reps: number, exerciseId = 1): WorkoutRecord =>
  ({ id: ++id, exerciseId, date: Date.parse(`2026-12-${day}T10:00:00Z`) + id * 60_000, weight, reps, bodyweightKg: 0, note: null, rir: null, rpe: null });

test("sessions: best set, change since the session before, records", () => {
  const records = [set("01", 60, 10), set("01", 60, 8), set("03", 57, 10), set("05", 66, 10), set("05", 50, 5), set("05", 66, 10), set("05", 200, 10, 2)];
  const sessions = workoutSessions(bench, records.toReversed(), "UTC");
  assert.deepEqual(sessions.map(s => [s.day, s.sets.length, s.best.weight, s.change, s.record]), [
    ["2026-12-05", 3, 66, 16, true], ["2026-12-03", 1, 57, -5, false], ["2026-12-01", 2, 60, null, false]]);
  // In the order they were done; on a tie, the first one is the best.
  assert.deepEqual(sessions[0].sets.map(r => r.weight), [66, 50, 66]);
  assert.equal(sessions[0].best, sessions[0].sets[0]);
});

test("sessions: an equalled record is not a new one, and nothing is not a session", () => {
  const sessions = workoutSessions(bench, [set("01", 60, 10), set("02", 60, 10)], "UTC");
  assert.deepEqual(sessions.map(s => [s.change, s.record]), [[0, false], [null, false]]);
  assert.deepEqual(workoutSessions(bench, []), []);
});

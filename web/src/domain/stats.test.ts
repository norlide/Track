import assert from "node:assert/strict";
import { test } from "node:test";
import type { Exercise, Goal, WorkoutRecord } from "./model.ts";
import { goalProgress, periodTotals, recordCurve, recordSteps, setVolume, weekStart, weeklyTotals } from "./stats.ts";

const bench: Exercise = { id: 1, name: "Développé couché", category: "Pecs", isBodyweight: false, bodyweightKg: 0 };
const pull: Exercise = { id: 2, name: "Tractions", category: "Dos", isBodyweight: true, bodyweightKg: 0 };
const set = (over: Partial<WorkoutRecord>): WorkoutRecord =>
  ({ id: 1, exerciseId: 1, date: 0, weight: 100, reps: 5, bodyweightKg: 0, note: null, rir: null, rpe: null, ...over });
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).getTime(); // December 2026: the 21st is a Monday

test("volume: body mass counts, an assistance never makes it negative", () => {
  assert.equal(setVolume(bench, set({})), 500);
  assert.equal(setVolume(pull, set({ exerciseId: 2, weight: 10, bodyweightKg: 80, reps: 10 })), 900);
  assert.equal(setVolume(pull, set({ exerciseId: 2, weight: -20, bodyweightKg: 0, reps: 10 })), 0);
});

test("totals of a period: one session a day, sets of deleted exercises left out", () => {
  const records = [set({ date: at(1) }), set({ date: at(1, 18) }), set({ date: at(3) }), set({ date: at(4), exerciseId: 99 }), set({ date: at(9) })];
  assert.deepEqual(periodTotals([bench], records, at(1, 0), at(9, 0)), { sessions: 2, sets: 3, volumeKg: 1500 });
});

test("weeks start on Monday, the current one last, empty ones kept", () => {
  assert.equal(weekStart(at(27, 23)), at(21, 0));
  assert.equal(weekStart(at(21, 0)), at(21, 0));
  const weeks = weeklyTotals([bench], [set({ date: at(20) }), set({ date: at(21) }), set({ date: at(23) })], 3, at(24));
  assert.deepEqual(weeks.map(w => [w.start, w.sessions]), [[at(7, 0), 0], [at(14, 0), 1], [at(21, 0), 2]]);
});

test("record curve: evenly spaced, read between the days it was beaten, flat after the last", () => {
  const steps = [{ date: 0, value: 100 }, { date: 40, value: 110 }, { date: 60, value: 130 }];
  assert.deepEqual(recordCurve(steps, 100, 6), [100, 105, 110, 130, 130, 130]);
  assert.deepEqual(recordCurve(steps.slice(0, 1), 100), []);
});

test("goal: best performance against the one asked for", () => {
  const goal: Goal = { id: "g", name: "", targetWeight: 120, targetReps: 1, isCompleted: false, linkedExerciseId: 1, autoValidate: false, exactMatch: false };
  assert.deepEqual(goalProgress(goal, bench, [set({ weight: 60, reps: 1 }), set({ weight: 90, reps: 1 })]), { best: 90, target: 120, fraction: 0.75 });
  assert.equal(goalProgress(goal, bench, [set({ weight: 200, reps: 1 })])!.fraction, 1);
  assert.equal(goalProgress(goal, bench, []), null);
  assert.equal(goalProgress(goal, undefined, [set({})]), null);
});

test("steps of a record: only the days that beat the earlier ones, whatever the order of the sets", () => {
  const one = (day: number, weight: number, hour = 12) => set({ date: at(day, hour), weight, reps: 1 });
  const steps = recordSteps(bench, [one(9, 95), one(1, 80), one(3, 90), one(3, 70, 18), one(5, 90), one(7, 85), set({ date: at(8), exerciseId: 2, weight: 300 })]);
  assert.deepEqual(steps.map(s => [s.date, s.value]), [[at(1), 80], [at(3), 90], [at(9), 95]]);
  assert.deepEqual(recordSteps(pull, []), []);
});

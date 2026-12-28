// Public share card data (LiftShareData.kt): deliberately excludes body mass, estimated 1RM and private notes.
import type { Exercise, WorkoutRecord } from "./model.ts";
import { LOCALE, plural, tr } from "../i18n.ts";

export interface LiftShareData {
  exerciseName: string;
  category: string;
  /** "100 kg", or for a bodyweight exercise only the added or assisted load: "PDC + 10 kg", "PDC − 5 kg", "PDC". */
  load: string;
  repetitions: string;
  date: number;
  isPersonalRecord: boolean;
}

const number = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 });

export function liftShareData(exercise: Exercise, record: WorkoutRecord, isPersonalRecord: boolean): LiftShareData {
  const weight = number.format(exercise.isBodyweight ? Math.abs(record.weight) : record.weight);
  const load = !exercise.isBodyweight ? `${weight} kg`
    : record.weight > 0 ? tr("PDC + {0} kg", weight)
    : record.weight < 0 ? tr("PDC − {0} kg", weight)
    : tr("PDC");
  return {
    exerciseName: exercise.name,
    category: exercise.category,
    load,
    repetitions: plural(record.reps, "{0} répétition", "{0} répétitions"),
    date: record.date,
    isPersonalRecord,
  };
}

/** File name offered when saving the card, as on Android. */
export const liftShareFileName = (data: LiftShareData) => `Track-lift-${data.date}.jpg`;

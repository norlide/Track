// Deleting an exercise deletes all its sets, on every synced device: the dialog says how many, and a long history
// asks for the exercise's name (deleteExerciseDialog, ui/dialogs.ts).

import { LOCALE, tr } from "../i18n.ts";
/** Above this number of sets, the name has to be typed. */
export const MAX_SETS_WITHOUT_NAME = 30;

export const needsNameToDelete = (sets: number) => sets > MAX_SETS_WITHOUT_NAME;

/** What is about to be lost: "Squat : 214 séries seront supprimées définitivement." */
export function deletionLoss(name: string, sets: number): string {
  if (sets === 0) return tr("{0} : aucune série enregistrée, aucun historique ne sera perdu.", name);
  return sets === 1 ? tr("{0} : 1 série sera supprimée définitivement.", name)
    : tr("{0} : {1} séries seront supprimées définitivement.", name, sets.toLocaleString(LOCALE));
}

/** Case, accents, extra spaces and the curly apostrophe of phone keyboards do not matter. */
const comparable = (text: string) =>
  text.normalize("NFD").replace(/\p{M}+/gu, "").replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();

export const isTypedName = (typed: string, name: string) => comparable(typed) === comparable(name);

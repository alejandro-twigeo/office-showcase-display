/**
 * This or That: catch questions that hand you the answer, e.g. "Which came first?" with
 * "Moon landing (1969)" vs "Woodstock (1969)", or a year in the question itself.
 * Same rules as supabase/functions/generate-thisorthat (keep the two in step).
 */

export interface ThisOrThatQuestion {
  prompt: string;
  a: string;
  b: string;
  correct: "a" | "b";
  category: string;
}

/** A year, a century or an era: "1889", "19th century", "300 BC" */
const DATE_HINT = /\b(1\d{3}|20\d{2})s?\b|\b\d{1,2}(st|nd|rd|th)[\s-]+century\b|\b\d+\s*(BC|BCE|AD|CE)\b/i;
/** A figure with a unit: "8,848 m", "12 million", "45%", "300 km/h" */
const FIGURE_HINT =
  /\d[\d,.\s]*\s*(%|km\/h|mph|°|(km|mi|m|cm|mm|kg|g|lbs?|tons?|tonnes?|million|billion|thousand|years?|yrs|people|inhabitants|metres|meters|feet|ft|miles|calories|kcal|species|episodes|copies|votes|points|goals)\b)/i;

/** Take out hints in brackets that contain a number: "Eiffel Tower (1889)" → "Eiffel Tower" */
export function tidyOption(option: string): string {
  return String(option ?? "")
    .replace(/\s*[([{][^)\]}]*\d[^)\]}]*[)\]}]/g, "")
    .replace(/\s*[,–—-]\s*(in |from |since |built |founded |released )?(1\d{3}|20\d{2})s?\s*$/i, "")
    .trim();
}

/** True when the question or its options give the answer away (or the question is broken) */
export function givesAnswerAway(q: ThisOrThatQuestion): boolean {
  const prompt = String(q.prompt ?? "");
  const a = String(q.a ?? "");
  const b = String(q.b ?? "");
  if (!prompt || !a || !b || (q.correct !== "a" && q.correct !== "b")) return true;
  if (a.toLowerCase() === b.toLowerCase()) return true;
  if ([prompt, a, b].some((t) => DATE_HINT.test(t))) return true;
  if ([a, b].some((t) => FIGURE_HINT.test(t))) return true;
  // The question names the right answer but not the other one
  const p = prompt.toLowerCase();
  const right = (q.correct === "a" ? a : b).toLowerCase();
  const wrong = (q.correct === "a" ? b : a).toLowerCase();
  if (p.includes(right) && !p.includes(wrong)) return true;
  return false;
}

/** Tidy each question's options, then keep only the ones that don't give the answer away */
export function fairQuestions<T extends ThisOrThatQuestion>(questions: T[]): T[] {
  return (questions ?? [])
    .map((q) => ({ ...q, a: tidyOption(q.a), b: tidyOption(q.b) }))
    .filter((q) => !givesAnswerAway(q));
}

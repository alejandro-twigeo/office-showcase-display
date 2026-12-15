const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/** True only for readable dates from the last three days, allowing one day ahead for time zones. */
export function isFreshNews(date: unknown): boolean {
  if (
    date === null ||
    date === undefined ||
    (typeof date !== "string" && typeof date !== "number" && !(date instanceof Date)) ||
    (typeof date === "string" && date.trim() === "")
  ) {
    return false;
  }

  const timestamp = date instanceof Date ? date.getTime() : new Date(date).getTime();
  if (!Number.isFinite(timestamp)) return false;

  const age = Date.now() - timestamp;
  return age <= THREE_DAYS_MS && age >= -ONE_DAY_MS;
}

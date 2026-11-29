/** Small calendar helpers on local "YYYY-MM-DD" strings (no time zones involved). */
const pad = (n: number) => String(n).padStart(2, "0");

export function todayLocal(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(y!, m! - 1, d! + days);
  return todayLocal(dt);
}

export function isYmd(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(y!, m! - 1, d!);
  return dt.getFullYear() === y && dt.getMonth() === m! - 1 && dt.getDate() === d;
}

/** A task deadline must be today or later; anything missing, invalid or past becomes today + `fallbackDays`. */
export function futureDueDate(due: unknown, today: string = todayLocal(), fallbackDays = 7): { due_date: string; adjusted: boolean } {
  if (isYmd(due) && due >= today) return { due_date: due, adjusted: false };
  return { due_date: addDays(today, fallbackDays), adjusted: due !== null && due !== undefined && due !== "" };
}

/** Ask the embedded analyst a question from anywhere in the app (opens the panel and fills the box). */
export const ASK_ANALYST_EVENT = "growth-center:ask-analyst";
export function askAnalyst(question: string) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(ASK_ANALYST_EVENT, { detail: question }));
}

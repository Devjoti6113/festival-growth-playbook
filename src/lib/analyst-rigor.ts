import type { Fact } from "./analyst-brief";

/**
 * The analyst's evidence check. Runs in the browser on every drafted answer, in code, before the
 * answer is shown:
 *   1. every figure in the text must be traceable to the workspace snapshot, a lookup result, a
 *      calculation, a number the user supplied, or be stated as an assumption;
 *   2. when the question is about all campaigns, every campaign must be accounted for.
 * A draft that fails goes back to the model once with the exact gaps; whatever still cannot be
 * traced is shown to the user as unverified. Nothing here depends on the model's own judgement.
 */
export type FigureKind = "money" | "percent" | "multiple" | "count";
export type Figure = {
  /** As written in the answer, e.g. "₹2.74 lakh". */
  raw: string;
  /** Number as written (2.74), before the unit word is applied. */
  value: number;
  decimals: number;
  kind: FigureKind;
  /** 100000 for lakh, 1000 for k … */
  scale: number;
  /** Written with "about", "~", "over" …: matched with a wider tolerance. */
  approx: boolean;
  line: number;
  sentence: string;
};
export type FigureStatus = "data" | "calculated" | "given" | "assumption" | "untraced";
export type CheckedFigure = Figure & { status: FigureStatus };
/** What a piece of evidence measures; "any" = a lookup value whose unit is not known. */
export type EvidenceUnit = "money" | "count" | "share" | "multiple" | "any";
export type EvidenceValue = { v: number; u: EvidenceUnit };
export type Evidence = {
  /** Snapshot facts, lookup results and app-written change notes. */
  data: EvidenceValue[];
  /** Results returned by the calculate tool. */
  calculated: number[];
  /** Numbers the user typed (their own what-ifs). */
  given: number[];
};
export type AnswerAudit = {
  /** Figures examined (trivial ones such as list numbers, dates and years are not figures). */
  checked: number;
  data: number;
  calculated: number;
  given: number;
  /** Figures not in the data but stated as assumptions, benchmarks or what-ifs. */
  assumptions: string[];
  /** Figures that could not be traced anywhere. */
  untraced: string[];
  /** Campaigns left out of an answer to a question about all campaigns. */
  missing: string[];
  /** True when the first draft failed and the analyst was sent back to correct it. */
  revised?: boolean;
};

const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DAY = "(?:[12]?\\d|3[01])(?:st|nd|rd|th)?";
/** Same length, same line breaks: positions and line numbers stay valid after masking. */
const blank = (m: string) => m.replace(/[^\n]/g, " ");

/** Blanks out digits that are not quantities: dates, times, ids, list numbers, labels. Keeps positions. */
function maskNonQuantities(text: string): string {
  return text
    .replace(/\bhttps?:\/\/\S+/g, blank)
    .replace(/\b\d{4}-\d{2}-\d{2}(?:T[\d:.]+)?\b/g, blank)
    .replace(new RegExp(`\\b${DAY}(?:\\s*(?:[–-]|to|and|&)\\s*${DAY})?\\s+${MONTH}\\b\\.?(?:,?\\s+\\d{4}\\b)?`, "gi"), blank)
    .replace(new RegExp(`\\b${MONTH}\\.?\\s+${DAY}(?:\\s*(?:[–-]|to|and|&)\\s*${DAY})?\\b(?:,?\\s+\\d{4}\\b)?`, "gi"), blank)
    .replace(new RegExp(`\\b${MONTH}\\.?,?\\s+\\d{4}\\b`, "gi"), blank)
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, blank)
    .replace(/\b\d+(?:st|nd|rd|th)\b(?:\s+centur(?:y|ies))?/gi, blank)
    .replace(/\b\d+\s*(?:BCE|BC|CE|AD)\b/g, blank)
    .replace(/\b[A-Za-z]+[-_]?\d+\b/g, blank)
    .replace(/^[ \t]*(?:[-*+>][ \t]+)?\d+[.)][ \t]/gm, blank)
    .replace(/\b(?:50\/50|24\/7|80\/20)\b/g, blank)
    .replace(/\b(?:day|step|option|phase|week|slide|wave|tier|round|version|scenario|bet|idea|stage|point|rule|part|test|priority)s?\s+\d+\b/gi, blank)
    .replace(/#\d+\b/g, blank);
}

const NUMBER = /(₹|Rs\.?\s?|INR\s?)?([+\-−–]\s?)?(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d+)?(?:(%|×|x\b|k\b|K\b|L\b|cr\b|pp\b)|\s?(percentage points?|percent\b|pts?\b|lakhs?\b|lacs?\b|crores?\b|times\b))?/g;
const APPROX = /(?:~|≈|\b(?:about|around|roughly|approximately|approx\.?|nearly|almost|close to|some|circa|just over|just under|over|under|more than|less than|fewer than|at least|at most|up to|above|below|north of|upwards of|only about))\s*(?:₹|Rs\.?\s?|INR\s?)?$/i;

const SCALE: Record<string, number> = { k: 1e3, l: 1e5, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, cr: 1e7, crore: 1e7, crores: 1e7 };

function sentenceAround(line: string, at: number): string {
  let start = 0;
  let end = line.length;
  const breaks = /[.!?;](?=\s)|\s[—–]\s|\|/g;
  for (let m = breaks.exec(line); m; m = breaks.exec(line)) {
    // The period in an example marker is not a sentence boundary: keep its scope on the amount.
    if (m[0] === "." && /\b(?:e\.g|i\.e)$/i.test(line.slice(0, m.index))) continue;
    if (m.index < at) start = m.index + m[0].length;
    else { end = m.index; break; }
  }
  return line.slice(start, end);
}

/**
 * Every quantity written in a piece of text. With `everything`, trivial numbers (small counts,
 * years, 0% and 100%) are kept too: that is used to read evidence, not to judge an answer.
 */
export function extractFigures(text: string, everything = false): Figure[] {
  const out: Figure[] = [];
  const original = text.split("\n");
  maskNonQuantities(text).split("\n").forEach((line, lineNo) => {
    NUMBER.lastIndex = 0;
    for (let m = NUMBER.exec(line); m; m = NUMBER.exec(line)) {
      const [raw, currency, , digits, fraction, tight, loose] = m;
      // A bare number glued to a preceding letter or digit is part of a word or id, not a quantity.
      // (A signed one is the second half of a range such as 3,000–5,000 and is kept.)
      const before = line[m.index - 1] ?? " ";
      if (!currency && !m[2] && /[A-Za-z0-9_.,]/.test(before)) continue;
      const unit = (tight ?? loose ?? "").toLowerCase();
      const value = Number(`${(digits ?? "").replace(/,/g, "")}${fraction ?? ""}`);
      if (!Number.isFinite(value)) continue;
      const decimals = fraction ? fraction.length - 1 : 0;
      const scale = SCALE[unit] ?? 1;
      const kind: FigureKind = unit === "%" || unit.startsWith("percent") || unit.startsWith("pt") || unit === "pp" ? "percent"
        : unit === "×" || unit === "x" || unit === "times" ? "multiple"
          : currency || scale > 1 ? "money" : "count";
      if (!everything) {
        const plain = kind === "count" && decimals === 0;
        if (plain && value <= 12) continue; // list sizes, ordinals, "top 3"
        if (plain && !digits?.includes(",") && value >= 2015 && value <= 2035) continue; // years
        if (kind === "percent" && (value === 0 || value === 100) && decimals === 0) continue;
      }
      const lead = line.slice(Math.max(0, m.index - 24), m.index);
      out.push({ raw: raw.trim(), value, decimals, kind, scale, approx: APPROX.test(lead), line: lineNo, sentence: sentenceAround(original[lineNo] ?? line, m.index) });
    }
  });
  return out;
}

const SHARE_KEY = /share|rate|pct|percent|show_?up|ctr|To[A-Z]|_to_/;
const MONEY_KEY = /spen[dt]|budget|cost|cpa|inr|rupee/i;
const unitOfKey = (key: string): EvidenceUnit => (SHARE_KEY.test(key) ? "share" : MONEY_KEY.test(key) ? "money" : "any");
const unitOfFigure = (f: Figure): EvidenceUnit => (f.kind === "money" ? "money" : f.kind === "percent" ? "share" : f.kind === "multiple" ? "multiple" : "count");

/** Numbers found anywhere in a value, with the best guess of what each measures. Used to read evidence. */
function harvest(value: unknown, into: EvidenceValue[], unit: EvidenceUnit = "any", depth = 0): void {
  if (depth > 12 || value === null || value === undefined) return;
  if (typeof value === "number") { if (Number.isFinite(value)) into.push({ v: Math.abs(value), u: unit }); return; }
  if (typeof value === "string") { for (const f of extractFigures(value, true)) into.push({ v: baseOf(f), u: unitOfFigure(f) }); return; }
  if (Array.isArray(value)) { for (const v of value) harvest(v, into, unit, depth + 1); return; }
  if (typeof value === "object") for (const [k, v] of Object.entries(value as Record<string, unknown>)) harvest(v, into, unitOfKey(k) === "any" ? unit : unitOfKey(k), depth + 1);
}

const FACT_UNIT: Record<Fact["unit"], EvidenceUnit> = { inr: "money", inr2: "money", count: "count", share: "share", multiple: "multiple", number: "any", text: "any" };

export function collectEvidence(input: { facts: Fact[]; lookups: { name: string; result: string }[]; userTexts: string[]; notes?: string[] }): Evidence {
  const data: EvidenceValue[] = [];
  const calculated: number[] = [];
  const typed: EvidenceValue[] = [];
  for (const f of input.facts) harvest(f.value, data, FACT_UNIT[f.unit]);
  for (const note of input.notes ?? []) harvest(note, data);
  for (const l of input.lookups) {
    let parsed: unknown = l.result;
    try { parsed = JSON.parse(l.result); } catch { /* keep the text */ }
    if (l.name === "calculate") {
      const rows = parsed && typeof parsed === "object" && Array.isArray((parsed as { results?: unknown }).results) ? (parsed as { results: unknown[] }).results : [parsed];
      for (const row of rows) { const v = (row as { value?: unknown } | null)?.value; if (typeof v === "number" && Number.isFinite(v)) calculated.push(Math.abs(v)); }
    } else if (l.name !== "propose_task") harvest(parsed, data);
  }
  // What the user typed is taken at face value, with and without its unit word ("3 lakh" = 3 and 3,00,000).
  for (const t of input.userTexts) for (const f of extractFigures(t, true)) typed.push({ v: f.value * f.scale, u: "any" }, { v: f.value, u: "any" }, { v: baseOf(f), u: "any" });
  const seen = new Set<string>();
  const unique = (xs: EvidenceValue[]) => xs.filter((x) => { const k = `${x.u}:${x.v}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return { data: unique(data), calculated: [...new Set(calculated)], given: [...new Set(typed.map((x) => x.v))] };
}

/** Base value of a figure: rupees, people, a fraction for percentages, a plain ratio for multiples. */
function baseOf(f: Figure) { return f.kind === "percent" ? f.value / 100 : f.value * f.scale; }
/** A rupee figure is never confirmed by a head count, a percentage never by an amount, and so on. */
const COMPATIBLE: Record<FigureKind, EvidenceUnit[]> = { money: ["money", "any"], count: ["count", "money", "any"], percent: ["share", "any"], multiple: ["multiple", "any"] };
function toleranceOf(f: Figure): number {
  const unit = f.kind === "percent" ? 0.01 : f.scale;
  const rounding = 0.5 * 10 ** -f.decimals * unit;
  return (f.approx ? Math.max(rounding, 0.05 * Math.abs(baseOf(f))) : rounding) + 1e-9;
}

/** The exact evidence value a figure is a rounding of, or null. */
function matchIn(f: Figure, pool: EvidenceValue[]): number | null {
  const base = baseOf(f);
  const tol = toleranceOf(f);
  const allowed = COMPATIBLE[f.kind];
  let best: number | null = null;
  let bestGap = Infinity;
  const consider = (candidate: number) => { const gap = Math.abs(candidate - base); if (gap <= tol && gap < bestGap) { best = candidate; bestGap = gap; } };
  for (const e of pool) {
    if (!allowed.includes(e.u)) continue;
    consider(e.v);
    // A value of unknown unit may hold a percentage as 61.2 as well as 0.612.
    if (f.kind === "percent" && e.u === "any") consider(e.v / 100);
  }
  return best;
}
const untyped = (xs: number[]): EvidenceValue[] => xs.map((v) => ({ v, u: "any" as const }));

/** Can the figure be reproduced by simple arithmetic on figures already traced on the same line? */
function derivable(f: Figure, known: number[]): boolean {
  const base = baseOf(f);
  const tol = toleranceOf(f);
  const hit = (v: number) => Number.isFinite(v) && Math.abs(Math.abs(v) - base) <= tol;
  for (const a of known) if (a >= 0 && a <= 1 && hit(1 - a)) return true;
  for (let i = 0; i < known.length; i++) {
    for (let j = 0; j < known.length; j++) {
      if (i === j) continue;
      const a = known[i] as number;
      const b = known[j] as number;
      if (hit(a - b) || (i < j && (hit(a + b) || hit(a * b)))) return true;
      if (b !== 0 && (hit(a / b) || hit((a - b) / b) || hit(a / b - 1))) return true;
    }
  }
  return false;
}

const ASSUMPTION = /\b(assum\w*|hypothe\w*|suppos\w*|let'?s say|say,|illustrat\w*|for example|for instance|e\.g|what[- ]if|scenario|if (?:we|you|the|it|this|that|they|a|an|each|every|only|just|show-up|spend|budget)\b|would (?:need|have|take|require|mean)|needs? to (?:be agreed|reach|hit)|to be agreed|needs? agreement|agree on|target of|aim(?:ing)? for|benchmark\w*|rule of thumb|typical\w*|usually|generally|industry|general knowledge|placeholder|not (?:in|from) the data|unverified|untested|estimate\w*|guess\w*|proposed|suggested|could (?:be|add|reach|bring)|might (?:be|add|reach|bring)|test (?:with|budget|of)|cap of|pilot)\b/i;

/** Campaigns named in the snapshot. */
export function campaignsIn(facts: Fact[]): { id: string; name: string }[] {
  return facts.filter((f) => /^campaign\.[^.]+\.name$/.test(f.key) && typeof f.value === "string").map((f) => ({ id: f.key.split(".")[1] as string, name: f.value as string }));
}

const stem = (word: string) => word.toLowerCase().slice(0, 6);
/** Is the campaign referred to, by id, full name, or a word that only it has ("Creators", "Referrals")? */
function mentions(answer: string, campaign: { id: string; name: string }, all: { id: string; name: string }[]): boolean {
  const text = answer.toLowerCase();
  if (text.includes(campaign.name.toLowerCase()) || new RegExp(`\\b${campaign.id.replace(/[^A-Za-z0-9]/g, "")}\\b`, "i").test(answer)) return true;
  const others = new Set(all.filter((c) => c.id !== campaign.id).flatMap((c) => c.name.split(/\s+/).map(stem)));
  return campaign.name.split(/\s+/).some((w) => w.length >= 5 && !others.has(stem(w)) && text.includes(stem(w)));
}

const ALL_CAMPAIGNS = /\b(?:each|every|all|across)\s+(?:of\s+)?(?:the\s+|our\s+)?(?:\w+\s+)?(?:campaigns?|channels?)\b|\bwhich\s+(?:campaigns|channels)\b|\b(?:campaigns|channels)\b[^.?!]{0,40}\b(?:scale|stop|change|cut|keep|pause|kill|double down)\b|\bscale,?\s+change,?\s+(?:or|and)\s+stop\b|\brank(?:ing|ed)?\b[^.?!]{0,30}\b(?:campaigns?|channels?)\b|\b(?:campaigns?|channels?)\b[^.?!]{0,30}\brank(?:ing|ed)?\b|\bcompar\w+\s+(?:the\s+|all\s+|our\s+)?(?:campaigns|channels)\b|\b(?:by|per)\s+(?:campaign|channel)\b|\bbreak\s?down\b[^.?!]{0,30}\b(?:campaign|channel)|\bleague table\b|\bbest\s+(?:and|to|vs\.?|versus)\s+worst\b/i;
const CHALLENGE = /\b(?:wrong|incorrect|inaccurate|mistaken?|not (?:right|true|correct|accurate)|doesn'?t (?:add up|match|make sense|tally)|does not (?:add up|match|make sense|tally)|are you sure|re-?check|double[- ]?check|check again|think again|look again|lazy|superficial|shallow|generic|vague|clich[eé]d?|you (?:missed|ignored|forgot|skipped|left out|overlooked|assumed|didn'?t|did not|never|only|just)\b|why (?:did|do|didn'?t|don'?t|are|were) you|that'?s not|that is not|prove it|how did you get|where did (?:you|that|this)|i (?:disagree|doubt|don'?t (?:think|believe|agree))|use your brain|nonsense|rubbish|made[- ]up|hallucinat\w*|contradict\w*|but (?:you|earlier|before) (?:said|told))/i;

/** What kind of question this is, decided in code so the checks do not depend on the model's mood. */
export function profileQuestion(question: string): { allCampaigns: boolean; challenge: boolean } {
  return { allCampaigns: ALL_CAMPAIGNS.test(question), challenge: CHALLENGE.test(question) };
}

export function checkFigures(answer: string, evidence: Evidence): CheckedFigure[] {
  const figures = extractFigures(answer);
  const traced = figures.map((f) => {
    const fromData = matchIn(f, evidence.data);
    if (fromData !== null) return { status: "data" as FigureStatus, exact: fromData };
    const fromCalc = matchIn(f, untyped(evidence.calculated));
    if (fromCalc !== null) return { status: "calculated" as FigureStatus, exact: fromCalc };
    const fromUser = matchIn(f, untyped(evidence.given));
    if (fromUser !== null) return { status: "given" as FigureStatus, exact: fromUser };
    return { status: "untraced" as FigureStatus, exact: null as number | null };
  });
  return figures.map((f, i) => {
    const t = traced[i] as { status: FigureStatus; exact: number | null };
    if (t.status !== "untraced") return { ...f, status: t.status };
    const known = figures.flatMap((g, j) => (g.line === f.line && traced[j]?.exact !== null && traced[j]?.exact !== undefined ? [traced[j]?.exact as number] : []));
    if (derivable(f, [...new Set(known)])) return { ...f, status: "calculated" as FigureStatus };
    return { ...f, status: ASSUMPTION.test(f.sentence) ? ("assumption" as FigureStatus) : ("untraced" as FigureStatus) };
  });
}

export function auditAnswer(answer: string, evidence: Evidence, context: { question: string; campaigns: { id: string; name: string }[] }): AnswerAudit {
  const checked = checkFigures(answer, evidence);
  const count = (s: FigureStatus) => checked.filter((f) => f.status === s).length;
  const list = (s: FigureStatus) => [...new Set(checked.filter((f) => f.status === s).map((f) => f.raw))].slice(0, 12);
  const missing = profileQuestion(context.question).allCampaigns ? context.campaigns.filter((c) => !mentions(answer, c, context.campaigns)).map((c) => c.name) : [];
  return { checked: checked.length, data: count("data"), calculated: count("calculated"), given: count("given"), assumptions: list("assumption"), untraced: list("untraced"), missing };
}

export const auditPasses = (a: AnswerAudit) => a.untraced.length === 0 && a.missing.length === 0;

const quote = (xs: string[]) => xs.map((x) => `"${x}"`).join(", ");

/** Sent to the model, once, when a draft fails the check. The draft itself is never shown. */
export function revisionRequest(a: AnswerAudit): string {
  const gaps: string[] = [];
  if (a.untraced.length) gaps.push(`- Figures that are not in the workspace snapshot, a lookup result or a calculate result: ${quote(a.untraced)}. For each one: replace it with the correct figure from the snapshot, compute it with calculate, state plainly that it is an assumption (and whose), or remove it.`);
  if (a.missing.length) gaps.push(`- The question covers every campaign, but the draft left out: ${a.missing.join(", ")}. Account for each one, or say in a clause why it is out of scope.`);
  return `[Answer audit — written by the app, not typed by the user]\nYour draft was NOT shown to the user because it failed the evidence check:\n${gaps.join("\n")}\nReply with the complete corrected answer only. Do not apologise and do not mention this audit.`;
}

/** Attached to a follow-up that questions the previous answer, so the reply starts from a re-check, not from politeness. */
export function challengeNote(previous: AnswerAudit | undefined): string {
  const head = "[Answer audit — written by the app, not typed by the user]\nThe next message questions your previous answer.";
  const facts = !previous || previous.checked === 0 ? " The app could not check that answer against the data (it contained no workspace figures), so judge it on its reasoning: was anything flattened, left out, or asserted without support?"
    : ` The app's check of that answer: ${previous.checked} figures examined; ${previous.data + previous.calculated + previous.given} traced to the data, a calculation or the user's own numbers${previous.assumptions.length ? `; stated as assumptions: ${quote(previous.assumptions)}` : ""}${previous.untraced.length ? `; NOT traceable: ${quote(previous.untraced)}` : "; none untraceable"}${previous.missing.length ? `; campaigns it left out: ${previous.missing.join(", ")}` : ""}.`;
  return `${head}${facts}\nRe-derive the disputed point from the current snapshot before replying. If the user is right, say precisely what was wrong and give the corrected answer in full. If the evidence supports what you said, keep it and show the figures; do not concede to be agreeable. Either way, one sentence of acknowledgement at most.`;
}

/** One line for the chat, under the answer. */
export function describeAudit(a: AnswerAudit): { ok: boolean; text: string } | null {
  if (a.checked === 0 && !a.missing.length) return null;
  const traced = a.data + a.calculated + a.given;
  const parts: string[] = [];
  if (a.untraced.length) parts.push(`${a.untraced.length} figure${a.untraced.length === 1 ? "" : "s"} could not be traced to the data (${a.untraced.join(", ")}) — treat ${a.untraced.length === 1 ? "it" : "them"} as unverified`);
  if (a.missing.length) parts.push(`does not cover ${a.missing.join(", ")}`);
  if (parts.length) return { ok: false, text: `Evidence check: ${parts.join("; ")}.` };
  const extra = `${a.assumptions.length ? ` · ${a.assumptions.length} stated as assumption${a.assumptions.length === 1 ? "" : "s"}` : ""}${a.revised ? " · corrected once before showing" : ""}`;
  if (traced === 0) return { ok: true, text: `Evidence check: no workspace figures quoted${extra}.` };
  return { ok: true, text: `Evidence check: all ${traced} figure${traced === 1 ? "" : "s"} traced to the data or a calculation${extra}.` };
}

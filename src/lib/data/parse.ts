import * as XLSX from "xlsx";
import type { Dataset, SheetKey } from "./types";
import { SHEET_LABELS } from "./types";

// Accepted worksheet names per dataset part (xlsx tab names and the CSV file names from the field guide).
const ALIASES: Record<SheetKey, string[]> = {
  event: ["event", "eventinfo"],
  targets: ["targets", "target", "goals"],
  campaigns: ["campaigns", "campaign"],
  daily: ["dailymarketing", "campaigndaily", "dailyspend", "marketingdaily"],
  people: ["people", "persons", "leads"],
  interactions: ["interestandengagement", "leadinteractions", "interactions", "engagement"],
  registrations: ["registrations", "registration"],
  history: ["registrationhistory", "registrationstatushistory", "statushistory"],
  checkins: ["checkins", "checkin", "entryscans", "scans"],
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

/** Header text → snake_case key: "Campaign ID" / "campaign-id " / "Marketing Spend (INR)" → campaign_id / marketing_spend_inr. */
export function normHeader(h: string): string {
  return String(h)
    .trim()
    .toLowerCase()
    .replace(/[\s\-./()]+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

const pad = (n: number) => String(n).padStart(2, "0");
const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

function validYmd(y: number, m: number, d: number) {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
function timePart(h?: string, mi?: string, s?: string, ampm?: string): string | null {
  if (h === undefined) return "00:00:00";
  let hh = Number(h);
  const mm = Number(mi ?? 0), ss = Number(s ?? 0);
  if (ampm) {
    const a = ampm.toLowerCase();
    if (hh < 1 || hh > 12) return null;
    if (a === "pm" && hh !== 12) hh += 12;
    if (a === "am" && hh === 12) hh = 0;
  }
  if (hh > 23 || mm > 59 || ss > 59) return null;
  return `${pad(hh)}:${pad(mm)}:${pad(ss)}`;
}
const TIME = String.raw`(?:[T\s,]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*(am|pm)?)?\s*(?:Z|[+-]\d{2}:?\d{2})?`;
const RE_YMD = new RegExp(String.raw`^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})` + TIME + "$", "i");
const RE_DMY = new RegExp(String.raw`^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})` + TIME + "$", "i");
const RE_D_MON_Y = new RegExp(String.raw`^(\d{1,2})(?:st|nd|rd|th)?[\s\-/]+([a-z]{3,9})\.?[\s\-/,]+(\d{4})` + TIME + "$", "i");
const RE_MON_D_Y = new RegExp(String.raw`^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})` + TIME + "$", "i");

/** Text date → "YYYY-MM-DDTHH:mm:ss", or null if it is not a recognisable calendar date. Slash dates are read as DD/MM/YYYY (Indian format). */
export function parseDateText(raw: string): string | null {
  const s = raw.trim();
  let y: number, m: number, d: number, t: RegExpMatchArray | null;
  const build = (time: string | null) => (time && validYmd(y, m, d) ? `${y}-${pad(m)}-${pad(d)}T${time}` : null);
  if ((t = s.match(RE_YMD))) { y = +t[1]!; m = +t[2]!; d = +t[3]!; return build(timePart(t[4], t[5], t[6], t[7])); }
  if ((t = s.match(RE_DMY))) { d = +t[1]!; m = +t[2]!; y = +t[3]!; return build(timePart(t[4], t[5], t[6], t[7])); }
  if ((t = s.match(RE_D_MON_Y))) { const mo = MONTHS[t[2]!.toLowerCase().slice(0, 4)] ?? MONTHS[t[2]!.toLowerCase().slice(0, 3)]; if (!mo) return null; d = +t[1]!; m = mo; y = +t[3]!; return build(timePart(t[4], t[5], t[6], t[7])); }
  if ((t = s.match(RE_MON_D_Y))) { const mo = MONTHS[t[1]!.toLowerCase().slice(0, 4)] ?? MONTHS[t[1]!.toLowerCase().slice(0, 3)]; if (!mo) return null; m = mo; d = +t[2]!; y = +t[3]!; return build(timePart(t[4], t[5], t[6], t[7])); }
  return null;
}

/** Excel serial, Date or text → IST wall-clock ISO "YYYY-MM-DDTHH:mm:ss" (timezone suffix dropped; source is IST).
 *  Unrecognisable text is returned unchanged so validation can report it with its row and value. */
export function toIso(v: unknown): string {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return String(v);
    const ms = Math.round((v - 25569) * 86400 * 1000);
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
  }
  if (v instanceof Date) {
    return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}T${pad(v.getHours())}:${pad(v.getMinutes())}:${pad(v.getSeconds())}`;
  }
  const s = String(v).trim();
  if (s === "") return "";
  return parseDateText(s) ?? s;
}
const dateOnly = (v: unknown) => { const s = toIso(v); return ISO_RE.test(s) ? s.slice(0, 10) : s; };
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;
const num = (v: unknown) => {
  if (v === null || v === undefined || v === "") return 0;
  if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
  const s = String(v).replace(/[,₹\s]|inr|rs\.?/gi, "");
  if (s === "" || s === "-") return 0;
  const n = /^\(.*\)$/.test(s) ? -Number(s.slice(1, -1)) : Number(s);
  return Number.isFinite(n) ? n : NaN;
};
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const low = (v: unknown) => str(v).toLowerCase().replace(/\s+/g, "_");
const optStr = (v: unknown) => {
  const s = str(v);
  return s === "" ? null : s;
};

export type ParseIssue = { sheet: string; row?: number; column?: string; value?: string; message: string };
/** `issues` block saving; `warnings` are shown but the data can still be saved. */
export type ParseResult = { dataset: Dataset | null; issues: ParseIssue[]; warnings: ParseIssue[]; counts: Record<string, number> };

type Row = Record<string, unknown>;

const SPEC: Record<SheetKey, string[]> = {
  event: ["event_name", "history_start", "history_end", "event_starts_at", "event_ends_at"],
  targets: ["effective_at", "identified_external_people_goal", "registration_goal", "unique_external_visitors_goal", "marketing_budget_inr"],
  campaigns: ["campaign_id", "campaign_name", "channel"],
  daily: ["activity_id", "campaign_id", "activity_date", "impressions", "clicks", "landing_page_sessions", "registration_starts", "marketing_spend_inr"],
  people: ["person_id", "person_type", "first_seen_at", "first_touch_source"],
  interactions: ["interaction_id", "person_id", "occurred_at", "event_type"],
  registrations: ["registration_id", "person_id", "registered_at"],
  history: ["history_id", "registration_id", "effective_at", "status"],
  checkins: ["event_id", "person_id", "occurred_at", "result", "verification"],
};
/** Required columns per sheet (exported for the template and field guide). */
export const REQUIRED_COLUMNS = SPEC;
export const OPTIONAL_COLUMNS: Record<SheetKey, string[]> = {
  event: ["timezone", "currency"],
  targets: ["target_version"],
  campaigns: ["target_audience", "objective", "owner_id", "owner_name", "created_at", "planned_start_at", "planned_end_at", "status", "planned_budget_inr"],
  daily: ["reported_reach", "platform"],
  people: ["first_campaign_id"],
  interactions: ["campaign_id"],
  registrations: ["campaign_id"],
  history: ["person_id"],
  checkins: ["registration_id", "campaign_id", "source"],
};
export const SHEET_KEYS_IN_ORDER = Object.keys(SPEC) as SheetKey[];

/** Rename every key to its snake_case form; the first column wins if two headers normalise to the same name. */
function normaliseRows(rows: Row[]): Row[] {
  return rows.map((row) => {
    const out: Row = {};
    for (const [k, v] of Object.entries(row ?? {})) {
      const nk = normHeader(k);
      if (nk && !(nk in out)) out[nk] = v;
    }
    return out;
  });
}

const show = (v: unknown) => (v === null || v === undefined ? "" : String(v).slice(0, 40));

/** Parse rows (objects keyed by header) for each part into a validated Dataset.
 *  `headers` (from the worksheet's first row) lets an empty sheet with the right columns pass. */
export function buildDataset(rawIn: Partial<Record<SheetKey, Row[]>>, headers: Partial<Record<SheetKey, string[]>> = {}): ParseResult {
  const issues: ParseIssue[] = [];
  const warnings: ParseIssue[] = [];
  const counts: Record<string, number> = {};
  const fail = () => ({ dataset: null, issues: issues.slice(0, 50), warnings, counts });
  for (const k of SHEET_KEYS_IN_ORDER) {
    if (!rawIn[k]) issues.push({ sheet: SHEET_LABELS[k], message: `Worksheet '${SHEET_LABELS[k]}' not found` });
    else if (!Array.isArray(rawIn[k])) issues.push({ sheet: SHEET_LABELS[k], message: "Worksheet must be a list of rows" });
  }
  if (issues.length) return fail();
  const r = Object.fromEntries(SHEET_KEYS_IN_ORDER.map((k) => [k, normaliseRows(rawIn[k]!)])) as Record<SheetKey, Row[]>;
  for (const k of SHEET_KEYS_IN_ORDER) {
    const have = new Set<string>([...(headers[k] ?? []).map(normHeader), ...r[k].flatMap((row) => Object.keys(row))]);
    if (have.size > 0 || k === "event" || k === "targets" || k === "campaigns") {
      const missing = SPEC[k].filter((c) => !have.has(c));
      if (missing.length) issues.push({ sheet: SHEET_LABELS[k], message: `Missing columns: ${missing.join(", ")}` });
    }
    if (r[k].length > 50000) issues.push({ sheet: SHEET_LABELS[k], message: "More than 50,000 rows; split the upload into smaller files" });
  }
  if (issues.length) return fail();

  const ev = r.event[0];
  if (!ev) return { dataset: null, issues: [{ sheet: "Event", message: "The Event sheet needs one row describing the festival" }], warnings, counts };
  if (!r.targets.length) return { dataset: null, issues: [{ sheet: "Targets", message: "The Targets sheet needs at least one row" }], warnings, counts };
  if (!r.campaigns.length) return { dataset: null, issues: [{ sheet: "Campaigns", message: "The Campaigns sheet needs at least one campaign" }], warnings, counts };

  const dataset: Dataset = {
    event: {
      event_name: str(ev["event_name"]),
      history_start: dateOnly(ev["history_start"]),
      history_end: dateOnly(ev["history_end"]),
      event_starts_at: toIso(ev["event_starts_at"]),
      event_ends_at: toIso(ev["event_ends_at"]),
      timezone: str(ev["timezone"]) || "Asia/Kolkata",
      currency: str(ev["currency"]) || "INR",
    },
    targets: r.targets.map((t) => ({
      effective_at: toIso(t["effective_at"]),
      identified_external_people_goal: num(t["identified_external_people_goal"]),
      registration_goal: num(t["registration_goal"]),
      unique_external_visitors_goal: num(t["unique_external_visitors_goal"]),
      marketing_budget_inr: num(t["marketing_budget_inr"]),
      target_version: str(t["target_version"]),
    })),
    campaigns: r.campaigns.map((c) => {
      const status = low(c["status"]);
      return {
        campaign_id: str(c["campaign_id"]),
        campaign_name: str(c["campaign_name"]),
        channel: str(c["channel"]),
        target_audience: str(c["target_audience"]),
        objective: str(c["objective"]),
        owner_id: str(c["owner_id"]),
        owner_name: str(c["owner_name"]),
        created_at: toIso(c["created_at"]),
        planned_start_at: toIso(c["planned_start_at"]),
        planned_end_at: toIso(c["planned_end_at"]),
        status: (["active", "paused", "stopped"].includes(status) ? status : "active") as "active" | "paused" | "stopped",
        planned_budget_inr: c["planned_budget_inr"] === null || c["planned_budget_inr"] === undefined || c["planned_budget_inr"] === "" ? null : num(c["planned_budget_inr"]),
      };
    }),
    daily: r.daily.map((d) => ({
      activity_id: str(d["activity_id"]),
      campaign_id: str(d["campaign_id"]),
      activity_date: dateOnly(d["activity_date"]),
      impressions: num(d["impressions"]),
      clicks: num(d["clicks"]),
      reported_reach: num(d["reported_reach"]),
      landing_page_sessions: num(d["landing_page_sessions"]),
      registration_starts: num(d["registration_starts"]),
      marketing_spend_inr: num(d["marketing_spend_inr"]),
      platform: str(d["platform"]),
    })),
    people: r.people.map((p) => ({
      person_id: str(p["person_id"]),
      person_type: low(p["person_type"]),
      first_seen_at: toIso(p["first_seen_at"]),
      first_touch_source: str(p["first_touch_source"]),
      first_campaign_id: optStr(p["first_campaign_id"]),
    })),
    interactions: r.interactions.map((i) => ({
      interaction_id: str(i["interaction_id"]),
      person_id: str(i["person_id"]),
      campaign_id: optStr(i["campaign_id"]),
      occurred_at: toIso(i["occurred_at"]),
      event_type: str(i["event_type"]),
    })),
    registrations: r.registrations.map((g) => ({
      registration_id: str(g["registration_id"]),
      person_id: str(g["person_id"]),
      campaign_id: optStr(g["campaign_id"]),
      registered_at: toIso(g["registered_at"]),
    })),
    history: r.history.map((h) => ({
      history_id: str(h["history_id"]),
      registration_id: str(h["registration_id"]),
      person_id: str(h["person_id"]),
      effective_at: toIso(h["effective_at"]),
      status: low(h["status"]),
    })),
    checkins: r.checkins.map((c) => ({
      event_id: str(c["event_id"]),
      person_id: str(c["person_id"]),
      registration_id: optStr(c["registration_id"]),
      campaign_id: optStr(c["campaign_id"]),
      occurred_at: toIso(c["occurred_at"]),
      result: low(c["result"]),
      verification: low(c["verification"]),
      source: low(c["source"]),
    })),
  };

  /* ---------- blocking checks: anything that would make a number or date wrong ---------- */
  const badDate = (sheet: string, row: number | undefined, column: string, value: unknown) =>
    issues.push({ sheet, row, column, value: show(value), message: `${column} '${show(value)}' is not a date. Use YYYY-MM-DD, DD/MM/YYYY or an Excel date` });
  const dateCheck = (sheet: SheetKey, field: string, required: boolean, iso: (x: Record<string, unknown>) => string) => {
    const label = SHEET_LABELS[sheet];
    const rows = (sheet === "event" ? [dataset.event] : (dataset[sheet] as unknown as Record<string, unknown>[]));
    rows.forEach((x, i) => {
      const v = iso(x);
      const rawV = r[sheet][i]?.[field];
      const rowNo = sheet === "event" ? 2 : i + 2;
      if (v === "") { if (required) issues.push({ sheet: label, row: rowNo, column: field, message: `${field} is blank` }); return; }
      const ok = field === "activity_date" || field === "history_start" || field === "history_end" ? /^\d{4}-\d{2}-\d{2}$/.test(v) : ISO_RE.test(v);
      if (!ok) badDate(label, rowNo, field, rawV);
    });
  };
  dateCheck("event", "history_start", true, () => dataset.event.history_start);
  dateCheck("event", "history_end", true, () => dataset.event.history_end);
  dateCheck("event", "event_starts_at", true, () => dataset.event.event_starts_at);
  dateCheck("event", "event_ends_at", true, () => dataset.event.event_ends_at);
  dateCheck("targets", "effective_at", true, (x) => String(x["effective_at"]));
  for (const f of ["created_at", "planned_start_at", "planned_end_at"]) dateCheck("campaigns", f, false, (x) => String(x[f] ?? ""));
  dateCheck("daily", "activity_date", true, (x) => String(x["activity_date"]));
  dateCheck("people", "first_seen_at", true, (x) => String(x["first_seen_at"]));
  dateCheck("interactions", "occurred_at", true, (x) => String(x["occurred_at"]));
  dateCheck("registrations", "registered_at", true, (x) => String(x["registered_at"]));
  dateCheck("history", "effective_at", true, (x) => String(x["effective_at"]));
  dateCheck("checkins", "occurred_at", true, (x) => String(x["occurred_at"]));
  if (dataset.event.event_starts_at && dataset.event.event_ends_at && ISO_RE.test(dataset.event.event_starts_at) && dataset.event.event_ends_at < dataset.event.event_starts_at)
    issues.push({ sheet: "Event", row: 2, column: "event_ends_at", message: "event_ends_at is before event_starts_at" });
  if (/^\d{4}-\d{2}-\d{2}$/.test(dataset.event.history_start) && /^\d{4}-\d{2}-\d{2}$/.test(dataset.event.history_end) && dataset.event.history_end < dataset.event.history_start)
    issues.push({ sheet: "Event", row: 2, column: "history_end", message: "history_end is before history_start" });

  const numCheck = (sheet: SheetKey, fields: string[]) => {
    (dataset[sheet] as unknown as Record<string, unknown>[]).forEach((x, i) => {
      for (const f of fields) if (Number.isNaN(x[f])) issues.push({ sheet: SHEET_LABELS[sheet], row: i + 2, column: f, value: show(r[sheet][i]?.[f]), message: `${f}: '${show(r[sheet][i]?.[f])}' is not a number` });
    });
  };
  numCheck("daily", ["impressions", "clicks", "reported_reach", "landing_page_sessions", "registration_starts", "marketing_spend_inr"]);
  numCheck("targets", ["identified_external_people_goal", "registration_goal", "unique_external_visitors_goal", "marketing_budget_inr"]);
  numCheck("campaigns", ["planned_budget_inr"]);

  const idCheck = (sheet: SheetKey, field: string) => {
    (dataset[sheet] as unknown as Record<string, unknown>[]).forEach((x, i) => { if (!x[field]) issues.push({ sheet: SHEET_LABELS[sheet], row: i + 2, column: field, message: `${field} is blank` }); });
  };
  idCheck("campaigns", "campaign_id");
  idCheck("daily", "activity_id"); idCheck("daily", "campaign_id");
  idCheck("people", "person_id");
  idCheck("registrations", "registration_id"); idCheck("registrations", "person_id");
  idCheck("history", "registration_id");
  idCheck("checkins", "event_id"); idCheck("checkins", "person_id");
  const campIds = dataset.campaigns.map((c) => c.campaign_id);
  const dupCamp = campIds.filter((id, i) => id && campIds.indexOf(id) !== i);
  if (dupCamp.length) issues.push({ sheet: "Campaigns", column: "campaign_id", message: `Duplicate campaign_id: ${[...new Set(dupCamp)].slice(0, 5).join(", ")}` });

  /* ---------- warnings: data can be saved, but the user should know ---------- */
  const warn = (sheet: string, message: string, examples: string[]) =>
    warnings.push({ sheet, message: `${message}${examples.length ? ` (e.g. ${examples.slice(0, 5).join(", ")})` : ""}` });
  const known = new Set(campIds);
  const orphan = new Map<string, number>();
  for (const d of dataset.daily) if (d.campaign_id && !known.has(d.campaign_id)) orphan.set(d.campaign_id, (orphan.get(d.campaign_id) ?? 0) + (Number.isFinite(d.marketing_spend_inr) ? d.marketing_spend_inr : 0));
  if (orphan.size) warn("Daily Marketing", `${orphan.size} campaign ID(s) not in Campaigns; their ₹${[...orphan.values()].reduce((a, b) => a + b, 0).toLocaleString("en-IN")} spend counts in totals but under no campaign`, [...orphan.entries()].map(([id, s]) => `${id} ₹${s.toLocaleString("en-IN")}`));
  for (const [sheet, rows] of [["Registrations", dataset.registrations], ["Check-ins", dataset.checkins]] as const) {
    const bad = [...new Set(rows.map((x) => x.campaign_id).filter((c): c is string => !!c && !known.has(c)))];
    if (bad.length) warn(sheet, `${bad.length} campaign ID(s) not in Campaigns; those people count as unattributed`, bad);
  }
  const peopleIds = new Set(dataset.people.map((p) => p.person_id));
  for (const [sheet, rows] of [["Registrations", dataset.registrations], ["Check-ins", dataset.checkins], ["Interest and Engagement", dataset.interactions]] as const) {
    const missing = [...new Set(rows.map((x) => x.person_id).filter((p) => p && !peopleIds.has(p)))];
    if (missing.length) warn(sheet, `${missing.length} person ID(s) not in People; they are not counted as external people`, missing);
  }
  const neg: string[] = [];
  dataset.daily.forEach((d, i) => { for (const f of ["impressions", "clicks", "landing_page_sessions", "registration_starts"] as const) if (d[f] < 0) neg.push(`row ${i + 2} ${f}`); });
  if (neg.length) warn("Daily Marketing", `${neg.length} negative count value(s)`, neg);
  const evStart = dataset.event.event_starts_at.slice(0, 10), evEnd = dataset.event.event_ends_at.slice(0, 10);
  if (evStart && evEnd) {
    const outside = dataset.checkins.filter((c) => c.occurred_at && (c.occurred_at.slice(0, 10) < evStart || c.occurred_at.slice(0, 10) > evEnd));
    if (outside.length) warn("Check-ins", `${outside.length} check-in(s) outside the event days ${evStart} – ${evEnd}; they are not counted as attendance`, outside.map((c) => c.event_id));
  }
  const dupCount = (rows: { [k: string]: unknown }[], key: string) => { const seen = new Set<unknown>(); const d: string[] = []; for (const x of rows) { if (seen.has(x[key])) d.push(String(x[key])); seen.add(x[key]); } return d; };
  for (const [sheet, rows, key] of [["Daily Marketing", dataset.daily, "activity_id"], ["Registrations", dataset.registrations, "registration_id"], ["Check-ins", dataset.checkins, "event_id"], ["People", dataset.people, "person_id"]] as const) {
    const d = dupCount(rows as unknown as Record<string, unknown>[], key);
    if (d.length) warn(sheet, `${d.length} repeated ${key} row(s); only the first is counted`, d);
  }
  if (!dataset.checkins.length) warn("Check-ins", "No check-ins yet: attendance is shown as 0 and the 2026 plan projects attendees from registrations × assumed show-up", []);

  for (const k of SHEET_KEYS_IN_ORDER) counts[SHEET_LABELS[k]] = r[k].length;
  return { dataset: issues.length ? null : dataset, issues: issues.slice(0, 50), warnings: warnings.slice(0, 30), counts };
}

/** Read an .xlsx / .xls / .csv-in-workbook (ArrayBuffer) into a Dataset. Dates are read as serials to avoid timezone shifts. */
export function parseWorkbook(buf: ArrayBuffer): ParseResult {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { type: "array", cellDates: false });
  } catch {
    return { dataset: null, issues: [{ sheet: "Workbook", message: "This is not a readable Excel workbook" }], warnings: [], counts: {} };
  }
  if (!wb.SheetNames.length) return { dataset: null, issues: [{ sheet: "Workbook", message: "The workbook has no worksheets" }], warnings: [], counts: {} };
  const raw: Partial<Record<SheetKey, Row[]>> = {};
  const headers: Partial<Record<SheetKey, string[]>> = {};
  for (const name of wb.SheetNames) {
    const n = norm(name);
    const key = SHEET_KEYS_IN_ORDER.find((k) => ALIASES[k].includes(n));
    const ws = wb.Sheets[name];
    if (!key || !ws || raw[key]) continue;
    raw[key] = XLSX.utils.sheet_to_json<Row>(ws, { defval: null, raw: true });
    const first = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, range: 0, blankrows: false })[0];
    headers[key] = Array.isArray(first) ? first.filter((h) => h !== null && h !== undefined).map(String) : [];
  }
  return buildDataset(raw, headers);
}

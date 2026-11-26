import * as XLSX from "xlsx";
import type { Dataset, SheetKey } from "./types";
import { SHEET_LABELS } from "./types";

// Accepted worksheet names per dataset part (xlsx tab names and the CSV file names from the field guide).
const ALIASES: Record<SheetKey, string[]> = {
  event: ["event"],
  targets: ["targets"],
  campaigns: ["campaigns"],
  daily: ["dailymarketing", "campaigndaily"],
  people: ["people"],
  interactions: ["interestandengagement", "leadinteractions"],
  registrations: ["registrations"],
  history: ["registrationhistory"],
  checkins: ["checkins"],
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

const pad = (n: number) => String(n).padStart(2, "0");
/** Excel serial or text → IST wall-clock ISO "YYYY-MM-DDTHH:mm:ss" (timezone suffix dropped; source is IST). */
export function toIso(v: unknown): string {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "number") {
    const ms = Math.round((v - 25569) * 86400 * 1000);
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
  }
  if (v instanceof Date) {
    return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}T${pad(v.getHours())}:${pad(v.getMinutes())}:${pad(v.getSeconds())}`;
  }
  const s = String(v).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}T${m[4] ?? "00"}:${m[5] ?? "00"}:${m[6] ?? "00"}`;
  return s;
}
const dateOnly = (v: unknown) => toIso(v).slice(0, 10);
const num = (v: unknown) => {
  if (v === null || v === undefined || v === "") return 0;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[,₹\s]/g, ""));
  return Number.isFinite(n) ? n : NaN;
};
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const optStr = (v: unknown) => {
  const s = str(v);
  return s === "" ? null : s;
};

export type ParseIssue = { sheet: string; row?: number; message: string };
export type ParseResult = { dataset: Dataset | null; issues: ParseIssue[]; counts: Record<string, number> };

type Row = Record<string, unknown>;

function requireCols(sheet: string, rows: Row[], cols: string[], issues: ParseIssue[]) {
  const first = rows[0];
  if (!first) return;
  const missing = cols.filter((c) => !(c in first));
  if (missing.length) issues.push({ sheet, message: `Missing columns: ${missing.join(", ")}` });
}

/** Parse rows (objects keyed by header) for each part into a validated Dataset. */
export function buildDataset(raw: Partial<Record<SheetKey, Row[]>>): ParseResult {
  const issues: ParseIssue[] = [];
  const counts: Record<string, number> = {};
  for (const k of Object.keys(ALIASES) as SheetKey[]) {
    if (!raw[k]) issues.push({ sheet: SHEET_LABELS[k], message: "Worksheet not found" });
  }
  if (issues.length) return { dataset: null, issues, counts };
  const r = raw as Record<SheetKey, Row[]>;
  const spec: Record<SheetKey, string[]> = {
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
  for (const k of Object.keys(spec) as SheetKey[]) {
    requireCols(SHEET_LABELS[k], r[k], spec[k], issues);
    if (r[k].length > 50000) issues.push({ sheet: SHEET_LABELS[k], message: "More than 50,000 rows; split the upload into smaller files" });
  }
  if (issues.length) return { dataset: null, issues, counts };

  const ev = r.event[0];
  if (!ev) return { dataset: null, issues: [{ sheet: "Event", message: "No event row" }], counts };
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
    campaigns: r.campaigns.map((c) => ({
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
      status: (["active", "paused", "stopped"].includes(str(c["status"])) ? str(c["status"]) : "active") as "active" | "paused" | "stopped",
      planned_budget_inr: c["planned_budget_inr"] === null || c["planned_budget_inr"] === undefined || c["planned_budget_inr"] === "" ? null : num(c["planned_budget_inr"]),
    })),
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
      person_type: str(p["person_type"]).toLowerCase(),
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
      status: str(h["status"]).toLowerCase(),
    })),
    checkins: r.checkins.map((c) => ({
      event_id: str(c["event_id"]),
      person_id: str(c["person_id"]),
      registration_id: optStr(c["registration_id"]),
      campaign_id: optStr(c["campaign_id"]),
      occurred_at: toIso(c["occurred_at"]),
      result: str(c["result"]).toLowerCase(),
      verification: str(c["verification"]).toLowerCase(),
      source: str(c["source"]).toLowerCase(),
    })),
  };
  dataset.daily.forEach((d, i) => {
    for (const f of ["impressions", "clicks", "landing_page_sessions", "registration_starts", "marketing_spend_inr"] as const) {
      if (Number.isNaN(d[f])) issues.push({ sheet: "Daily Marketing", row: i + 2, message: `${f} is not a number` });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.activity_date)) issues.push({ sheet: "Daily Marketing", row: i + 2, message: "activity_date is not a date" });
  });
  dataset.targets.forEach((t, i) => {
    if (Number.isNaN(t.marketing_budget_inr) || Number.isNaN(t.unique_external_visitors_goal))
      issues.push({ sheet: "Targets", row: i + 2, message: "Target values must be numbers" });
  });
  for (const k of Object.keys(spec) as SheetKey[]) counts[SHEET_LABELS[k]] = r[k].length;
  return { dataset: issues.length ? null : dataset, issues: issues.slice(0, 50), counts };
}

/** Read an .xlsx workbook (ArrayBuffer) into a Dataset. Dates are read as serials to avoid timezone shifts. */
export function parseWorkbook(buf: ArrayBuffer): ParseResult {
  const wb = XLSX.read(buf, { type: "array", cellDates: false });
  const raw: Partial<Record<SheetKey, Row[]>> = {};
  for (const name of wb.SheetNames) {
    const n = norm(name);
    const key = (Object.keys(ALIASES) as SheetKey[]).find((k) => ALIASES[k].includes(n));
    const ws = wb.Sheets[name];
    if (key && ws) raw[key] = XLSX.utils.sheet_to_json<Row>(ws, { defval: null, raw: true });
  }
  return buildDataset(raw);
}

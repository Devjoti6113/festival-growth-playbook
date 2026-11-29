import * as XLSX from "xlsx";
import { OPTIONAL_COLUMNS, REQUIRED_COLUMNS, SHEET_KEYS_IN_ORDER } from "./parse";
import { SHEET_LABELS, type SheetKey } from "./types";

/** One illustrative row per sheet so the shape is obvious; IDs link across sheets. */
const EXAMPLE: Record<SheetKey, Record<string, unknown>> = {
  event: { event_name: "CampusFest 2026", history_start: "2026-01-15", history_end: "2026-04-20", event_starts_at: "2026-04-11 10:00", event_ends_at: "2026-04-12 22:00", timezone: "Asia/Kolkata", currency: "INR" },
  targets: { effective_at: "2026-01-15", identified_external_people_goal: 3600, registration_goal: 3200, unique_external_visitors_goal: 2200, marketing_budget_inr: 300000, target_version: "v1" },
  campaigns: { campaign_id: "C01", campaign_name: "Campus Ambassadors", channel: "Ambassadors", target_audience: "Students", objective: "Registrations", owner_id: "O1", owner_name: "Owner Name", created_at: "2026-01-10", planned_start_at: "2026-01-15", planned_end_at: "2026-04-10", status: "active", planned_budget_inr: 40000 },
  daily: { activity_id: "A0001", campaign_id: "C01", activity_date: "2026-01-15", impressions: 1200, clicks: 40, reported_reach: 900, landing_page_sessions: 30, registration_starts: 8, marketing_spend_inr: 500, platform: "Instagram" },
  people: { person_id: "P0001", person_type: "external", first_seen_at: "2026-01-15 12:30", first_touch_source: "ambassador", first_campaign_id: "C01" },
  interactions: { interaction_id: "I0001", person_id: "P0001", campaign_id: "C01", occurred_at: "2026-01-15 12:31", event_type: "page_view" },
  registrations: { registration_id: "R0001", person_id: "P0001", campaign_id: "C01", registered_at: "2026-01-16 09:00" },
  history: { history_id: "H0001", registration_id: "R0001", person_id: "P0001", effective_at: "2026-01-16 09:00", status: "confirmed" },
  checkins: { event_id: "E0001", person_id: "P0001", registration_id: "R0001", campaign_id: "C01", occurred_at: "2026-04-11 11:15", result: "admitted", verification: "verified", source: "qr" },
};

const RULES: [string, string][] = [
  ["Sheet names", "Use the names below (case, spaces and hyphens are ignored, e.g. 'Check-ins' = 'checkins'). Extra sheets are ignored."],
  ["Column names", "Case and spaces are ignored: 'Campaign ID', 'campaign id' and 'campaign_id' all work. Column order does not matter."],
  ["Dates", "Excel dates, YYYY-MM-DD, DD/MM/YYYY (Indian order), DD-MM-YYYY, '12 Apr 2026' or 'Apr 12, 2026'; an optional time such as 18:30 or 6:30 pm. Times are IST."],
  ["Numbers", "Plain numbers, '1,200' or '₹1,200'. Text such as 'n/a' blocks the upload and names the row."],
  ["People", "person_type 'external' counts toward the funnel; internal / staff / test are excluded."],
  ["Attendance", "A person counts once if they have at least one check-in with result 'admitted' and verification 'verified' on an event day."],
  ["Before the event", "Check-ins may be empty. The app then projects attendees as registrations × assumed show-up (editable in the Planner)."],
  ["Status values", "Registration history status: confirmed, cancelled, waitlisted or interested. Campaign status: active, paused or stopped."],
];

export function buildTemplateWorkbook(): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  const guide: unknown[][] = [["Sheet", "Column", "Required?", "Example"]];
  for (const k of SHEET_KEYS_IN_ORDER) {
    const cols = [...REQUIRED_COLUMNS[k], ...OPTIONAL_COLUMNS[k]];
    const ws = XLSX.utils.aoa_to_sheet([cols, cols.map((c) => EXAMPLE[k][c] ?? "")]);
    ws["!cols"] = cols.map((c) => ({ wch: Math.max(14, c.length + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, SHEET_LABELS[k]);
    for (const c of cols) guide.push([SHEET_LABELS[k], c, REQUIRED_COLUMNS[k].includes(c) ? "Required" : "Optional", EXAMPLE[k][c] ?? ""]);
  }
  const fg = XLSX.utils.aoa_to_sheet([["Rule", "Detail"], ...RULES, [], ...guide]);
  fg["!cols"] = [{ wch: 22 }, { wch: 34 }, { wch: 12 }, { wch: 28 }];
  XLSX.utils.book_append_sheet(wb, fg, "Field guide");
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { parseDateText, parseWorkbook, type ParseResult } from "@/lib/data/parse";
import { buildTemplateWorkbook } from "@/lib/data/template";
import { bottlenecks, computeSnapshot, DEFAULT_THRESHOLDS, weeklySeries } from "@/lib/metrics";
import { capacitySweep, DEFAULT_PLAN, runPlan } from "@/lib/planner";
import { buildStrategy } from "@/lib/strategy";
import { buildBrief } from "@/lib/analyst-brief";

/* ---------- build variants of the original workbook in code ---------- */
type Aoa = unknown[][];
const fixture = readFileSync(join(__dirname, "fixtures", "Attendee_Dataset.xlsx"));
function sheets(): Record<string, Aoa> {
  const wb = XLSX.read(fixture, { type: "buffer", cellDates: false });
  return Object.fromEntries(wb.SheetNames.map((n) => [n, XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n]!, { header: 1, raw: true, defval: null, blankrows: false })]));
}
function toBuf(s: Record<string, Aoa>, order?: string[]): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  for (const n of order ?? Object.keys(s)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s[n]!), n);
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}
const col = (a: Aoa, name: string) => (a[0] as string[]).indexOf(name);
const mapCol = (a: Aoa, name: string, f: (v: unknown, row: unknown[]) => unknown) => { const k = col(a, name); for (const r of a.slice(1)) r[k] = f(r[k], r); };
const serialToDate = (v: unknown) => { const d = XLSX.SSF.parse_date_code(v as number); return { y: d.y, m: d.m, d: d.d, H: d.H, M: d.M }; };
const DATE_COLS = ["history_start", "history_end", "event_starts_at", "event_ends_at", "effective_at", "created_at", "planned_start_at", "planned_end_at", "activity_date", "first_seen_at", "occurred_at", "registered_at"];
const dropCampaigns = (s: Record<string, Aoa>, ids: string[]) => {
  for (const n of Object.keys(s)) {
    const a = s[n]!; const k = col(a, "campaign_id"); const k2 = col(a, "first_campaign_id");
    if (k < 0 && k2 < 0) continue;
    s[n] = [a[0]!, ...a.slice(1).filter((r) => !ids.includes(String(r[k >= 0 ? k : k2])))];
  }
};

type Ran = { r: ParseResult; s?: ReturnType<typeof computeSnapshot>; plan?: ReturnType<typeof runPlan>; [k: string]: unknown };
function run(buf: ArrayBuffer, withSweep = false): Ran {
  const r = parseWorkbook(buf);
  if (!r.dataset) return { r };
  const s = computeSnapshot(r.dataset, undefined, DEFAULT_THRESHOLDS);
  const plan = runPlan(s, DEFAULT_PLAN);
  const out = {
    s, plan, weekly: weeklySeries(r.dataset), bn: bottlenecks(s), sweep: withSweep ? capacitySweep(s, DEFAULT_PLAN) : [],
    strategy: buildStrategy(s, DEFAULT_PLAN, DEFAULT_THRESHOLDS),
    brief: buildBrief({ dataset: r.dataset, snapshot: s, thresholds: DEFAULT_THRESHOLDS, plan: DEFAULT_PLAN, tasks: [], asOf: s.asOf } as never),
  };
  return { r, ...out };
}
/** Every number finite, no "NaN"/"Infinity"/"undefined" leaking into text the UI or analyst would show. */
function assertClean(x: unknown, path = "$"): void {
  if (typeof x === "number") { expect(Number.isFinite(x), `${path} = ${x}`).toBe(true); return; }
  if (typeof x === "string") { expect(/\bNaN\b|Infinity|undefined/.test(x), `${path} = ${x}`).toBe(false); return; }
  if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) assertClean(v, `${path}.${k}`);
}
const ORIGINAL = { attended: 2050, registered: 2800, spend: 274000, base: 2434, stretch: 3201 };
function expectOriginalTotals(o: ReturnType<typeof run>) {
  expect(o.r.dataset, JSON.stringify(o.r.issues.slice(0, 3))).not.toBeNull();
  expect(o.s!.totals.attended).toBe(ORIGINAL.attended);
  expect(o.s!.totals.registered).toBe(ORIGINAL.registered);
  expect(o.s!.totals.spend).toBe(ORIGINAL.spend);
  expect(Math.round(o.plan!.base.attendees)).toBe(ORIGINAL.base);
  expect(Math.round(o.plan!.stretch.attendees)).toBe(ORIGINAL.stretch);
}
const firstIssue = (r: ParseResult) => r.issues.map((i) => `${i.sheet}${i.row ? ` row ${i.row}` : ""}: ${i.message}`).join(" | ");

describe("upload robustness on synthetic workbooks", { timeout: 60_000 }, () => {
  it("1 original workbook reproduces the verified baseline", () => {
    const o = run(toBuf(sheets()), true);
    expectOriginalTotals(o); assertClean(o);
  });

  it("2 title-case / spaced headers load with the same totals", () => {
    const s = sheets();
    for (const n of Object.keys(s)) if (!["Read me", "Field guide"].includes(n)) s[n]![0] = (s[n]![0] as string[]).map((h) => ` ${String(h).replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())} `);
    expectOriginalTotals(run(toBuf(s)));
  });

  it("3 DD/MM/YYYY and '12 Apr 2025 6:30 pm' text dates load with the same totals", () => {
    const s = sheets();
    for (const n of Object.keys(s)) for (const c of DATE_COLS) if (col(s[n]!, c) >= 0) mapCol(s[n]!, c, (v) => {
      if (typeof v !== "number") return v;
      const d = serialToDate(v);
      return n === "Check-ins" ? `${d.d} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.m - 1]} ${d.y} ${((d.H + 11) % 12) + 1}:${String(d.M).padStart(2, "0")} ${d.H < 12 ? "am" : "pm"}`
        : `${String(d.d).padStart(2, "0")}/${String(d.m).padStart(2, "0")}/${d.y} ${String(d.H).padStart(2, "0")}:${String(d.M).padStart(2, "0")}`;
    });
    expectOriginalTotals(run(toBuf(s)));
  });

  it("4 dates shifted one year (a 2026 event) keep the totals and move the as-of date", () => {
    const s = sheets();
    for (const n of Object.keys(s)) for (const c of DATE_COLS) if (col(s[n]!, c) >= 0) mapCol(s[n]!, c, (v) => (typeof v === "number" ? v + 365 : v));
    const o = run(toBuf(s));
    expectOriginalTotals(o);
    expect(o.s!.asOf.startsWith("2026")).toBe(true);
  });

  it("5 a new campaign appears everywhere", () => {
    const s = sheets(); const c = s["Campaigns"]!; const row = [...c.find((r) => r[col(c, "campaign_id")] === "C05")!];
    row[col(c, "campaign_id")] = "C08"; row[col(c, "campaign_name")] = "WhatsApp Groups"; c.push(row);
    const d = s["Daily Marketing"]!;
    for (const r of d.slice(1).filter((r) => r[col(d, "campaign_id")] === "C05")) { const n = [...r]; n[col(d, "campaign_id")] = "C08"; n[col(d, "activity_id")] = `${n[col(d, "activity_id")]}X`; d.push(n); }
    const o = run(toBuf(s));
    expect(o.s!.campaigns.map((x) => x.campaign_id)).toContain("C08");
    assertClean(o);
  });

  it("6 removing College Partnerships and Student Referrals still sizes every idea with a stated basis", () => {
    const s = sheets(); dropCampaigns(s, ["C04", "C05"]);
    const o = run(toBuf(s), true);
    expect(o.s!.campaigns).toHaveLength(5);
    for (const key of ["clubs", "referral"]) {
      const idea = o.plan!.stretch.ideas.find((i) => i.key === key)!;
      expect(idea.attendees).toBeGreaterThan(0);
      expect(idea.basis).toMatch(/closest match|blended/);
    }
    assertClean(o);
  });

  it("7 an empty Check-ins sheet projects the plan from registrations", () => {
    const s = sheets(); s["Check-ins"] = [s["Check-ins"]![0]!];
    const o = run(toBuf(s), true);
    expect(o.s!.totals.attended).toBe(0);
    expect(o.plan!.projected).toBe(true);
    expect(o.plan!.base.attendees).toBeGreaterThan(0);
    expect(o.plan!.stretch.attendees).toBeGreaterThan(o.plan!.base.attendees * 0.9);
    expect(o.r.warnings.some((w) => /No check-ins yet/.test(w.message))).toBe(true);
    assertClean(o);
  });

  it("8 a campaign with ₹0 spend never produces NaN or Infinity", () => {
    const s = sheets(); mapCol(s["Daily Marketing"]!, "marketing_spend_inr", (v, r) => (r[col(s["Daily Marketing"]!, "campaign_id")] === "C06" ? 0 : v));
    const o = run(toBuf(s));
    expect(o.s!.campaigns.find((c) => c.campaign_id === "C06")!.rates.costPerAttendee).toBe(0);
    assertClean(o);
  });

  it("9 UPPERCASE / padded status values give the same totals", () => {
    const s = sheets();
    for (const [n, c] of [["Registration History", "status"], ["Check-ins", "result"], ["Check-ins", "verification"], ["People", "person_type"]] as const)
      mapCol(s[n]!, c, (v) => (typeof v === "string" ? ` ${v.toUpperCase()} ` : v));
    expectOriginalTotals(run(toBuf(s)));
  });

  it("10 spend on an unknown campaign is warned about and reconciled", () => {
    const s = sheets(); const d = s["Daily Marketing"]!; const r = new Array((d[0] as unknown[]).length).fill(null);
    r[col(d, "activity_id")] = "ORPHAN1"; r[col(d, "campaign_id")] = "C99"; r[col(d, "activity_date")] = "2025-03-01";
    for (const f of ["impressions", "clicks", "landing_page_sessions", "registration_starts"]) r[col(d, f)] = 10;
    r[col(d, "marketing_spend_inr")] = 5000; d.push(r);
    const o = run(toBuf(s));
    expect(o.s!.totals.spend).toBe(279000);
    expect(o.s!.quality.unknownCampaignSpend).toBe(5000);
    expect(o.s!.quality.unknownCampaignIds).toEqual(["C99"]);
    expect(o.r.warnings.some((w) => /C99/.test(w.message))).toBe(true);
  });

  it("11 spend written as '₹1,200' text gives the same totals", () => {
    const s = sheets(); mapCol(s["Daily Marketing"]!, "marketing_spend_inr", (v) => (typeof v === "number" ? `₹${v.toLocaleString("en-IN")}` : v));
    expectOriginalTotals(run(toBuf(s)));
  });

  it("12 renamed, reordered and extra sheets load", () => {
    const s = sheets(); s["daily marketing"] = s["Daily Marketing"]!; delete s["Daily Marketing"]; s["Checkins"] = s["Check-ins"]!; delete s["Check-ins"]; s["Notes"] = [["anything"]];
    const order = Object.keys(s).reverse();
    expectOriginalTotals(run(toBuf(s, order)));
  });

  it("13 blank rows in the middle are ignored", () => {
    const s = sheets(); s["Registrations"]!.splice(50, 0, [], [], []);
    expectOriginalTotals(run(toBuf(s)));
  });

  it("14 missing optional columns are fine", () => {
    const s = sheets(); const d = s["Daily Marketing"]!;
    for (const name of ["reported_reach", "platform"]) { const k = col(d, name); for (const r of d) r.splice(k, 1); }
    expectOriginalTotals(run(toBuf(s)));
  });

  it("15 the planner uses the workbook's budget", () => {
    const s = sheets(); mapCol(s["Targets"]!, "marketing_budget_inr", () => 500000);
    const o = run(toBuf(s));
    expect(o.plan!.budget).toBe(500000);
    expect(o.plan!.budgetSource).toBe("workbook");
    expect(o.plan!.base.spend).toBeGreaterThan(300000);
    expect(runPlan(o.s!, { ...DEFAULT_PLAN, budget: 250000, budgetMode: 1 }).budget).toBe(250000);
  });

  it("16 non-numeric clicks are rejected with sheet, row, column and value", () => {
    const s = sheets(); s["Daily Marketing"]![4]![col(s["Daily Marketing"]!, "clicks")] = "n/a";
    const { r } = run(toBuf(s));
    expect(r.dataset).toBeNull();
    expect(r.issues).toContainEqual(expect.objectContaining({ sheet: "Daily Marketing", row: 5, column: "clicks", value: "n/a" }));
  });

  it("17 a missing Targets sheet is rejected by name", () => {
    const s = sheets(); delete s["Targets"];
    expect(firstIssue(run(toBuf(s)).r)).toContain("Worksheet 'Targets' not found");
  });

  it("18 a blank event start is rejected", () => {
    const s = sheets(); s["Event"]![1]![col(s["Event"]!, "event_starts_at")] = null;
    expect(firstIssue(run(toBuf(s)).r)).toMatch(/Event row 2: event_starts_at is blank/);
  });

  it("19 an unparseable date is rejected with its value", () => {
    const s = sheets(); s["Registrations"]![3]![col(s["Registrations"]!, "registered_at")] = "sometime in March";
    const { r } = run(toBuf(s));
    expect(r.dataset).toBeNull();
    expect(firstIssue(r)).toMatch(/Registrations row 4: registered_at 'sometime in March' is not a date/);
  });

  it("20 empty workbooks, CSV text and random bytes are rejected without crashing", () => {
    const empty = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(empty, XLSX.utils.aoa_to_sheet([[]]), "Sheet1");
    for (const buf of [XLSX.write(empty, { type: "array", bookType: "xlsx" }) as ArrayBuffer, new TextEncoder().encode("a,b\n1,2").buffer as ArrayBuffer, new Uint8Array([0, 159, 146, 150, 1, 2, 3]).buffer as ArrayBuffer]) {
      const r = parseWorkbook(buf);
      expect(r.dataset).toBeNull();
      expect(r.issues.length).toBeGreaterThan(0);
    }
  });

  it("21 the blank template parses (headers + one linked example row each)", () => {
    const r = parseWorkbook(buildTemplateWorkbook());
    expect(r.issues, firstIssue(r)).toEqual([]);
    expect(r.dataset!.campaigns[0]!.campaign_id).toBe("C01");
    const o = run(buildTemplateWorkbook()); assertClean(o);
  });

  it("22 campaign status is case-insensitive", () => {
    const s = sheets(); const c = s["Campaigns"]!;
    if (col(c, "status") < 0) { (c[0] as unknown[]).push("status"); for (const r of c.slice(1)) r.push("active"); }
    c[1]![col(c, "status")] = "Paused";
    expect(run(toBuf(s)).r.dataset!.campaigns[0]!.status).toBe("paused");
  });
});

describe("date text parsing", () => {
  it.each([
    ["2025-04-12", "2025-04-12T00:00:00"], ["2025/4/12 18:30", "2025-04-12T18:30:00"], ["12/04/2025", "2025-04-12T00:00:00"],
    ["12-04-2025 6:30 pm", "2025-04-12T18:30:00"], ["12 Apr 2025", "2025-04-12T00:00:00"], ["Apr 12, 2025", "2025-04-12T00:00:00"],
    ["12th April 2025 10:05", "2025-04-12T10:05:00"], ["2025-04-12T10:00:00+05:30", "2025-04-12T10:00:00"],
  ])("%s → %s", (input, want) => expect(parseDateText(input)).toBe(want));
  it.each(["31/02/2025", "13/13/2025", "sometime", "2025-04-12 25:00"])("%s is rejected", (input) => expect(parseDateText(input)).toBeNull());
});

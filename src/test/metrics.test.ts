import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Dataset } from "@/lib/data/types";
import { computeSnapshot } from "@/lib/metrics";

const original = JSON.parse(readFileSync("src/test/fixtures/campusfest-2025.json", "utf8")) as Dataset;
const clone = () => structuredClone(original);
const full = (d: Dataset) => computeSnapshot(d, d.event.history_end);

describe("original workbook reference metrics", () => {
  it("matches the independently checked attendee, registration, funnel and spend totals", () => {
    const s = full(original);
    expect(s.totals.attended).toBe(2050);
    expect(s.walkIns).toBe(125);
    expect(s.attendedRegistered).toBe(1925);
    expect(s.totals.registered).toBe(2800);
    expect(s.totals.identified).toBe(3625);
    expect(s.totals.confirmed).toBe(2500);
    expect(s.totals.cancelled).toBe(183);
    expect(s.totals.spend).toBe(274000);
    expect(s.totalsRates.costPerAttendee).toBeCloseTo(274000 / 2050, 10);
    expect(s.totalsRates.showUp).toBeCloseTo(1925 / 2800, 10);
    expect(s.dayVisitors.map((d) => d.visitors)).toEqual([1430, 1345]);
    expect(s.peakDayShare).toBeCloseTo(1430 / 2050, 10);
  });

  it("uses the target version in force on the selected date", () => {
    expect(computeSnapshot(original, "2025-03-14").target?.target_version).toBe("Attendee launch plan");
    expect(computeSnapshot(original, "2025-03-15").target?.target_version).toBe("Attendee revised plan");
    expect(computeSnapshot(original, "2025-01-14").target).toBeNull();
  });

  it("keeps campaign cost and decision rules tied to the same data", () => {
    const s = full(original);
    const referrals = s.campaigns.find((c) => c.campaign_id === "C05");
    const creators = s.campaigns.find((c) => c.campaign_id === "C03");
    expect(referrals?.funnel.attended).toBe(275);
    expect(referrals?.rates.costPerAttendee).toBeCloseTo(19000 / 275, 10);
    expect(creators?.rates.costPerAttendee).toBeCloseTo(59000 / 175, 10);
    expect(creators?.flag).toBe("stop");
  });
});

describe("changed-data attendee rules", () => {
  it("adds exactly one walk-in for a new external person with verified event-day admission", () => {
    const d = clone();
    d.people.push({ person_id: "AUDIT-P", person_type: "external", first_seen_at: "2025-04-12T09:00:00", first_touch_source: "gate", first_campaign_id: null });
    d.checkins.push({ event_id: "AUDIT-E", person_id: "AUDIT-P", registration_id: null, campaign_id: null, occurred_at: "2025-04-12T11:00:00", result: "admitted", verification: "verified", source: "gate" });
    const s = full(d);
    expect(s.totals.attended).toBe(2051);
    expect(s.walkIns).toBe(126);
    expect(s.dayVisitors[0]?.visitors).toBe(1431);
  });

  it("does not count duplicate IDs or repeat scans as extra unique attendees", () => {
    const d = clone();
    d.people.push({ person_id: "AUDIT-P", person_type: "external", first_seen_at: "2025-04-12T09:00:00", first_touch_source: "gate", first_campaign_id: null });
    const scan = { event_id: "AUDIT-E", person_id: "AUDIT-P", registration_id: null, campaign_id: null, occurred_at: "2025-04-12T11:00:00", result: "admitted", verification: "verified", source: "gate" };
    d.checkins.push(scan, { ...scan }, { ...scan, event_id: "AUDIT-E2", occurred_at: "2025-04-13T11:00:00" });
    const s = full(d);
    expect(s.totals.attended).toBe(2051);
    expect(s.quality.repeatAdmissions).toBe(1201);
    expect(s.quality.duplicateCheckins).toBe(21);
  });

  it("excludes denied, pending, unverified, internal and non-event-day admissions", () => {
    const d = clone();
    const people = ["DENIED", "PENDING", "UNVERIFIED", "INTERNAL", "OUTSIDE"];
    for (const [i, id] of people.entries()) d.people.push({ person_id: id, person_type: id === "INTERNAL" ? "internal" : "external", first_seen_at: "2025-04-01T09:00:00", first_touch_source: "audit", first_campaign_id: null });
    d.checkins.push(
      { event_id: "A1", person_id: "DENIED", registration_id: null, campaign_id: null, occurred_at: "2025-04-12T11:00:00", result: "denied", verification: "verified", source: "gate" },
      { event_id: "A2", person_id: "PENDING", registration_id: null, campaign_id: null, occurred_at: "2025-04-12T11:00:00", result: "pending", verification: "verified", source: "gate" },
      { event_id: "A3", person_id: "UNVERIFIED", registration_id: null, campaign_id: null, occurred_at: "2025-04-12T11:00:00", result: "admitted", verification: "pending", source: "gate" },
      { event_id: "A4", person_id: "INTERNAL", registration_id: null, campaign_id: null, occurred_at: "2025-04-12T11:00:00", result: "admitted", verification: "verified", source: "gate" },
      { event_id: "A5", person_id: "OUTSIDE", registration_id: null, campaign_id: null, occurred_at: "2025-04-14T11:00:00", result: "admitted", verification: "verified", source: "gate" },
    );
    expect(people.length).toBe(5);
    const s = full(d);
    expect(s.totals.attended).toBe(2050);
    expect(s.quality.checkinsOutsideEvent).toBe(1);
    expect(s.quality.checkinsNonExternal).toBe(41);
  });

  it("uses the latest registration status at the as-of date without changing attendance", () => {
    const d = clone();
    const latest = new Map<string, { at: string; status: string }>();
    for (const h of d.history) { const cur = latest.get(h.registration_id); if (!cur || h.effective_at >= cur.at) latest.set(h.registration_id, { at: h.effective_at, status: h.status }); }
    const rid = [...latest].find(([, h]) => h.status === "confirmed")?.[0];
    expect(rid).toBeTruthy();
    d.history.push({ history_id: "AUDIT-H", registration_id: rid!, person_id: d.registrations.find((r) => r.registration_id === rid)!.person_id, effective_at: "2025-04-20T18:00:00", status: "cancelled" });
    const before = full(original);
    const after = full(d);
    expect(after.totals.confirmed).toBe(before.totals.confirmed - 1);
    expect(after.totals.cancelled).toBe(before.totals.cancelled + 1);
    expect(after.totals.attended).toBe(before.totals.attended);
  });

  it("recalculates net spend and cost per attendee after a daily edit, but ignores exact duplicate IDs", () => {
    const d = clone();
    const row = d.daily[0]!;
    row.marketing_spend_inr += 1000;
    d.daily.push({ ...row });
    const s = full(d);
    expect(s.totals.spend).toBe(275000);
    expect(s.totalsRates.costPerAttendee).toBeCloseTo(275000 / 2050, 10);
    expect(s.quality.duplicateDailyRows).toBe(3);
  });
});

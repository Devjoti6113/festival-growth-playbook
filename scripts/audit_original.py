#!/usr/bin/env python3
"""Independent standard-library cross-check of the bundled original dataset.

This deliberately does not import the application's TypeScript metrics. It is a second
implementation for submission verification, not a runtime source of application numbers.
"""
import json
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ds = json.loads((ROOT / "src/test/fixtures/campusfest-2025.json").read_text())
as_of = ds["event"]["history_end"] + "T23:59:59"

def unique(rows, key):
    seen = set()
    out = []
    for row in rows:
        value = row[key]
        if value not in seen:
            seen.add(value)
            out.append(row)
    return out

people = unique(ds["people"], "person_id")
daily = unique(ds["daily"], "activity_id")
registrations = unique(ds["registrations"], "registration_id")
history = unique(ds["history"], "history_id")
checkins = unique(ds["checkins"], "event_id")
external = {p["person_id"] for p in people if p["person_type"] == "external"}
first_touch = {p["person_id"]: p.get("first_campaign_id") for p in people}
identified = {p["person_id"] for p in people if p["person_id"] in external and p["first_seen_at"] <= as_of}
reg_campaign = {}
for r in sorted(registrations, key=lambda x: x["registered_at"]):
    if r["registered_at"] <= as_of and r["person_id"] in external and r["person_id"] not in reg_campaign:
        reg_campaign[r["person_id"]] = r.get("campaign_id")
registered = set(reg_campaign)

latest = {}
for h in history:
    if h["effective_at"] <= as_of:
        old = latest.get(h["registration_id"])
        if old is None or h["effective_at"] >= old["effective_at"]:
            latest[h["registration_id"]] = h
status_by_person = {}
reg_by_id = {r["registration_id"]: r for r in registrations}
for rid, h in latest.items():
    r = reg_by_id.get(rid)
    if not r or r["person_id"] not in external or r["registered_at"] > as_of:
        continue
    old = status_by_person.get(r["person_id"])
    if old is None or h["effective_at"] >= old["effective_at"]:
        status_by_person[r["person_id"]] = h

start_day = ds["event"]["event_starts_at"][:10]
end_day = ds["event"]["event_ends_at"][:10]
attended = set()
days = defaultdict(set)
for c in checkins:
    day = c["occurred_at"][:10]
    if c["occurred_at"] <= as_of and c["result"] == "admitted" and c["verification"] == "verified" and c.get("person_id") in external and start_day <= day <= end_day:
        attended.add(c["person_id"])
        days[day].add(c["person_id"])

spend_by_campaign = defaultdict(float)
spend = 0
for d in daily:
    if d["activity_date"] <= ds["event"]["history_end"]:
        spend += d["marketing_spend_inr"]
        spend_by_campaign[d["campaign_id"]] += d["marketing_spend_inr"]
attended_by_campaign = defaultdict(int)
for pid in attended:
    cid = reg_campaign.get(pid) or first_touch.get(pid)
    attended_by_campaign[cid or "UNATTRIBUTED"] += 1

result = {
    "identified": len(identified),
    "registered": len(registered),
    "confirmed": sum(h["status"] == "confirmed" for h in status_by_person.values()),
    "cancelled": sum(h["status"] == "cancelled" for h in status_by_person.values()),
    "attended": len(attended),
    "walk_ins": len(attended - registered),
    "attended_registered": len(attended & registered),
    "net_spend_inr": spend,
    "cost_per_attendee_inr": spend / len(attended),
    "show_up": len(attended & registered) / len(registered),
    "daily_visitors": {day: len(ids) for day, ids in sorted(days.items())},
    "campaigns": {
        c["campaign_id"]: {
            "name": c["campaign_name"],
            "attended": attended_by_campaign[c["campaign_id"]],
            "spend": spend_by_campaign[c["campaign_id"]],
            "cpa": spend_by_campaign[c["campaign_id"]] / attended_by_campaign[c["campaign_id"]],
        } for c in ds["campaigns"]
    },
}
print(json.dumps(result, indent=2))
assert result["attended"] == 2050
assert result["walk_ins"] == 125
assert result["registered"] == 2800
assert result["identified"] == 3625
assert result["net_spend_inr"] == 274000
assert result["confirmed"] == 2500
assert result["daily_visitors"] == {"2025-04-12": 1430, "2025-04-13": 1345}

#!/usr/bin/env python3
"""Generate the exact three-slide PDF from the app's own metrics/planner modules."""
import json
import subprocess
import sys
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.colors import HexColor

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "Devjoti_Datta_CampusFest_Strategy.pdf"
OUT.parent.mkdir(parents=True, exist_ok=True)
data = json.loads(subprocess.check_output(["bun", "scripts/export_submission_data.ts"], cwd=ROOT, text=True))
s, p, bets = data["snapshot"], data["plan"], data["bets"]
W, H = 960, 540
BG, PANEL, ALT = HexColor("#10171E"), HexColor("#18232C"), HexColor("#1D2933")
TEXT, MUTED, GOLD = HexColor("#F1F0E8"), HexColor("#A7B0B7"), HexColor("#E4B54D")
GREEN, RED, BLUE, LINE = HexColor("#70C79D"), HexColor("#E47C69"), HexColor("#78B4D0"), HexColor("#32414B")
FONT, BOLD, DISPLAY = "DejaVu", "DejaVuBold", "DejaVuSerif"
pdfmetrics.registerFont(TTFont(FONT, "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"))
pdfmetrics.registerFont(TTFont(BOLD, "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"))
pdfmetrics.registerFont(TTFont(DISPLAY, "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"))
c = canvas.Canvas(str(OUT), pagesize=(W, H), pageCompression=1)
c.setTitle("CampusFest 2026 Attendee Growth Strategy — Devjoti Datta")
c.setAuthor("Devjoti Datta")
c.setSubject("RISA Labs Growth APM Assignment — Challenge A")

def inr(n): return "—" if n is None else "₹" + f"{n:,.0f}"
def num(n): return f"{n:,.0f}"
def compact(n): return f"{n/1_000_000:.3f}M" if n >= 1_000_000 else num(n)

def rect(x, y, w, h, fill=PANEL, stroke=LINE, radius=7):
    c.setFillColor(fill); c.setStrokeColor(stroke); c.setLineWidth(.6)
    c.roundRect(x, H-y-h, w, h, radius, fill=1, stroke=1)

def txt(x, y, text, size=10, color=TEXT, font=FONT):
    c.setFillColor(color); c.setFont(font, size); c.drawString(x, H-y-size, text)

def right(x, y, text, size=10, color=TEXT, font=FONT):
    c.setFillColor(color); c.setFont(font, size); c.drawRightString(x, H-y-size, text)

def wrap(text, width, size=9, font=FONT):
    lines=[]
    for raw in str(text).split("\n"):
        words=raw.split(); line=""
        if not words: lines.append(""); continue
        for word in words:
            trial=(line+" "+word).strip()
            if line and pdfmetrics.stringWidth(trial,font,size)>width:
                lines.append(line); line=word
            else: line=trial
        lines.append(line)
    return lines

def para(x,y,text,width,size=9,color=MUTED,font=FONT,leading=None,max_lines=None):
    lines=wrap(text,width,size,font)
    if max_lines: lines=lines[:max_lines]
    leading=leading or size*1.3
    for i,line in enumerate(lines): txt(x,y+i*leading,line,size,color,font)
    return len(lines)*leading

def header(kicker,title,subtitle,page):
    txt(32,22,kicker.upper(),8.5,GOLD,BOLD)
    txt(32,40,title,25,TEXT,DISPLAY)
    para(32,73,subtitle,880,9,MUTED)
    right(928,25,f"0{page} / 03",8,MUTED,BOLD)
    c.setStrokeColor(LINE); c.line(32,H-96,928,H-96)

def footer(text,page):
    c.setStrokeColor(LINE); c.line(32,H-518,928,H-518)
    txt(32,522,text,6.5,MUTED)
    right(928,522,"DEVJOTI DATTA · CHALLENGE A · BENGALURU",6.5,GOLD,BOLD)

def background():
    c.setFillColor(BG); c.rect(0,0,W,H,fill=1,stroke=0)
    c.setStrokeColor(HexColor("#17232B")); c.setLineWidth(.3)
    for x in range(0,W,48): c.line(x,0,x,H)
    for y in range(0,H,48): c.line(0,y,W,y)

def table(x,y,widths,headers,rows,font_size=8,row_min=45,padding=7,header_h=25):
    total=sum(widths); rect(x,y,total,header_h,ALT,LINE,4)
    cx=x
    for w,h in zip(widths,headers):
        para(cx+padding,y+8,h,w-2*padding,7,MUTED,BOLD); cx+=w
    cy=y+header_h
    for ri,row in enumerate(rows):
        wrapped=[wrap(str(cell),w-2*padding,font_size,BOLD if ci==0 else FONT) for ci,(cell,w) in enumerate(zip(row,widths))]
        rh=max(row_min,max(len(z) for z in wrapped)*(font_size*1.25)+2*padding)
        rect(x,cy,total,rh,PANEL if ri%2==0 else ALT,LINE,0)
        cx=x
        for ci,(w,lines) in enumerate(zip(widths,wrapped)):
            for li,line in enumerate(lines): txt(cx+padding,cy+padding+li*font_size*1.25,line,font_size,TEXT if ci==0 else MUTED,BOLD if ci==0 else FONT)
            cx+=w
        cy+=rh
    return cy

# ---- Slide 1 ----
background(); header("How high can you aim?","A credible path to 3,201 attendees","CampusFest 2026 · fixed ₹3,00,000 budget · unique external people with admitted + verified event-day scans",1)
right(928,44,"DEVJOTI DATTA",11,GOLD,BOLD)
metrics=[("2025 VERIFIED",2050,MUTED),("SAME MIX",p["sameMix"]["attendees"],BLUE),("BASE TARGET",p["base"]["attendees"],TEXT),("STRETCH TARGET",p["stretch"]["attendees"],GOLD)]
for i,(label,value,color) in enumerate(metrics):
    x=32+i*227; rect(x,108,214,68,PANEL)
    txt(x+12,119,label,7.5,MUTED,BOLD); txt(x+12,137,num(value),25,color,DISPLAY)
    if i>=2: right(x+202,151,f"{(value/2050-1)*100:+.1f}% vs 2025",7.5,GREEN,BOLD)
show=s["totalsRates"]["showUp"]; idreg=s["totalsRates"]["identifiedToRegistered"]
base_reg=(p["base"]["attendees"]-s["walkIns"])/show
stretch_nonrem=p["stretch"]["attendees"]-s["walkIns"]-next(i["attendees"] for i in p["stretch"]["ideas"] if i["key"]=="reminders")
stretch_reg=stretch_nonrem/show
base_id=base_reg/idreg; stretch_id=stretch_reg/idreg
base_sessions=base_id*s["totals"]["sessions"]/s["totals"]["identified"]; stretch_sessions=stretch_id*s["totals"]["sessions"]/s["totals"]["identified"]
base_reach=base_id*s["totals"]["impressions"]/s["totals"]["identified"]; stretch_reach=stretch_id*s["totals"]["impressions"]/s["totals"]["identified"]
funnel_rows=[
    ["Reach / impressions",compact(s["totals"]["impressions"]),compact(base_reach),compact(stretch_reach)],
    ["Landing sessions",num(s["totals"]["sessions"]),num(base_sessions),num(stretch_sessions)],
    ["Identified external",num(s["totals"]["identified"]),num(base_id),num(stretch_id)],
    ["Registered external",num(s["totals"]["registered"]),num(base_reg),num(stretch_reg)],
    ["Attended with registration",num(s["attendedRegistered"]),num(p["base"]["attendees"]-s["walkIns"]),num(stretch_nonrem)],
    ["Walk-ins + total",f'{s["walkIns"]} → {num(s["totals"]["attended"])}',f'{s["walkIns"]} → {num(p["base"]["attendees"])}',f'{s["walkIns"]} → {num(p["stretch"]["attendees"])}'],
]
txt(32,190,"FUNNEL MODEL · 2025 ACTUAL → 2026 EQUIVALENTS",8,GOLD,BOLD)
table(32,204,[250,210,210,210],["STAGE","2025 OBSERVED","2026 BASE","2026 STRETCH"],funnel_rows,7.4,23,6,21)
txt(32,394,"Reach equivalents hold blended 2025 conversion rates; base uses response curves. Stretch reminders lift attendance, not registrations.",6.6,MUTED)
# Audience potential and city/capacity fit
cs={x["campaign_id"]:x for x in s["campaigns"]}
def group(ids):
    identified=sum(cs[i]["funnel"]["identified"] for i in ids); attended=sum(cs[i]["funnel"]["attended"] for i in ids); spend=sum(cs[i]["funnel"]["spend"] for i in ids)
    return identified,attended,spend/attended
rows=[]
for label,ids,reason in [
    ("Peer + ambassadors",["C05","C01"],"Low CPA; trusted student distribution"),
    ("Clubs + communities",["C04","C07"],"Best show-up; group attendance"),
    ("High-intent search",["C06"],"₹72 CPA; capture existing demand"),
    ("Paid + creators",["C02","C03"],"Reach is costly; test, do not scale"),
]:
    ident,att,cpa=group(ids); rows.append([label,num(ident),num(att),inr(cpa),reason])
table(32,418,[145,75,70,75,230],["AUDIENCE","POOL*","ATTEND.","CPA","WHY"],rows,6.5,20,5,18)
rect(636,418,292,130,PANEL)
txt(648,429,"WHY BENGALURU + CAPACITY",8,GOLD,BOLD)
para(648,444,"Higher-education density, technology/startup networks and expanding metro access fit peer, club and community distribution. City-market size is not inferred from the workbook.",268,7.2,MUTED)
para(648,481,f'Peak day = {s["peakDayShare"]*100:.1f}% of unique attendees. 3,000/day ÷ {s["peakDayShare"]*100:.1f}% = {num(p["capacity"]["uniqueLimit"])} unique capacity; stretch {num(p["stretch"]["attendees"])} is demand-limited.',268,7.2,TEXT,BOLD)
footer("*Pool = observed 2025 identified people, not a claimed city-market estimate. Sources: assignment workbook; Bangalore University; Invest Karnataka; PM India Metro Phase 3.",1)
c.showPage()

# ---- Slide 2 ----
background(); header("Where will you place your bets?","Five ranked bets; every rupee has a job","Priority = impact × confidence × speed ÷ cost (1–5). Contributions are model outputs; confidence/speed are explicit judgement assumptions.",2)
bykey={b["key"]:b for b in bets}
ordered=bets
rows=[]
short_test={
 "reallocation":"Two weekly spend tranches; compare marginal CPA + show-up. KPI: verified attendees/₹1,000.",
 "reminders":"Random 10% confirmed-registrant holdout. KPI: show-up lift, incremental CPA, opt-outs.",
 "referral":"Unique referral cohorts; reward only verified entry. KPI: referral CPA, show-up, fraud.",
 "clubs":"Matched club pilots vs non-pilot clubs. KPI: activated clubs, registrations/club, CPA, show-up.",
 "winback":"Message/holdout split over two waves. KPI: recovery, verified entry, CPA, opt-outs.",
}
for i,b in enumerate(ordered,1):
    why={
     "reallocation":f'Move from STOP campaigns; {num(p["sameMix"]["attendees"])} same-mix → {num(p["base"]["attendees"])} base.',
     "reminders":f'3,125 planned registrants × 8-point lift assumption; observed show-up {show*100:.1f}%.',
     "referral":"₹25,000 ÷ (₹69 referral CPA × 1.30 reward-cost factor).",
     "clubs":"₹35,000 ÷ (₹81 partnership CPA × 1.25 new-channel factor).",
     "winback":"300 recoverable people × 25% recovery × 68.8% show-up.",
    }[b["key"]]
    resource={
     "reallocation":"₹0 incremental · growth + channel owners · 2 weekly cycles",
     "reminders":f'{inr(b["budget"])} · CRM + creative · build wk 1, run to event',
     "referral":f'{inr(b["budget"])} · referral owner + reward tracking · launch wk 1',
     "clubs":f'{inr(b["budget"])} · partnerships + coordinators · pilot wk 1–2',
     "winback":f'{inr(b["budget"])} · CRM + support · 2 pre-event waves',
    }[b["key"]]
    rows.append([f'#{i} {b["name"]}\n{why}',f'+{num(b["contribution"])} attendees\nScore {b["score"]}\nI/C/S/cost {b["impact"]}/{b["confidence"]}/{b["speed"]}/{b["cost"]}',resource,short_test[b["key"]]])
end=table(32,110,[310,145,205,236],["CONCEPT + EVIDENCE","CONTRIBUTION + PRIORITY","BUDGET · RESOURCES · TIMING","TEST + KPIs"],rows,7.4,66,7,24)
rect(32,end+8,896,48,ALT,GOLD)
para(42,end+17,"DOUBLE DOWN: reallocation, reminders and referrals. CONTROLLED PILOTS: club passes; small win-back test. AVOID: scaling Creator Partners (₹337 CPA) or Paid Social (₹274) before pilot CPA ≤₹110; never reward unverified sign-ups.",876,7.6,TEXT,BOLD)
para(42,end+37,"Overlap guard: ideas are not added to base independently. Their ₹80,000 replaces core campaign spend; stretch reconciles ₹2,20,000 campaigns + ₹80,000 ideas = ₹3,00,000.",876,6.8,MUTED)
footer("All figures from original 2025 workbook through 20 Apr 2025. Forecasts are editable assumptions, not observed outcomes.",2)
c.showPage()

# ---- Slide 3 ----
background(); header("How will you know what’s working?","Leading signals trigger scale, change or stop","Review each weekly cohort and event-day check-ins. Actions below are proposed operating rules, not claims of causality.",3)
rows=[]
thresholds={
 "reallocation":("Weekly registrations/₹1,000; marginal CPA","Pilot CPA ≤₹110 + show-up ≥70%: release next tranche","₹110–₹300 or weak show-up: revise mix / creative","CPA ≥₹300 or show-up ≤40% after 2 cohorts: cut"),
 "reminders":("Confirmation response, calendar saves, opt-outs","Lift ≥+8 pts + CPA ≤₹110: expand segments","+3 to <+8 pts: retime, resegment, rewrite","<+3 pts after 2 batches or opt-outs >2%: stop"),
 "referral":("Shares/registrant; verified referrals/advocate","CPA ≤₹110 + show-up ≥70%: raise reward pool","₹110–₹300: revise reward / advocate prompt","CPA ≥₹300, show-up ≤40%, or fraud >5%: stop"),
 "clubs":("Activated clubs; registrations/coordinator","CPA ≤₹110 + show-up ≥70%: add matched clubs","₹110–₹300: change coordinator / group offer","CPA ≥₹300 or show-up ≤40% after 2 cohorts: stop"),
 "winback":("Reactivated registrations/100 contacted","Recovery ≥25% + CPA ≤₹110: second lookalike pool","10–25%: revise offer or segment","<10% after 2 waves or opt-outs >2%: stop"),
}
risk={
 "reallocation":"Diminishing returns; shared audiences",
 "reminders":"Message fatigue; lift is assumed",
 "referral":"Fraud; overlap with organic invites",
 "clubs":"Coordinator dependence; partnership overlap",
 "winback":"Small/stale pool; reminder overlap",
}
for b in ordered:
    early,scale,change,stop=thresholds[b["key"]]
    rows.append([f'{b["name"]}\nRisk: {risk[b["key"]]}',early,scale,change,stop])
end=table(32,110,[205,165,177,174,175],["CRITICAL VARIABLE + RISK","EARLY SIGNAL","SCALE → ACTION","CHANGE → ACTION","STOP → ACTION"],rows,7.1,61,7,24)
rect(32,end+8,896,49,ALT,BLUE)
txt(42,end+17,"DASHBOARD + AI OPERATING LOOP",7.5,BLUE,BOLD)
para(42,end+30,"As-of date → target/funnel gap → campaign flag → assigned task + deadline → changed Excel/data edit → shared recalculation. Analyst shows tool inputs and formulas, separates evidence/assumptions, asks confirmation before tasks, and says “insufficient data” for demographics, causality or missing colleges.",874,7.1,TEXT)
footer("Attendee definition and thresholds stay consistent across Overview, Campaigns, Diagnose, Planner, Strategy, Tasks, Data and the AI analyst.",3)
c.showPage()
c.save()
print(OUT)

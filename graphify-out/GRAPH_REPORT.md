# Graph Report - -  (2026-12-01)

## Corpus Check
- Corpus is ~2,281 words - fits in a single context window. You may not need a graph.

## Summary
- 27 nodes · 64 edges · 7 communities (4 shown, 3 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 2 edges (avg confidence: 0.85)
- Token cost: 106,330 input · 0 output

## Community Hubs (Navigation)
- Summary & Reporting
- Main Exam Stopwatch
- Station Timing & Air Stations
- Grading & Statistics
- Page & Copy Helpers
- Station 1 Deployment & Rescue
- Station 5 Saws & Kit 2000

## God Nodes (most connected - your core abstractions)
1. `מערכת בוחן תחנות מבצעית - לוחמי אש (Firefighter Practical Station Exam System)` - 16 edges
2. `copyToWhatsApp()` - 11 edges
3. `finishStation()` - 10 edges
4. `finishExam()` - 9 edges
5. `startMainTimer()` - 6 edges
6. `Station grade scale 1-5 (default 5, 0 = unset)` - 6 edges
7. `formatTime()` - 5 edges
8. `formatMainTime()` - 5 edges
9. `pauseMainTimer()` - 5 edges
10. `resetAllTimers()` - 5 edges

## Surprising Connections (you probably didn't know these)
- `מערכת בוחן תחנות מבצעית - לוחמי אש (Firefighter Practical Station Exam System)` --references--> `calculateStats()`  [EXTRACTED]
  ‎⁨מערכת_בוחן_תחנות_מעשי_-_לוחמי_אש⁩.html → ‎⁨מערכת_בוחן_תחנות_מעשי_-_לוחמי_אש⁩.html  _Bridges community 4 → community 3_
- `מערכת בוחן תחנות מבצעית - לוחמי אש (Firefighter Practical Station Exam System)` --references--> `copyToWhatsApp()`  [EXTRACTED]
  ‎⁨מערכת_בוחן_תחנות_מעשי_-_לוחמי_אש⁩.html → ‎⁨מערכת_בוחן_תחנות_מעשי_-_לוחמי_אש⁩.html  _Bridges community 4 → community 0_
- `מערכת בוחן תחנות מבצעית - לוחמי אש (Firefighter Practical Station Exam System)` --references--> `finishStation()`  [EXTRACTED]
  ‎⁨מערכת_בוחן_תחנות_מעשי_-_לוחמי_אש⁩.html → ‎⁨מערכת_בוחן_תחנות_מעשי_-_לוחמי_אש⁩.html  _Bridges community 4 → community 2_
- `מערכת בוחן תחנות מבצעית - לוחמי אש (Firefighter Practical Station Exam System)` --references--> `pauseMainTimer()`  [EXTRACTED]
  ‎⁨מערכת_בוחן_תחנות_מעשי_-_לוחמי_אש⁩.html → ‎⁨מערכת_בוחן_תחנות_מעשי_-_לוחמי_אש⁩.html  _Bridges community 4 → community 1_
- `מערכת בוחן תחנות מבצעית - לוחמי אש (Firefighter Practical Station Exam System)` --references--> `תחנה 1: פריסה, חדירה וחילוץ (Deployment, Entry & Rescue)`  [EXTRACTED]
  ‎⁨מערכת_בוחן_תחנות_מעשי_-_לוחמי_אש⁩.html → ‎⁨מערכת_בוחן_תחנות_מעשי_-_לוחמי_אש⁩.html  _Bridges community 4 → community 5_

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Main exam timer lifecycle (start/pause/station split/reset)** — __מערכת_בוחן_תחנות_מעשי___לוחמי_אש__startmaintimer, __מערכת_בוחן_תחנות_מעשי___לוחמי_אש__pausemaintimer, __מערכת_בוחן_תחנות_מעשי___לוחמי_אש__finishstation, __מערכת_בוחן_תחנות_מעשי___לוחמי_אש__resetalltimers, __מערכת_בוחן_תחנות_מעשי___לוחמי_אש__totalseconds [INFERRED 0.85]
- **Five practical exam stations** — __מערכת_בוחן_תחנות_מעשי___לוחמי_אש__station1, __מערכת_בוחן_תחנות_מעשי___לוחמי_אש__station2, __מערכת_בוחן_תחנות_מעשי___לוחמי_אש__station3, __מערכת_בוחן_תחנות_מעשי___לוחמי_אש__station4, __מערכת_בוחן_תחנות_מעשי___לוחמי_אש__station5 [EXTRACTED 1.00]
- **Exam result reporting flow (summary, WhatsApp, print)** — __מערכת_בוחן_תחנות_מעשי___לוחמי_אש__finishexam, __מערכת_בוחן_תחנות_מעשי___לוחמי_אש__summary_panel, __מערכת_בוחן_תחנות_מעשי___לוחמי_אש__copytowhatsapp, __מערכת_בוחן_תחנות_מעשי___לוחמי_אש__whatsapp_summary, __מערכת_בוחן_תחנות_מעשי___לוחמי_אש__print_pdf [INFERRED 0.85]

## Communities (7 total, 3 thin omitted)

### Community 0 - "Summary & Reporting"
Cohesion: 0.43
Nodes (8): copyToWhatsApp(), Fighter details: name/ID, shift/team, exam date, finishExam(), formatMainTime(), formatTime(), Print / save as PDF (print stylesheet hides .no-print), Exam summary panel (סיכום תוצאות בוחן לוחם אש), WhatsApp-formatted exam summary text

### Community 1 - "Main Exam Stopwatch"
Cohesion: 0.70
Nodes (5): pauseMainTimer(), resetAllTimers(), startMainTimer(), Sticky main exam stopwatch (שעון מבחן ראשי), totalSeconds (main exam timer state)

### Community 2 - "Station Timing & Air Stations"
Cohesion: 0.50
Nodes (4): finishStation(), תחנה 3: גליל אוויר (Air Cylinder Replacement), תחנה 4: כריות אוויר (Air Bags - Connect & Operate), stationTimes / stationFinished (per-station state)

### Community 4 - "Page & Copy Helpers"
Cohesion: 1.00
Nodes (3): fallbackCopyText(), מערכת בוחן תחנות מבצעית - לוחמי אש (Firefighter Practical Station Exam System), showCopyAlert()

## Knowledge Gaps
- **3 isolated node(s):** `Station 1 sub-tasks: PPE, 3-inch hose & splitter, 10-floor climb + Cleveland, 1.5 hose + nozzle, forcible entry & door procedure, search & rescue of trapped victim`, `Station 5 sub-tasks: assemble disassembled saws safely and cut elements; spread and cut bars with Kit 2000`, `Print / save as PDF (print stylesheet hides .no-print)`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 3 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `מערכת בוחן תחנות מבצעית - לוחמי אש (Firefighter Practical Station Exam System)` connect `Page & Copy Helpers` to `Summary & Reporting`, `Main Exam Stopwatch`, `Station Timing & Air Stations`, `Grading & Statistics`, `Station 1 Deployment & Rescue`, `Station 5 Saws & Kit 2000`?**
  _High betweenness centrality (0.424) - this node is a cross-community bridge._
- **What connects `Station 1 sub-tasks: PPE, 3-inch hose & splitter, 10-floor climb + Cleveland, 1.5 hose + nozzle, forcible entry & door procedure, search & rescue of trapped victim`, `Station 5 sub-tasks: assemble disassembled saws safely and cut elements; spread and cut bars with Kit 2000`, `Print / save as PDF (print stylesheet hides .no-print)` to the rest of the system?**
  _3 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Why does `copyToWhatsApp()` connect `Summary & Reporting` to `Main Exam Stopwatch`, `Station Timing & Air Stations`, `Grading & Statistics`, `Page & Copy Helpers`?**
  _High betweenness centrality (0.200) - this node is a cross-community bridge._
- **Why does `finishExam()` connect `Summary & Reporting` to `Main Exam Stopwatch`, `Station Timing & Air Stations`, `Grading & Statistics`, `Page & Copy Helpers`?**
  _High betweenness centrality (0.125) - this node is a cross-community bridge._
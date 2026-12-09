# SUBMIT: P3 Late delivery report

## How to run
```
npm install && npm start
```
Then open **http://localhost:3000** (needs Node 18+). The built React client is committed in `client/dist`, so no build step is needed.
To rebuild the UI after editing it: `npm run build:client`. Tests: `npm test`.

## Assumptions I made
1. **Report date = 2026-12-08, end of day (23:59).** A delivery stamped after that has not happened yet as of the report, so it counts as undelivered.
2. **"Due"** = the shipment's effective deadline is on or before the report date. Later ones are excluded (shown as `notYetDue` in the API). In this data all 34 shipments are due.
3. **On time** = delivered at or before the deadline. Exactly equal (SF4100, 23:59 = 23:59) is on time.
4. **Breached** = due AND (delivered after the deadline OR not delivered yet). Blank `delivered_at` past the deadline is a breach. So due = on time + breached.
5. **Holidays:** if `promised_by` falls on a hub's holiday, the deadline moves to the *next non-holiday day at the same time* (e.g. 12-06 23:59 -> 12-07 23:59). Holidays are per hub, so PNQ-HADP and BLR-KORA are shifted, BLR-WHFD is not.
6. **Date format:** SF4101's `04/12/2026 18:30` is read as DD/MM/YYYY (4 Dec), the only reading that fits its created/promised dates.
7. **Times are naive local times** (no timezone conversion).
8. **Dirty data is kept, not deleted, and flagged** in the "Data notes" section of the page:
   - SF4103: `promised_by` is before `created_at`. Kept as given; it is breached either way.
   - SF4009 (BLR-KORA) and SF4010 (PNQ-HADP) show deliveries on 12-06, a hub holiday. Kept as recorded and flagged. Neither changes its on-time/late result except SF4009, which is on time under both readings of the deadline.
9. Hub names are trimmed and upper-cased; duplicate `shipment_id`s would be ignored after the first (none exist).
10. Breach % = breached / due, rounded to 1 decimal. Hubs are sorted worst first.

Result for 2026-12-08: PNQ-HADP 8/10 (80%), BLR-WHFD 8/12 (66.7%), BLR-KORA 7/12 (58.3%).

## One thing the AI got wrong and how I caught it
The AI wrote the test script as `node --test server/`. On Node 22 that runs *every* file in the folder, including `index.js`, which starts the web server and never exits, so `npm test` hung until the tool timed out. I caught it because the command never returned. Fix: point at the test file only, `node --test server/report.test.js`.

## One bug I hit and how I fixed it
My `postinstall` hook that built the client (`npm --prefix client install && ...`) recursed endlessly on Windows and failed with EPERM errors, so `client/dist` was never created and the server crashed with ENOENT. I removed the hook, committed the pre-built `client/dist`, and added an explicit `npm run build:client` script instead. (Also: the CSV has Windows `\r\n` line endings; the parser splits on `\r?\n` so the last column is not polluted with `\r`.)

## What I would do with more time
- Handle weekends / a fuller holiday calendar and per-hub working days.
- Treat holiday deliveries and promised-before-created rows as a configurable policy instead of just flagging.
- Upload a CSV from the UI, per-shipment drill-down table per hub, CSV export.
- Use a real CSV parser (quoted fields) and add more tests plus a UI test.

// Core logic. All timestamps are handled as naive "YYYY-MM-DD HH:MM" strings
// (no timezone conversion), so string comparison == chronological comparison.
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data'); // relative to repo, not laptop
const DEFAULT_REPORT_DATE = '2026-12-08';

const pad = (n) => String(n).padStart(2, '0');

// Accepts "YYYY-MM-DD HH:MM" and "DD/MM/YYYY HH:MM". Returns normalised string or null.
function normaliseTs(raw) {
  const s = (raw || '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]} ${pad(m[4])}:${m[5]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2})/); // day first (India)
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])} ${pad(m[4])}:${m[5]}`;
  return 'INVALID:' + s;
}

function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
  const header = lines.shift().split(',').map((h) => h.trim());
  return lines.map((l) => {
    const cells = l.split(',');
    const row = {};
    header.forEach((h, i) => (row[h] = (cells[i] ?? '').trim()));
    return row;
  });
}

function parseHolidays(text) {
  const map = {}; // hub -> Set of YYYY-MM-DD
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const [hub, date] = t.split(/\s+/);
    if (!hub || !date) continue;
    (map[hub.toUpperCase()] ??= new Set()).add(date);
  }
  return map;
}

function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

// If the promised day is a hub holiday, the deadline rolls to the next non-holiday
// day at the same clock time.
function effectiveDeadline(promised, hubHolidays) {
  let [date, time] = promised.split(' ');
  while (hubHolidays && hubHolidays.has(date)) date = addDays(date, 1);
  return `${date} ${time}`;
}

function buildReport(shipmentsCsv, holidaysTxt, reportDate = DEFAULT_REPORT_DATE) {
  const rows = parseCsv(shipmentsCsv);
  const holidays = parseHolidays(holidaysTxt);
  const asOf = `${reportDate} 23:59`; // end of the report day
  const issues = [];
  const seen = new Set();
  const hubs = {};
  const details = [];

  for (const r of rows) {
    const id = r.shipment_id;
    if (!id) { issues.push({ shipment_id: '(blank)', issue: 'Missing shipment_id, row skipped' }); continue; }
    if (seen.has(id)) { issues.push({ shipment_id: id, issue: 'Duplicate shipment_id, later row ignored' }); continue; }
    seen.add(id);

    const hub = (r.hub || '').trim().toUpperCase();
    const created = normaliseTs(r.created_at);
    const promised = normaliseTs(r.promised_by);
    let delivered = normaliseTs(r.delivered_at);

    if (!hub || !promised || promised.startsWith('INVALID')) {
      issues.push({ shipment_id: id, issue: 'Missing/invalid hub or promised_by, row skipped' });
      continue;
    }
    if (delivered && delivered.startsWith('INVALID')) {
      issues.push({ shipment_id: id, issue: `Unreadable delivered_at "${r.delivered_at}", treated as not delivered` });
      delivered = null;
    }
    if (r.delivered_at && /^\d{1,2}\//.test(r.delivered_at)) {
      issues.push({ shipment_id: id, issue: `delivered_at "${r.delivered_at}" is DD/MM/YYYY, read as ${delivered}` });
    }
    if (created && !created.startsWith('INVALID') && promised < created) {
      issues.push({ shipment_id: id, issue: `promised_by (${promised}) is before created_at (${created}); kept as given` });
    }

    const hubHol = holidays[hub];
    const deadline = effectiveDeadline(promised, hubHol);
    if (deadline !== promised) {
      issues.push({ shipment_id: id, issue: `Promised day is a ${hub} holiday; deadline moved ${promised} -> ${deadline}` });
    }
    if (delivered && hubHol && hubHol.has(delivered.slice(0, 10))) {
      issues.push({ shipment_id: id, issue: `Delivered on a ${hub} holiday (${delivered}) although hub does not deliver; kept as recorded` });
    }

    const h = (hubs[hub] ??= { hub, due: 0, onTime: 0, breached: 0, notYetDue: 0 });

    // Not due yet: effective deadline is after the report day.
    if (deadline > asOf) { h.notYetDue++; details.push({ shipment_id: id, hub, deadline, delivered, status: 'not_due' }); continue; }

    // A delivery after the report day has not happened as of the report.
    const deliveredByReport = delivered && delivered <= asOf ? delivered : null;
    h.due++;
    let status;
    if (deliveredByReport && deliveredByReport <= deadline) { h.onTime++; status = 'on_time'; }
    else { h.breached++; status = deliveredByReport ? 'late' : 'undelivered'; }
    details.push({ shipment_id: id, hub, deadline, delivered: deliveredByReport, status });
  }

  const hubRows = Object.values(hubs)
    .map((h) => ({ ...h, breachPct: h.due ? Math.round((h.breached / h.due) * 1000) / 10 : 0 }))
    .sort((a, b) => b.breachPct - a.breachPct || a.hub.localeCompare(b.hub)); // worst first

  const totals = hubRows.reduce(
    (t, h) => ({ due: t.due + h.due, onTime: t.onTime + h.onTime, breached: t.breached + h.breached }),
    { due: 0, onTime: 0, breached: 0 }
  );
  totals.breachPct = totals.due ? Math.round((totals.breached / totals.due) * 1000) / 10 : 0;

  return { reportDate, hubs: hubRows, totals, issues, details };
}

function loadReport(reportDate) {
  const s = fs.readFileSync(path.join(DATA_DIR, 'p3_shipments.csv'), 'utf8');
  const h = fs.readFileSync(path.join(DATA_DIR, 'p3_holidays.txt'), 'utf8');
  return buildReport(s, h, reportDate);
}

module.exports = { buildReport, loadReport, normaliseTs, effectiveDeadline, DEFAULT_REPORT_DATE };

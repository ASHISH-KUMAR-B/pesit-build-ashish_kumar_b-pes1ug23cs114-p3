const test = require('node:test');
const assert = require('node:assert');
const { normaliseTs, effectiveDeadline, buildReport } = require('./report');

test('parses ISO and DD/MM/YYYY timestamps', () => {
  assert.strictEqual(normaliseTs('2026-12-04 09:00'), '2026-12-04 09:00');
  assert.strictEqual(normaliseTs('04/12/2026 18:30'), '2026-12-04 18:30');
  assert.strictEqual(normaliseTs(''), null);
});

test('holiday rolls deadline to next working day', () => {
  const hol = new Set(['2026-12-06']);
  assert.strictEqual(effectiveDeadline('2026-12-06 23:59', hol), '2026-12-07 23:59');
  assert.strictEqual(effectiveDeadline('2026-12-05 23:59', hol), '2026-12-05 23:59');
});

const csv = (rows) => 'shipment_id,hub,created_at,promised_by,delivered_at\r\n' + rows.join('\r\n') + '\r\n';

test('exactly at promised time is on time; blank delivery past deadline is breach', () => {
  const r = buildReport(csv([
    'A,H1,2026-12-01 10:00,2026-12-03 23:59,2026-12-03 23:59',
    'B,H1,2026-12-01 10:00,2026-12-03 23:59,',
  ]), '', '2026-12-08');
  assert.deepStrictEqual([r.hubs[0].due, r.hubs[0].onTime, r.hubs[0].breached], [2, 1, 1]);
});

test('not yet due shipments are excluded; delivery after report day counts as undelivered', () => {
  const r = buildReport(csv([
    'A,H1,2026-12-01 10:00,2026-12-09 23:59,',
    'B,H1,2026-12-01 10:00,2026-12-08 12:00,2026-12-09 01:00',
  ]), '', '2026-12-08');
  assert.strictEqual(r.hubs[0].due, 1);
  assert.strictEqual(r.hubs[0].breached, 1);
  assert.strictEqual(r.hubs[0].notYetDue, 1);
});

test('holiday shifts deadline so a next-day delivery is on time', () => {
  const r = buildReport(csv(['A,H1,2026-12-04 10:00,2026-12-06 23:59,2026-12-07 10:00']), 'H1 2026-12-06', '2026-12-08');
  assert.strictEqual(r.hubs[0].onTime, 1);
});

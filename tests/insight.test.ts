import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alerts, availableRoomNights, kpis, parseDailyCsv } from '../src/modules/insight/metrics';
import { readConfig } from '../src/modules/insight/config';
import { DEFAULT_CONFIG, samplePeriods } from '../src/modules/insight/sample';

test('occupancy, ADR and RevPAR follow the stated formulas', () => {
  const available = availableRoomNights({ name: 'x', rooms: 110, unavailable: 10 }, 30);
  assert.equal(available, 3000);
  assert.deepEqual(kpis(1500, 15_000_000, available), { occupancy: 50, adrCents: 10_000, revparCents: 5_000 });
  assert.deepEqual(kpis(0, 0, 0), { occupancy: null, adrCents: null, revparCents: null });
});

test('alerts come only from the two periods compared', () => {
  const [previous, current] = samplePeriods(DEFAULT_CONFIG).slice(-2);
  assert.ok(alerts(DEFAULT_CONFIG, previous, current).length > 0);
  assert.deepEqual(alerts(DEFAULT_CONFIG, current, current), []);
});

test('bad settings fall back to the sample configuration', () => {
  assert.deepEqual(readConfig('{"name":"A","rooms":10,"unavailable":10}'), DEFAULT_CONFIG);
  assert.deepEqual(readConfig('not json'), DEFAULT_CONFIG);
  assert.equal(readConfig('{"name":"A","rooms":10,"unavailable":1}').rooms, 10);
});

test('the CSV check reports bad and repeated lines', () => {
  const result = parseDailyCsv('business_date,rooms_sold,room_revenue\n2027-01-01,60,5400.50\n2027-02-30,1,1\n2027-01-01,2,2\n2027-01-02,-1,5');
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].revenueCents, 540_050);
  assert.equal(result.errors.length, 3);
});

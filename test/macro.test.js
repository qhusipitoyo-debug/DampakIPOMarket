import { test } from 'node:test';
import assert from 'node:assert/strict';
import { factorZ, factorElasticities, directionalSignal, TIMEFRAMES } from '../macro-direction.js';

test('factorZ returns finite z for DXY and yield', () => {
  const zdx = factorZ('DX-Y.NYB');
  const ztx = factorZ('^TNX');
  assert.ok(zdx !== null && Number.isFinite(zdx));
  assert.ok(ztx !== null && Number.isFinite(ztx));
});

test('factorElasticities returns finite betaYield and betaDxy', () => {
  const e = factorElasticities();
  assert.ok(Number.isFinite(e.betaYield));
  assert.ok(Number.isFinite(e.betaDxy));
});

test('directionalSignal for GOLD/H4 is ok with rr >= 1.4 and confidence >= 45', () => {
  const s = directionalSignal({ symbol: 'GOLD', timeframe: 'H4' });
  assert.ok(s.ok, `expected ok, got ${s.reason || 'filter gagal'}`);
  assert.ok(s.rr >= 1.4);
  assert.ok(s.confidence >= 45);
  // BUY (macroBias >= 0): tp above entry, sl below entry
  assert.ok(s.tp > s.entry && s.sl < s.entry);
});

test('directionalSignal rejects insufficient asset data', () => {
  const s = directionalSignal({ symbol: 'SPCX', timeframe: 'H4' });
  assert.ok(!s.ok);
  assert.equal(s.reason, 'no-asset-data');
});

test('TIMEFRAMES lists the supported timeframes', () => {
  assert.deepEqual(TIMEFRAMES, ['M15', 'H1', 'H4', 'D1', 'W1', 'MN1']);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spreadStats, composeSignal, spreadTrade, SYMBOLS } from '../pair-signals.js';
import { isBlocked } from '../pair-calendar.js';

test('spreadStats computes OLS beta and z for a MEAN_REVERT pair', () => {
  const s = spreadStats(['GOLD', 'ETH']);
  assert.ok(s, 'spread stats available');
  assert.ok(typeof s.beta === 'number');
  assert.ok(Number.isFinite(s.z));
  assert.equal(s.regime, 'MEAN_REVERT');
  assert.ok(s.halfLifeH > 0);
});

test('composeSignal emits a valid signal when regime is MEAN_REVERT, rr >= minRR and conf >= 45', () => {
  const c = composeSignal({ symbols: ['GOLD', 'ETH'], calendar: { isBlocked: () => null } });
  assert.ok(c.ok, `expected ok, got ${c.reason}`);
  assert.ok(c.confidence >= 45);
  assert.ok(c.rr >= 1.0);
  assert.ok(c.trade.entryA > 0 && c.trade.entryB > 0);
  // BUY (z < 0): TP below entry, SL above entry
  assert.ok(c.trade.tpA < c.trade.entryA && c.trade.slA > c.trade.entryA);
  assert.ok(c.trade.tpB > c.trade.entryB && c.trade.slB < c.trade.entryB);
});

test('composeSignal rejects EXTREME regime pairs', () => {
  const c = composeSignal({ symbols: ['BTC', 'ETH'], calendar: { isBlocked: () => null } });
  assert.ok(!c.ok);
  assert.equal(c.reason, 'regime');
});

test('spreadTrade for SHORT_SPREAD (z>0) sells A and buys B', () => {
  // find a pair with z > 0 among MEAN_REVERT pairs
  let found = null;
  for (let i = 0; i < SYMBOLS.length; i++) for (let j = i + 1; j < SYMBOLS.length; j++) {
    const s = spreadStats([SYMBOLS[i], SYMBOLS[j]]);
    if (s && s.regime === 'MEAN_REVERT' && s.z > 0) { found = [SYMBOLS[i], SYMBOLS[j]]; break; }
  }
  if (found) {
    const s = spreadStats(found);
    const t = spreadTrade(s);
    assert.ok(t.shortSpread);
    assert.ok(t.tpA > t.entryA && t.slA < t.entryA);
    assert.ok(t.tpB < t.entryB && t.slB > t.entryB);
  }
});

test('pair-calendar isBlocked returns null for today', () => {
  assert.equal(isBlocked('BTC/ETH'), null);
});

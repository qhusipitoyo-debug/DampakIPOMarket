import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IPO_SUMMARY, IPO_CURVES } from '../ipo_impact_data.js';
import { studyStats, averagePath, eventPhase, eventTilt, marketCard, EVENT_BETA, realizedEventWindow, signalWindowText } from '../ipo-impact.js';

const baseSignal = { ok: true, score: -30, confidence: 58, action: 'SELL',
  entry: 3600, entryLimit: 3604, tp: 3500, sl: 3650, rr: 2,
  atr: 100, components: { macroBias: -40, trend: -25, rev: 10, news: -20 },
  projection: { price: 3550, movePct: -1.4 } };

test('embedded kitpon/UOBKH dataset has all 18 mega IPO events and 31-point curves', () => {
  assert.equal(IPO_SUMMARY.length, 18);
  assert.equal(Object.keys(IPO_CURVES).length, 18);
  for (const c of Object.values(IPO_CURVES)) assert.equal(c.length, 31);
  assert.ok(IPO_SUMMARY.some(r => r[0] === 'BABA') && IPO_SUMMARY.some(r => r[0] === 'ARM'));
});

test('studyStats reproduces the published averages (Day-0 cooling, 1-month recovery)', () => {
  const s = studyStats('SP500');
  assert.equal(s.events, 18);
  assert.ok(Math.abs(s.day0ShockPct - (-0.24)) < 0.02, `day0Shock ${s.day0ShockPct}`);
  assert.ok(s.postDipRecoveryPct > 1, `recovery ${s.postDipRecoveryPct}`);
  const nd = studyStats('NASDAQ');
  assert.ok(nd.milestones.length === 8);
  assert.ok(Math.abs(nd.milestones[7].mean - 3.41) < 0.05);
});

test('DJIA and Composite (ALL) study indices are available alongside SP500/NASDAQ', () => {
  const d = studyStats('DJIA');
  assert.ok(Math.abs(d.day0ShockPct - (-0.20)) < 0.03, `DJIA day0 ${d.day0ShockPct}`);
  assert.ok(d.avgWindowDrawdownPct < 0 && d.avgWindowMaxPct > 0);
  const all = studyStats('ALL');
  assert.equal(all.events, 18);
  assert.ok(all.milestones.every(m => Number.isFinite(m.mean)));
  assert.ok(all.day0ShockPct < 0 && all.postDipRecoveryPct > 0);
  assert.equal(averagePath('ALL').length, 31);
  assert.equal(averagePath('DJIA').length, 31);
});

test('signalWindowText describes the current event phase and the event window bounds', () => {
  const outside = eventPhase('2026-11-20', '2026-09-01T00:00:00Z');
  assert.match(signalWindowText(outside), /(OUTSIDE) · rel H[+-]?\d+ · event window rel -10…\+20 \(IPO 2026-11-20\) · jendela belum dimulai/);
  assert.ok(/ · masa aktif: H[+-]?\d+ \(sekarang\)$/.test(signalWindowText(outside)), 'masa aktif suffix');
  const pre = eventPhase('2026-11-20', '2026-11-10T00:00:00Z');
  assert.match(signalWindowText(pre), /PRE_IPO/);
  assert.ok(!signalWindowText(pre).includes('berlalu'));
  assert.ok(/ · masa aktif: H[+-]?\d+ \(sekarang\)$/.test(signalWindowText(pre)), 'masa aktif suffix');
  const post = eventPhase('2026-11-20', '2027-01-10T00:00:00Z');
  assert.match(signalWindowText(post), /POST_WINDOW · rel H\+[0-9]+ · event window rel -10…\+20 \(IPO 2026-11-20\) · jendela sudah berlalu \(berakhir H\+20 rel IPO\)/);
  assert.match(signalWindowText(post), / · masa aktif: H\+[0-9]+ \(sekarang\)$/);
});

test('realizedEventWindow measures any market from the H-10 baseline without look-ahead', () => {
  const rows = Array.from({ length: 40 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10);
    return { date: d, c: 100 + i };
  });
  const r = realizedEventWindow(rows, '2026-10-20', '2026-10-30');
  assert.ok(r && r.baseC > 0 && r.lastC > r.baseC && r.pct > 0);
  assert.ok(r.lastDate <= '2026-10-30', 'no future rows');
  // Baseline must be the H-10 trading day BEFORE the IPO, not the first row of a long history.
  assert.equal(r.baseDate, '2026-10-06');
});

test('averagePath returns ordered 31 trading-day offsets with p25 <= mean-ish <= p75', () => {
  const p = averagePath('NASDAQ');
  assert.equal(p.length, 31);
  assert.equal(p[0].rel, -10);
  assert.equal(p.at(-1).rel, 20);
  for (const row of p) assert.ok(row.p25 <= row.p75 && row.n === 18);
});

test('eventPhase and eventTilt map the IPO window to risk-off / risk-on tilts', () => {
  const pre = eventPhase('2026-11-20', '2026-11-10');
  const day0 = eventPhase('2026-11-20', '2026-11-20');
  const rec = eventPhase('2026-11-20', '2026-12-10');
  assert.equal(pre.phase, 'PRE_IPO');
  assert.equal(day0.phase, 'DAY_0');
  assert.equal(rec.phase, 'RECOVERY');
  assert.ok(eventTilt(day0).tilt < 0, 'Day-0 cooling → risk-off');
  assert.ok(eventTilt(rec).tilt > 0, 'post-IPO recovery → risk-on');
  assert.equal(eventTilt(eventPhase('2026-11-20', '2027-06-01')).tilt, 0);
});

test('marketCard blends base signal + event tilt with asset beta and emits entry/TP/SL', () => {
  const tilt = { tilt: -25, phase: 'DAY_0', rel: 0, note: 'cooling', index: 'NASDAQ' };
  const gate = { status: 'CLEAR' };
  const tf = { id: 'H4', slATR: 1.2, tpATR: 2.4 };
  const gold = marketCard({ symbol: 'GOLD', base: { ...baseSignal, score: -40 }, tilt, gate, tf, decimals: 2 });
  assert.ok(gold.tiltScore > 0, 'negative event beta flips gold tilt to positive');
  assert.ok(gold.score > -40);
  assert.equal(gold.action, 'SELL');
  assert.ok(gold.tp < gold.entry && gold.sl > gold.entry);
  assert.equal(EVENT_BETA.GOLD, -0.30);
});

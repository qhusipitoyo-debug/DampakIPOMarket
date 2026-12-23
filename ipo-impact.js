// ---- US Mega-IPO event-study overlay (kitpon/UOBKH, 18 events) --------------
// Turns historical index behavior around mega IPOs into a market-wide event tilt,
// then composes BUY/SELL/WAIT market cards with entry / TP / SL.

import { IPO_SUMMARY, IPO_CURVES } from './ipo_impact_data.js';

const mean = (xs) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor((s.length - 1) * p))] : 0; };
const clip = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// trading-day proxy: count weekdays strictly between two ISO dates
const weekdays = (a, b) => {
  const [lo, hi, sgn] = a <= b ? [a, b, 1] : [b, a, -1];
  let n = 0, d = new Date(lo + 'T12:00:00Z');
  const end = new Date(hi + 'T12:00:00Z');
  while (d < end) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) n++; }
  return sgn * n;
};
const relOf = (iso, date) => weekdays(iso, date);

// 10 milestones each for SP500 (2..11), DJIA (12..21), NASDAQ (22..31) in IPO_SUMMARY
const INDICES = ['SP500', 'DJIA', 'NASDAQ'];
const COL = { SP500: { start: 2, day0: 6, m1: 9, min: 10, max: 11 },
              DJIA:  { start: 12, day0: 16, m1: 19, min: 20, max: 21 },
              NASDAQ:{ start: 22, day0: 26, m1: 29, min: 30, max: 31 } };
const EXTREME = Object.fromEntries(INDICES.map(k => [k, { min: COL[k].min, max: COL[k].max }]));

export function studyStats(index = 'NASDAQ') {
  if (index === 'ALL') {
    const parts = INDICES.map(studyStats);
    const avg = (key) => +(parts.reduce((a, p) => a + p[key], 0) / parts.length).toFixed(3);
    return { index: 'ALL', events: 18,
      milestones: parts[0].milestones.map((m, i) => ({ rel: m.rel,
        ...Object.fromEntries(['mean', 'median', 'p25', 'p75', 'upPct'].map(k =>
          [k, +(parts.reduce((a, p) => a + p.milestones[i][k], 0) / parts.length).toFixed(3)])) })),
      day0ShockPct: avg('day0ShockPct'), day0DownRate: avg('day0DownRate'),
      postDipRecoveryPct: avg('postDipRecoveryPct'),
      avgWindowDrawdownPct: avg('avgWindowDrawdownPct'), avgWindowMaxPct: avg('avgWindowMaxPct') };
  }
  const c = COL[index];
  if (!c) return studyStats('NASDAQ');
  const get = (r, k) => r[c.start + k];
  const labels = ['−10', '−5', '−2', '−1', '0', '+3', '+7', '+20'];
  const milestones = labels.map((lab, k) => {
    const v = IPO_SUMMARY.map(r => get(r, k));
    return { rel: lab, mean: +(100 * mean(v)).toFixed(3), median: +(100 * median(v)).toFixed(3),
      p25: +(100 * pct(v, 0.25)).toFixed(3), p75: +(100 * pct(v, 0.75)).toFixed(3),
      upPct: (v.filter(x => x > 0).length / v.length) * 100 | 0 };
  });
  // Day-0 incremental cooling = cumulative(0) - cumulative(-1)
  const shock = IPO_SUMMARY.map(r => get(r, 4) - get(r, 3));
  const recover = IPO_SUMMARY.map(r => get(r, 7) - get(r, 4));
  return {
    index, events: IPO_SUMMARY.length, milestones,
    day0ShockPct: +(100 * mean(shock)).toFixed(3),
    day0DownRate: (shock.filter(x => x < 0).length / shock.length) * 100 | 0,
    postDipRecoveryPct: +(100 * mean(recover)).toFixed(3),
    avgWindowDrawdownPct: +(100 * mean(IPO_SUMMARY.map(r => r[EXTREME[index].min]))).toFixed(3),
    avgWindowMaxPct: +(100 * mean(IPO_SUMMARY.map(r => r[EXTREME[index].max]))).toFixed(3),
  };
}

// Average cumulative path across all 18 events on trading-day offsets [-10..+20]
export function averagePath(index = 'NASDAQ') {
  const cols = index === 'ALL' ? [1, 2, 3] : [({ SP500: 1, DJIA: 2, NASDAQ: 3 })[index] ?? 3];
  const byDay = new Map();
  for (const [ticker, curve] of Object.entries(IPO_CURVES)) {
    for (const row of curve) {
      const rel = row[0];
      if (!byDay.has(rel)) byDay.set(rel, []);
      byDay.get(rel).push(mean(cols.map(i => row[i])));
    }
  }
  return [...byDay.entries()].sort((a, b) => a[0] - b[0]).map(([rel, v]) => ({
    rel, mean: +(100 * mean(v)).toFixed(3), p25: +(100 * pct(v, 0.25)).toFixed(3),
    p75: +(100 * pct(v, 0.75)).toFixed(3), n: v.length,
  }));
}

// Human-readable "masa aktif sinyal" text: current event phase + the event window bounds,
// plus the current position ("masa aktif: H+NN (sekarang)") for real-time reference.
export function signalWindowText(phaseInfo) {
  const { rel, phase, ipoIso } = phaseInfo;
  const tail = phase === 'POST_WINDOW' ? ' · jendela sudah berlalu (berakhir H+20 rel IPO)'
    : phase === 'OUTSIDE' ? ' · jendela belum dimulai' : '';
  const now = `masa aktif: H${rel >= 0 ? '+' : ''}${rel} (sekarang)`;
  return `${phase} · rel H${rel >= 0 ? '+' : ''}${rel} · event window rel -10…+20 (IPO ${ipoIso})${tail} · ${now}`;
}

// Approximate event-window position from IPO date (weekday count; exchange holidays are not excluded).
export function eventPhase(ipoIso, nowIso) {
  const diffDays = (Date.parse(nowIso.slice(0, 10)) - Date.parse(ipoIso.slice(0, 10))) / 86400e3;
  const rel = weekdays(ipoIso.slice(0, 10), nowIso.slice(0, 10));
  const phase = rel < -10 ? 'OUTSIDE'
    : rel < 0 ? 'PRE_IPO'
    : rel === 0 ? 'DAY_0'
    : rel <= 2 ? 'POST_DIP'
    : rel <= 20 ? 'RECOVERY' : 'POST_WINDOW';
  return { rel, phase, diffDays: Math.round(diffDays), ipoIso };
}

// Event tilt in -100..+100 for RISK assets, derived from the study's measured magnitudes.
// GOLD uses a negative event beta (safe-haven inverse tilt).
export const EVENT_BETA = { ANT: 1.40, BTC: 1.00, ETH: 1.20, GOLD: -0.30 };

// Realized cumulative return of ANY market around the IPO date, from the H-10 baseline,
// using weekday-count as a trading-day proxy (no look-ahead beyond asOf).
export function realizedEventWindow(rows, ipoIso, nowIso = new Date().toISOString()) {
  const sorted = [...(rows || [])].filter(r => Number.isFinite(r.c) && r.c > 0 && r.date <= nowIso.slice(0, 10))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length < 3) return null;
  const withRel = sorted.map(r => ({ ...r, rel: relOf(ipoIso, r.date) }));
  const base = withRel.find(r => r.rel >= -10) || withRel[0];
  const last = withRel.at(-1);
  if (!(base.c > 0) || last.date <= base.date) return null;
  return { rel: last.rel, pct: +(100 * (last.c / base.c - 1)).toFixed(2),
    baseC: base.c, lastC: last.c, baseDate: base.date, lastDate: last.date, bars: withRel.length };
}

export function eventTilt(phaseInfo, index = 'NASDAQ') {
  const s = studyStats(index);
  const { rel, phase } = phaseInfo;
  const dip = Math.abs(s.day0ShockPct) || 0.2;
  const rec = s.postDipRecoveryPct || 3.4;
  let tilt = 0, note = 'Di luar jendela event (−10 … +20 hari)';
  if (phase === 'PRE_IPO') {
    tilt = rel >= -5 ? +5 : 0;
    note = 'Studi: tidak ada "liquidity siphon" sebelum IPO (S&P +0,41% / Nasdaq +0,95% pada H−1).';
  } else if (phase === 'DAY_0' || phase === 'POST_DIP') {
    tilt = -clip(dip * 100, 15, 45);
    note = `Hari-0 cooling rata-rata ${s.day0ShockPct}% (${s.day0DownRate}% dari 18 event turun) → tilt risk-off.`;
  } else if (phase === 'RECOVERY') {
    tilt = +clip(rec * 10, 15, 45);
    note = `Pemulihan Hari-0 → H+20 rata-rata +${rec}% → tilt risk-on.`;
  } else if (phase === 'POST_WINDOW') {
    tilt = 0;
    note = 'Setelah jendela event; sinyal kembali ke model makro/teknikal.';
  }
  return { tilt: +tilt.toFixed(1), phase, rel, index, note, day0ShockPct: s.day0ShockPct,
    postDipRecoveryPct: s.postDipRecoveryPct, events: s.events };
}

// Compose a market card: base signal + event tilt (via per-asset event beta).
export function marketCard({ symbol, base, tilt, gate, tf, decimals }) {
  const beta = EVENT_BETA[symbol] ?? 0;
  const tiltScore = (tilt && Number.isFinite(tilt.tilt)) ? +(tilt.tilt * beta).toFixed(1) : 0;
  const score = base.score + tiltScore;
  return {
    symbol, base, tiltScore, score: +score.toFixed(2), action: base.action,
    entry: base.entry, entryLimit: base.entryLimit, tp: base.tp, sl: base.sl,
    rr: base.rr, atr: base.atr, confidence: base.confidence,
    components: base.components, projection: base.projection,
    gate: gate || { status: 'CLEAR' }, tf: tf || null, decimals: decimals ?? 2,
    tilt: tilt || null,
  };
}

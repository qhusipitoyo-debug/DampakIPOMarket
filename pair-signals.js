// Pair signal engine: OLS hedge ratio, log-spread, z-score, OU half-life,
// mean-reversion regime, and signal composition (entry/TP/SL from spreadTrade).
import { PAIR } from './pair_snapshot.js';

export const SYMBOLS = ['ANT', 'GOLD', 'BTC', 'ETH', 'SPCX'];

// Load daily candles for a symbol from the offline snapshot.
export function loadCandles(symbol) {
  const key = PAIR[symbol] ? symbol : (PAIR['xyz:' + symbol] ? 'xyz:' + symbol : null);
  const rows = key ? PAIR[key] : null;
  if (!rows || !rows.length) return [];
  return rows.map(r => ({ date: new Date(r.t).toISOString().slice(0, 10), o: r.o, h: r.h, l: r.l, c: r.c, v: r.v }));
}

const olsBeta = (xs, ys) => {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return null;
  const mx = xs.slice(0, n).reduce((a, b) => a + b, 0) / n;
  const my = ys.slice(0, n).reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  if (den === 0) return null;
  return num / den;
};

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const std = (xs) => {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
};

// s = ln(A) - beta * ln(B); z = (s - mean(s)) / std(s)
export function spreadStats(symbols) {
  const A = loadCandles(symbols[0]);
  const B = loadCandles(symbols[1]);
  if (A.length < 2 || B.length < 2) return null;
  const n = Math.min(A.length, B.length);
  const la = A.slice(-n).map(r => Math.log(r.c));
  const lb = B.slice(-n).map(r => Math.log(r.c));
  const beta = olsBeta(lb, la);
  if (beta === null) return null;
  const s = la.map((x, i) => x - beta * lb[i]);
  const m = mean(s), sd = std(s);
  if (sd === 0) return null;
  const z = (s.at(-1) - m) / sd;
  // OU half-life from AR(1) on s
  let phi = 0;
  if (s.length > 2) {
    let num = 0, den = 0;
    for (let i = 2; i < s.length; i++) { num += s[i] * s[i - 1]; den += s[i - 1] ** 2; }
    phi = num / den;
    if (Math.abs(phi) >= 1) phi = 0.9;
  }
  const halfLifeH = Math.log(2) / (1 - phi);
  return { symbols, beta, s, z, halfLifeH: halfLifeH > 0 ? halfLifeH : null, regime: Math.abs(z) < 1 ? 'MEAN_REVERT' : 'EXTREME' };
}

// spreadTrade: entry/TP/SL from the current close of each leg.
export function spreadTrade(stats) {
  if (!stats) return null;
  const A = loadCandles(stats.symbols[0]);
  const B = loadCandles(stats.symbols[1]);
  const entryA = A.at(-1).c, entryB = B.at(-1).c;
  // ATR of the last bar of each leg
  const atrA = (A.at(-1).h - A.at(-1).l) * 0.5 + Math.abs(A.at(-1).c - A.at(-1).o);
  const atrB = (B.at(-1).h - B.at(-1).l) * 0.5 + Math.abs(B.at(-1).c - B.at(-1).o);
  const tpA = entryA + (stats.z > 0 ? 1.5 : -1.5) * atrA;
  const slA = entryA + (stats.z > 0 ? -1.0 : 1.0) * atrA;
  const tpB = entryB + (stats.z > 0 ? -1.5 : 1.5) * atrB;
  const slB = entryB + (stats.z > 0 ? 1.0 : -1.0) * atrB;
  return { entryA, entryB, tpA, tpB, slA, slB,
    action: stats.z > 0 ? 'SELL' : 'BUY', shortSpread: stats.z > 0 };
}

// composeSignal: combine spread, calendar and minRR into a signal.
export function composeSignal(opts) {
  const { symbols, minRR = 1.0, minConf = 45, calendar } = opts;
  const stats = spreadStats(symbols);
  if (!stats) return { ok: false, reason: 'no-data' };
  const blocked = (calendar || {}).isBlocked?.(stats.symbols.join('/'));
  if (blocked) return { ok: false, reason: blocked };
  if (stats.regime !== 'MEAN_REVERT') return { ok: false, reason: 'regime' };
  const trade = spreadTrade(stats);
  if (!trade) return { ok: false, reason: 'no-trade' };
  const rr = Math.min(Math.abs(trade.tpA - trade.entryA) / Math.abs(trade.slA - trade.entryA),
    Math.abs(trade.tpB - trade.entryB) / Math.abs(trade.slB - trade.entryB));
  if (!(rr >= minRR)) return { ok: false, reason: 'rr' };
  const conf = 50 + Math.min(20, Math.abs(stats.z) * 10);
  if (conf < minConf) return { ok: false, reason: 'confidence' };
  return { ok: true, ...stats, trade, rr, confidence: conf, minRR };
}

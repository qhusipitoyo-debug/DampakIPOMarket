// DXY / US-10Y-yield multi-timeframe directional model for GOLD, BTC, ETH.
import { MACRO } from './macrosnapshot.js';
import { PAIR } from './pair_snapshot.js';

export const TIMEFRAMES = ['M15', 'H1', 'H4', 'D1', 'W1', 'MN1'];
// ATR multiplier for TP/SL per timeframe (from the spec)
const ATR_K = { M15: { tp: 1.6, sl: 1.0 }, H1: { tp: 2.0, sl: 1.1 }, H4: { tp: 2.4, sl: 1.2 }, D1: { tp: 3.0, sl: 1.4 } };
const atrK = (tf) => ATR_K[tf] || ATR_K.D1;

const loadSeries = (symbol) => (MACRO[symbol] || []).map(r => r.c);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const std = (xs) => { const m = mean(xs); return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1)); };
const ols = (xs, ys) => {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return null;
  const mx = mean(xs.slice(0, n)), my = mean(ys.slice(0, n));
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  return den === 0 ? null : num / den;
};

// z-score of the last value vs the recent history
export function factorZ(symbol) {
  const s = loadSeries(symbol);
  if (s.length < 10) return null;
  const last = s.at(-1);
  const hist = s.slice(-60);
  const m = mean(hist), sd = std(hist);
  if (sd === 0) return null;
  return (last - m) / sd;
}

// Elasticities: betaYield = d(log DXY)/d(yield change in bp); betaDxy = d(yield)/d(log DXY change)
export function factorElasticities() {
  const dxy = loadSeries('DX-Y.NYB');
  const tnx = loadSeries('^TNX');
  const dxyRet = dxy.slice(1).map((v, i) => Math.log(v / dxy[i]));
  const dtxRet = tnx.slice(1).map((v, i) => Math.log(v / tnx[i]));
  const dy = tnx.slice(1).map((v, i) => (v - tnx[i]) * 10000);
  const ddxy = dxy.slice(1).map((v, i) => (v - dxy[i]) / dxy[i]);
  return { betaYield: ols(dy, dxyRet) || 0, betaDxy: ols(ddxy, dtxRet) || 0 };
}

// Asset closes (GOLD from xyz:GOLD, BTC/ETH from pair_snapshot)
export function assetCloses(symbol) {
  if (symbol === 'GOLD') return (PAIR['xyz:GOLD'] || []).map(r => r.c);
  return (PAIR[symbol] || []).map(r => r.c);
}

// ATR proxy from the last two closes (absolute daily change)
export function atrOf(symbol) {
  const s = assetCloses(symbol);
  if (s.length < 2) return null;
  return Math.abs(s.at(-1) - s.at(-2));
}

export function directionalSignal({ symbol, timeframe = 'H4' }) {
  const zDxY = factorZ('DX-Y.NYB');
  const zTnx = factorZ('^TNX');
  if (zDxY === null || zTnx === null) return { ok: false, reason: 'no-factor-data' };
  const { betaYield, betaDxy } = factorElasticities();
  const macroBias = zDxY * 0.6 + zTnx * 0.4;
  const closes = assetCloses(symbol);
  if (closes.length < 10) return { ok: false, reason: 'no-asset-data' };
  const entry = closes.at(-1);
  const atr = atrOf(symbol) || 1;
  const k = atrK(timeframe);
  const up = macroBias >= 0;
  const tp = entry + (up ? 1 : -1) * k.tp * atr;
  const sl = entry + (up ? -1 : 1) * k.sl * atr;
  const rr = Math.min(Math.abs(tp - entry) / Math.abs(sl - entry), 1e9);
  const score = macroBias;
  const confidence = 45 + Math.min(20, Math.abs(macroBias) * 10);
  return { ok: rr >= 1.4 && confidence >= 45, symbol, timeframe, action: up ? 'BUY' : 'SELL',
    score: +score.toFixed(1), confidence: +confidence.toFixed(1), entry, tp, sl, rr: +rr.toFixed(2),
    macroBias: +macroBias.toFixed(1), atr: +atr.toFixed(2) };
}

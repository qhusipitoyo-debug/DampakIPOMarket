// cards-ui.js — sinyal teknikal dari candle terbaru + konteks historis IPO (index).
import { studyStats, eventPhase, eventTilt } from './ipo-impact.js';

const MARKETS = { GOLD: 'xyz:GOLD', BTC: 'BTC', ETH: 'ETH', ANT: 'xyz:ANT' };
const TF = { M15: ['15m', 9e5], H1: ['1h', 36e5], H4: ['4h', 144e5], D1: ['1d', 864e5] };
const state = { ipoIso: '', index: 'NASDAQ', tf: 'H4', data: {} };
const el = (id) => document.getElementById(id);
const fmt = (x) => Number(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (x) => `${x > 0 ? '+' : ''}${x.toFixed(2)}%`;
const today = () => new Date().toISOString().slice(0, 10);

const ema = (xs, n) => xs.reduce((e, x) => e + (2 / (n + 1)) * (x - e), xs[0]);

// Hanya candle yang sudah tutup. Aturan: tren EMA20/EMA50, SL 1.5 ATR, TP 3 ATR.
export function technicalSignal(candles, tfMs, now = Date.now()) {
  const k = candles.map(r => ({ t: +r.t, h: +r.h, l: +r.l, c: +r.c })).filter(r => r.t + tfMs <= now);
  if (k.length < 50) return null;
  const closes = k.map(r => r.c);
  const tr = k.slice(1).map((r, i) => Math.max(r.h - r.l, Math.abs(r.h - k[i].c), Math.abs(r.l - k[i].c)));
  const atr = tr.slice(-14).reduce((a, b) => a + b, 0) / 14;
  const last = closes.at(-1), fast = ema(closes, 20), slow = ema(closes, 50);
  const action = fast > slow && last > fast ? 'BUY' : fast < slow && last < fast ? 'SELL' : 'WAIT';
  const dir = action === 'BUY' ? 1 : -1;
  const closedAt = k.at(-1).t + tfMs;
  const stale = now - closedAt > 2 * tfMs;
  if (action === 'WAIT' || stale || !(atr > 0)) return { action: 'WAIT', last, atr, closedAt, stale };
  return { action, last, atr, closedAt, stale, entry: last, sl: last - dir * 1.5 * atr, tp: last + dir * 3 * atr, rr: 2 };
}

async function fetchCandles(coin, tf) {
  const [interval, ms] = TF[tf];
  const res = await fetch('https://api.hyperliquid.xyz/info', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'candleSnapshot', req: { coin, interval, startTime: Date.now() - 200 * ms, endTime: Date.now() } }),
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

let request = 0;
async function load() {
  const id = ++request, tf = state.tf;
  state.data = {};
  renderCards();
  await Promise.all(Object.entries(MARKETS).map(async ([sym, coin]) => {
    let out;
    try { out = technicalSignal(await fetchCandles(coin, tf), TF[tf][1]) || { error: 'data kurang' }; }
    catch (e) { out = { error: e.message }; }
    if (id !== request) return; // hasil lama diabaikan
    state.data[sym] = out;
    renderCards();
  }));
}

function renderCards() {
  el('cards').innerHTML = Object.keys(MARKETS).map(sym => {
    const s = state.data[sym];
    const action = s?.action || 'WAIT';
    let body = '<div class="hint">Memuat data…</div>';
    if (s?.error) body = `<div class="hint">Data tidak tersedia (${s.error}). Sinyal tidak ditampilkan.</div>`;
    else if (s) {
      const rows = s.entry ? [['Entry', fmt(s.entry)], ['TP', fmt(s.tp)], ['SL', fmt(s.sl)], ['R:R', s.rr]] : [['Harga terakhir', fmt(s.last)]];
      body = rows.map(([k, v]) => `<div class="kv"><span>${k}</span><b>${v}</b></div>`).join('')
        + `<div class="hint">${s.stale ? 'Data basi / pasar tutup. ' : ''}Candle tutup: ${new Date(s.closedAt).toLocaleString('id-ID')} · ATR14 ${fmt(s.atr)}</div>`;
    }
    return `<div class="card"><div class="cardHead"><div class="sym"><div><h3>${sym}</h3><div class="sub">${state.tf} · Hyperliquid perp</div></div></div>
      <span class="badge ${action.toLowerCase()}">${s && !s.error ? action : '—'}</span></div>${body}</div>`;
  }).join('');
}

function renderContext() {
  if (!state.ipoIso) {
    el('eventBadge').textContent = 'Pilih tanggal IPO untuk melihat fase event.';
    el('mPhase').textContent = '-';
  } else {
    const p = eventPhase(state.ipoIso, today());
    el('eventBadge').textContent = `IPO ${p.ipoIso} · H${p.rel >= 0 ? '+' : ''}${p.rel} (hari kerja) · ${p.phase}. ${eventTilt(p, state.index).note} Konteks saja, tidak mengubah sinyal.`;
    el('mPhase').textContent = p.phase;
  }
  el('mTf').textContent = state.tf;
  el('mIndex').textContent = state.index;
  el('mMarkets').textContent = Object.keys(MARKETS).length;
}

function renderHistory() {
  const rows = ['SP500', 'DJIA', 'NASDAQ'].map(i => {
    const s = studyStats(i), m = s.milestones.at(-1);
    return `<tr><td><b>${i}</b></td><td>${signed(m.mean)}</td><td>${signed(m.median)}</td><td>${signed(m.p25)} … ${signed(m.p75)}</td><td>${m.upPct}%</td></tr>`;
  }).join('');
  el('realisasi').innerHTML = `<table><thead><tr><th>Index</th><th>Rata-rata</th><th>Median</th><th>P25 … P75</th><th>Event naik</th></tr></thead><tbody>${rows}</tbody></table>`;
}

if (typeof document !== 'undefined') {
  el('ipoIso').addEventListener('change', e => { state.ipoIso = e.target.value; renderContext(); });
  el('index').addEventListener('change', e => { state.index = e.target.value; renderContext(); });
  el('tf').addEventListener('change', e => { state.tf = e.target.value; renderContext(); load(); });
  const tick = () => { el('liveClock').textContent = new Date().toLocaleTimeString('id-ID', { hour12: false }); };
  tick(); setInterval(tick, 1000);
  renderContext(); renderHistory(); load();
  setInterval(load, 60000);
}

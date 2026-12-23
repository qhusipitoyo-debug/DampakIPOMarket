// cards-ui.js — sinyal teknikal dari candle terbaru + konteks historis IPO (index).
import { studyStats, eventPhase, eventTilt } from './ipo-impact.js';
import { pickIpo, macroSentiment, newsScore } from './sentiment.js';

const MARKETS = { GOLD: 'xyz:GOLD', BTC: 'BTC', ETH: 'ETH', ANT: 'xyz:ANT' };
const TF = { M15: ['15m', 9e5], H1: ['1h', 36e5], H4: ['4h', 144e5], D1: ['1d', 864e5] };
const state = { ipoIso: '', index: 'NASDAQ', tf: 'H4', data: {}, daily: {}, feed: null, manual: false };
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
    if (state.feed) renderSentiment();
  }));
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

async function loadContext() {
  try {
    const r = await fetch('./feed.json?t=' + Date.now());
    if (!r.ok) throw new Error('HTTP ' + r.status);
    state.feed = await r.json();
  } catch (e) { state.feed = state.feed || { error: e.message }; }
  await Promise.all(Object.entries(MARKETS).map(async ([sym, coin]) => {
    try {
      const k = await fetchCandles(coin, 'D1');
      state.daily[sym] = k.filter(r => +r.t + 864e5 <= Date.now()).map(r => [new Date(+r.t).toISOString().slice(0, 10), +r.c]);
    } catch { delete state.daily[sym]; }
  }));
  const ipo = pickIpo(state.feed.ipos);
  if (!state.manual && ipo) { state.ipoIso = el('ipoIso').value = ipo.date; }
  renderContext(); renderSentiment();
}

function renderSentiment() {
  const f = state.feed;
  if (!f || f.error) { el('sentiment').textContent = `feed.json tidak tersedia (${f?.error || 'memuat'}). Jalankan workflow di tab Actions.`; return; }
  const ipo = pickIpo(f.ipos);
  const age = (Date.now() - Date.parse(f.updated)) / 36e5;
  const rows = Object.keys(MARKETS).map(sym => {
    const s = macroSentiment(state.daily[sym] || [], f.macro || {});
    if (!s) return `<tr><td>${sym}</td><td colspan="3">Data kurang</td></tr>`;
    const tech = state.data[sym]?.action;
    const match = tech === 'BUY' && s.label === 'BULLISH' || tech === 'SELL' && s.label === 'BEARISH' ? 'Selaras'
      : tech === 'BUY' && s.label === 'BEARISH' || tech === 'SELL' && s.label === 'BULLISH' ? 'Berlawanan' : '—';
    return `<tr><td><b>${sym}</b></td><td>${s.label} (${s.score.toFixed(2)})</td><td>${s.parts.map(p => `${p.name} ${p.effect >= 0 ? '+' : ''}${p.effect.toFixed(2)}`).join(' · ')}</td><td>${match}</td></tr>`;
  }).join('');
  const news = Object.entries(f.news || {}).map(([k, list]) => {
    const n = list.reduce((a, x) => a + newsScore(x.title), 0);
    return `<details><summary>${k}: nada judul ${n > 0 ? '+' : ''}${n} dari ${list.length} berita</summary>${list.map(x => `<div class="hint"><a href="${/^https:/.test(x.url) ? esc(x.url) : '#'}" target="_blank" rel="noopener">${esc(x.title)}</a></div>`).join('')}</details>`;
  }).join('');
  el('sentiment').innerHTML = `<div class="hint">Diperbarui ${new Date(f.updated).toLocaleString('id-ID')}${age > 3 ? ' · DATA BASI' : ''}. IPO terdeteksi: ${ipo ? `<b>${esc(ipo.name)}</b> (${ipo.date}, $${(ipo.usd / 1e9).toFixed(2)} miliar)` : 'tidak ada di kalender'}.${f.errors?.length ? ' Sumber gagal: ' + esc(f.errors.join('; ')) : ''}</div>
    <div class="tableWrap"><table><thead><tr><th>Pair</th><th>Sentimen makro</th><th>Kontribusi faktor</th><th>vs teknikal</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${news}<div class="hint">Skor = korelasi 60 hari × gerak faktor 5 hari. Nada berita hanya hitungan kata kunci dan tidak masuk skor. Keduanya belum di-backtest.</div>`;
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
  el('ipoIso').addEventListener('change', e => { state.ipoIso = e.target.value; state.manual = !!e.target.value; renderContext(); });
  el('index').addEventListener('change', e => { state.index = e.target.value; renderContext(); });
  el('tf').addEventListener('change', e => { state.tf = e.target.value; renderContext(); load(); });
  const tick = () => { el('liveClock').textContent = new Date().toLocaleTimeString('id-ID', { hour12: false }); };
  tick(); setInterval(tick, 1000);
  renderContext(); renderHistory(); load();
  loadContext();
  setInterval(load, 60000);
  setInterval(loadContext, 600000);
}

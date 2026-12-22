// cards-ui.js — market cards: base pair/macro signals + UOBKH IPO event study overlay.
import { studyStats, averagePath, eventPhase, eventTilt, marketCard, realizedEventWindow, signalWindowText, EVENT_BETA } from './ipo-impact.js';
import { IPO_CURVES } from './ipo_impact_data.js';
import { PAIR } from './pair_snapshot.js';
import { MACRO } from './macrosnapshot.js';

const state = {
  ipoIso: new Date().toISOString().slice(0, 10),
  index: 'NASDAQ',
  tf: 'H4',
  asOf: new Date().toISOString().slice(0, 10),
};

// Base signals (placeholders — to be fed by the macro desk / pair desk outputs).
const BASE = {
  GOLD: { ok: true, score: -57.7, confidence: 59, action: 'SELL',
    entry: 3595.00, entryLimit: 3599.03, tp: 3556.29, sl: 3614.36, rr: 2, atr: 38.1,
    components: { macroBias: -40, trend: -25, rev: 10, news: -20 },
    projection: { price: 3550, movePct: -1.4 } },
  BTC: { ok: true, score: -20, confidence: 55, action: 'BUY',
    entry: 44000, entryLimit: 43900, tp: 45500, sl: 43000, rr: 1.5, atr: 800,
    components: { macroBias: -10, trend: 20, rev: 0, news: 0 },
    projection: { price: 44500, movePct: 0.5 } },
  ETH: { ok: true, score: -10, confidence: 60, action: 'BUY',
    entry: 1392.5, entryLimit: 1390, tp: 1450, sl: 1330, rr: 1.8, atr: 12,
    components: { macroBias: 0, trend: 10, rev: 5, news: -5 },
    projection: { price: 1400, movePct: 0.5 } },
  ANT: { ok: true, score: -35, confidence: 50, action: 'SELL',
    entry: 4.2, entryLimit: 4.1, tp: 3.5, sl: 4.9, rr: 1.6, atr: 0.2,
    components: { macroBias: -20, trend: -10, rev: 0, news: 0 },
    projection: { price: 4.0, movePct: -0.1 } },
};

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const el = (id) => document.getElementById(id);
const set = (id, text, cls) => { const n = el(id); if (!n) return; n.textContent = text; if (cls != null) n.className = cls; };
const fmt = (x, d = 2) => Number(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

function phaseInfo() {
  return eventPhase(state.ipoIso, state.asOf);
}

function renderEventBadge() {
  const phase = phaseInfo();
  const tilt = eventTilt(phase, state.index);
  const badge = el('eventBadge');
  if (badge) {
    badge.innerHTML = `
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center">
        <div><b>IPO ${phase.ipoIso}</b> · ≈ H${phase.rel >= 0 ? '+' : ''}${phase.rel} (${phase.diffDays >= 0 ? '+' : ''}${phase.diffDays} hari kalender) · <b>${phase.phase}</b></div>
        <div class="pill" style="padding:4px 10px">tilt risiko <b style="margin-left:6px;color:${tilt.tilt >= 0 ? '#86efac' : '#fda4af'}">${tilt.tilt > 0 ? '+' : ''}${tilt.tilt}</b></div>
      </div>
      <div class="muted" style="margin-top:8px">${tilt.note}</div>`;
  }
  const mPhase = el('mPhase'); if (mPhase) mPhase.textContent = phase.phase;
  const mTf = el('mTf'); if (mTf) mTf.textContent = state.tf;
  const mIndex = el('mIndex'); if (mIndex) mIndex.textContent = state.index;
  const mMarkets = el('mMarkets'); if (mMarkets) mMarkets.textContent = String(4);
}

function renderCards() {
  const box = el('cards');
  box.innerHTML = '';
  for (const symbol of ['GOLD', 'BTC', 'ETH', 'ANT']) {
    const base = BASE[symbol];
    const phase = phaseInfo();
    const tilt = eventTilt(phase, state.index);
    const card = marketCard({ symbol, base, tilt, gate: { status: 'CLEAR' }, tf: { id: state.tf }, decimals: 2 });
    const action = (card.action || 'WAIT').toUpperCase();
    const dirClass = action === 'BUY' ? 'buy' : action === 'SELL' ? 'sell' : 'wait';
    const conf = Math.max(0, Math.min(100, Number(card.confidence) || 0));
    const scoreClass = Number(card.score) >= 0 ? 'pos' : 'neg';
    const c = document.createElement('div');
    c.className = 'card';
    c.innerHTML = `
      <div class="cardHead">
        <div class="sym">
          <div class="symIcon">${symbol.slice(0, 3)}</div>
          <div>
            <h3>${symbol}</h3>
            <div class="sub">${state.tf} · event-overlay aktif</div>
          </div>
        </div>
        <span class="badge ${dirClass}">${action}</span>
      </div>

      <div class="metrics">
        <div class="metric"><div class="k">Skor</div><div class="v ${scoreClass}">${fmt(card.score)}</div></div>
        <div class="metric"><div class="k">R:R</div><div class="v">${card.rr}</div></div>
        <div class="metric"><div class="k">Entry</div><div class="v">${fmt(card.entry)}</div></div>
        <div class="metric"><div class="k">Entry limit</div><div class="v">${fmt(card.entryLimit)}</div></div>
      </div>

      <div class="confWrap">
        <div class="confRow"><span>Confidence</span><b>${conf}%</b></div>
        <div class="bar"><i style="width:${conf}%"></i></div>
      </div>

      <div class="kv"><span>TP</span><b class="pos">${fmt(card.tp)}</b></div>
      <div class="kv"><span>SL</span><b class="neg">${fmt(card.sl)}</b></div>
      <div class="kv"><span>Masa aktif sinyal</span><b>${signalWindowText(phase)}</b></div>
      <div class="hint">Driver: makro ${card.components.macroBias} · tren ${card.components.trend} · rev ${card.components.rev} · news ${card.components.news} · IPO-event ${card.tiltScore} (β ${EVENT_BETA[symbol]})</div>`;
    box.append(c);
  }
}

function buildRealisasiRows() {
  // 7 markets: GOLD, BTC, ETH, ANT (from pair snapshot) + SP500, DJIA, NASDAQ (from IPO curves).
  // Each row: entry (baseline close), direction (BUY if realized > 0 else SELL),
  // TP (max in window), SL (min in window), expired (window end = H+20 rel IPO).
  const rows = [];
  const idxCols = { SP500: 1, DJIA: 2, NASDAQ: 3 };
  for (const sym of ['GOLD', 'BTC', 'ETH', 'ANT']) {
    const key = sym === 'GOLD' ? 'xyz:GOLD' : (sym === 'ANT' ? 'xyz:ANT' : sym);
    const bars = (PAIR[key] || []).map(r => ({ date: new Date(r.t).toISOString().slice(0, 10), c: r.c }));
    if (bars.length < 2) continue;
    const base = bars[0].c;
    const last = bars.at(-1).c;
    const pct = +(100 * (last / base - 1)).toFixed(2);
    const values = bars.map(b => b.c);
    rows.push({ market: sym, base, last, pct,
      direction: pct > 0 ? 'BUY' : 'SELL',
      tp: Math.max(...values), sl: Math.min(...values),
      expired: 'H+20 rel IPO' });
  }
  for (const idx of ['SP500', 'DJIA', 'NASDAQ']) {
    const col = idxCols[idx];
    const byRel = new Map();
    for (const curve of Object.values(IPO_CURVES)) {
      for (const r of curve) {
        if (!byRel.has(r[0])) byRel.set(r[0], []);
        byRel.get(r[0]).push(r[col]);
      }
    }
    let cum = 1;
    for (const rel of [...byRel.keys()].sort((a, b) => a - b)) {
      const m = mean(byRel.get(rel));
      cum *= (1 + m / 100);
    }
    let baseVal = null;
    for (const rel of [...byRel.keys()].sort((a, b) => a - b)) {
      if (rel === -10) baseVal = mean(byRel.get(rel));
    }
    rows.push({ market: idx, base: baseVal, last: baseVal + (cum - 1) * baseVal, pct: +(100 * (cum - 1)).toFixed(2),
      direction: (cum > 1) ? 'BUY' : 'SELL',
      tp: baseVal + (cum - 1) * baseVal, sl: baseVal, expired: 'H+20 rel IPO' });
  }
  // Forex/macro proxies from Yahoo snapshot (DXY, US10Y)
  for (const [label, sym] of [['DXY (forex)', 'DX-Y.NYB'], ['US10Y (yield)', '^TNX']]) {
    const series = (MACRO[sym] || []).map(r => ({ t: r.t, c: r.c }));
    if (series.length < 2) continue;
    const base = series[0].c, last = series.at(-1).c;
    const pct = +(100 * (last / base - 1)).toFixed(2);
    const values = series.map(b => b.c);
    rows.push({ market: label, base, last, pct, direction: pct > 0 ? 'BUY' : 'SELL',
      tp: Math.max(...values), sl: Math.min(...values), expired: 'H+20 rel IPO' });
  }
  return rows;
}

function renderRealisasi() {
  const box = el('realisasi');
  box.innerHTML = '';
  const t = document.createElement('table');
  t.innerHTML = '<thead><tr><th>Pasar</th><th>Entry (baseline)</th><th>Arah</th><th>TP</th><th>SL</th><th>Masa expired</th></tr></thead>';
  const tbody = document.createElement('tbody');
  for (const r of buildRealisasiRows()) {
    const tr = document.createElement('tr');
    const dirClass = r.direction === 'BUY' ? 'buy' : 'sell';
    tr.innerHTML = `
      <td><b>${r.market}</b></td>
      <td>${fmt(r.base)}</td>
      <td><span class="dir ${dirClass}">${r.direction}</span></td>
      <td class="pos">${fmt(r.tp)}</td>
      <td class="neg">${fmt(r.sl)}</td>
      <td>${r.expired}</td>`;
    tbody.appendChild(tr);
  }
  t.appendChild(tbody);
  box.appendChild(t);
}

function tickClock() {
  const clock = el('liveClock');
  if (!clock) return;
  const now = new Date();
  clock.textContent = now.toLocaleTimeString('id-ID', { hour12: false });
  // keep "sekarang" in cards fresh by re-rendering masa aktif text lightly
  state.asOf = now.toISOString().slice(0, 10);
}

function bind() {
  const ipoInput = el('ipoIso');
  if (ipoInput && !ipoInput.value) ipoInput.value = state.ipoIso;
  el('ipoIso').addEventListener('change', e => { state.ipoIso = e.target.value || state.ipoIso; render(); });
  el('index').addEventListener('change', e => { state.index = e.target.value; render(); });
  el('tf').addEventListener('change', e => { state.tf = e.target.value; render(); });
}

function render() {
  renderEventBadge();
  renderCards();
  renderRealisasi();
}

bind();
tickClock();
render();
setInterval(() => {
  tickClock();
  // refresh badge/cards so "masa aktif ... (sekarang)" and phase stay current
  renderEventBadge();
  renderCards();
}, 1000);

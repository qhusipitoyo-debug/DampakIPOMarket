// cards-ui.js — market cards: base pair/macro signals + UOBKH IPO event study overlay.
import { studyStats, averagePath, eventPhase, eventTilt, marketCard, realizedEventWindow, signalWindowText, EVENT_BETA } from './ipo-impact.js?v=1';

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

const el = (id) => document.getElementById(id);
const set = (id, text, cls) => { const n = el(id); if (!n) return; n.textContent = text; if (cls != null) n.className = cls; };
const fmt = (x, d = 2) => Number(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

function phaseInfo() {
  return eventPhase(state.ipoIso, state.asOf);
}

function renderEventBadge() {
  const phase = phaseInfo();
  const tilt = eventTilt(phase, state.index);
  set('eventBadge', `IPO ${phase.ipoIso} · ≈ H${phase.rel >= 0 ? '+' : ''}${phase.rel} (${phase.diffDays >= 0 ? '+' : ''}${phase.diffDays} hari kalender) · ${phase.phase} · tilt risiko ${tilt.tilt > 0 ? '+' : ''}${tilt.tilt}`, 'hint');
}

function renderCards() {
  const box = el('cards');
  box.innerHTML = '';
  for (const symbol of ['GOLD', 'BTC', 'ETH', 'ANT']) {
    const base = BASE[symbol];
    const phase = phaseInfo();
    const tilt = eventTilt(phase, state.index);
    const card = marketCard({ symbol, base, tilt, gate: { status: 'CLEAR' }, tf: { id: state.tf }, decimals: 2 });
    const c = document.createElement('div');
    c.className = 'card';
    c.innerHTML = `
      <h3>${symbol}</h3>
      <div class="kv"><span>Aksi</span><b>${card.action}</b></div>
      <div class="kv"><span>Skor</span><b>${fmt(card.score)}</b></div>
      <div class="kv"><span>Confidence</span><b>${card.confidence}</b></div>
      <div class="kv"><span>R:R</span><b>${card.rr}</b></div>
      <div class="kv"><span>Entry</span><b>${fmt(card.entry)}</b></div>
      <div class="kv"><span>Entry limit</span><b>${fmt(card.entryLimit)}</b></div>
      <div class="kv"><span>TP</span><b>${fmt(card.tp)}</b></div>
      <div class="kv"><span>SL</span><b>${fmt(card.sl)}</b></div>
      <div class="kv"><span>Masa aktif sinyal</span><b>${signalWindowText(phase)}</b></div>
      <div class="hint">driver: makro ${card.components.macroBias} · tren ${card.components.trend} · rev ${card.components.rev} · news ${card.components.news} · IPO-event ${card.tiltScore} (β ${EVENT_BETA[symbol]})</div>`;
    box.append(c);
  }
}

function renderRealisasi() {
  const box = el('realisasi');
  box.innerHTML = '';
  const stats = studyStats(state.index);
  const t = document.createElement('table');
  t.innerHTML = '<tr><th>rel</th><th>mean</th><th>p25</th><th>p75</th><th>n</th></tr>';
  for (const row of averagePath(state.index)) {
    t.insertRow();
    t.rows[t.rows.length - 1].innerHTML = `<td>${row.rel}</td><td>${row.mean}</td><td>${row.p25}</td><td>${row.p75}</td><td>${row.n}</td>`;
  }
  box.append(t);
  const h = document.createElement('div');
  h.className = 'hint';
  h.textContent = `avg window drawdown ${stats.avgWindowDrawdownPct}% · avg window max ${stats.avgWindowMaxPct}%`;
  box.append(h);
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
render();

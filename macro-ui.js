import { TIMEFRAMES, directionalSignal } from './macro-direction.js';
const symSel = document.getElementById('sym');
for (const s of ['GOLD', 'BTC', 'ETH']) { const o = document.createElement('option'); o.value = s; o.textContent = s; symSel.append(o); }
symSel.value = 'GOLD';
const tfSel = document.getElementById('tf');
for (const t of TIMEFRAMES) { const o = document.createElement('option'); o.value = t; o.textContent = t; tfSel.append(o); }
tfSel.value = 'H4';
const out = document.getElementById('out');
async function go() {
  const symbol = symSel.value, tf = tfSel.value;
  const c = directionalSignal({ symbol, timeframe: tf });
  if (!c.ok) { out.textContent = `Signal tidak aktif: ${c.reason || 'filter gagal'}`; return; }
  out.innerHTML = `<b>${symbol} (${tf})</b> · ${c.action} · z/macroBias ${c.macroBias}<br>
    entry ${c.entry} · TP ${c.tp} · SL ${c.sl} · RR ${c.rr} · conf ${c.confidence}`;
}
document.getElementById('go').addEventListener('click', go);
go();

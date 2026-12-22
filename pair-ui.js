import { SYMBOLS, composeSignal } from './pair-signals.js';
import { isBlocked } from './pair-calendar.js';

const symA = document.getElementById('symA');
const symB = document.getElementById('symB');
for (const s of SYMBOLS) { const o = document.createElement('option'); o.value = s; o.textContent = s; symA.append(o); symB.append(o); }
symA.value = 'GOLD'; symB.value = 'ETH';
const out = document.getElementById('out');
async function go() {
  const a = symA.value, b = symB.value;
  if (a === b) { out.textContent = 'Pilih dua simbol berbeda'; return; }
  const c = composeSignal({ symbols: [a, b], calendar: { isBlocked } });
  if (!c.ok) { out.textContent = `Signal tidak aktif: ${c.reason}`; return; }
  out.innerHTML = `<b>${a}/${b}</b> · ${c.trade.action} · z=${c.z.toFixed(2)} · regime=${c.regime}<br>
    entry A=${c.trade.entryA} B=${c.trade.entryB} · TP A=${c.trade.tpA} B=${c.trade.tpB}<br>
    SL A=${c.trade.slA} B=${c.trade.slB} · RR=${c.rr.toFixed(2)} · conf=${c.confidence.toFixed(1)}`;
}
document.getElementById('go').addEventListener('click', go);
go();

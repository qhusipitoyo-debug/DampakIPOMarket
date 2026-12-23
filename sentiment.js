// sentiment.js — deteksi IPO, skor makro berbasis korelasi, skor judul berita.
const day = (t) => new Date(t).toISOString().slice(0, 10);

// IPO terbesar dalam 20 hari lalu s/d 60 hari ke depan.
export function pickIpo(ipos = [], now = Date.now()) {
  const lo = day(now - 20 * 864e5), hi = day(now + 60 * 864e5);
  const win = ipos.filter(i => i.date >= lo && i.date <= hi && i.usd > 0).sort((a, b) => b.usd - a.usd);
  return win.find(i => i.usd >= 1e9 && !/acquisition/i.test(i.name)) || win[0] || null;
}

const corr = (a, b) => {
  const n = a.length, ma = a.reduce((x, y) => x + y, 0) / n, mb = b.reduce((x, y) => x + y, 0) / n;
  let p = 0, q = 0, r = 0;
  for (let i = 0; i < n; i++) { p += (a[i] - ma) * (b[i] - mb); q += (a[i] - ma) ** 2; r += (b[i] - mb) ** 2; }
  return q && r ? p / Math.sqrt(q * r) : 0;
};

// asset & factor: [[tanggal, close]]. Return dihitung antar tanggal yang sama.
// z = gerak faktor 5 bar / (deviasi harian * akar 5), dibatasi ±2.
export function factorEffect(asset, factor) {
  const f = new Map(factor);
  const both = asset.filter(([d]) => f.has(d)).map(([d, c]) => [c, f.get(d)]).slice(-61);
  if (both.length < 31) return null;
  const ra = [], rf = [];
  for (let i = 1; i < both.length; i++) { ra.push(Math.log(both[i][0] / both[i - 1][0])); rf.push(Math.log(both[i][1] / both[i - 1][1])); }
  const sd = Math.sqrt(rf.reduce((a, x) => a + x * x, 0) / rf.length);
  if (!sd) return null;
  const last = factor.at(-1)[1], prev = factor.at(-6)[1];
  const z = Math.max(-2, Math.min(2, Math.log(last / prev) / (sd * Math.sqrt(5))));
  const r = corr(ra, rf);
  return { r, z, effect: r * z };
}

export function macroSentiment(asset, factors) {
  const parts = Object.entries(factors).map(([name, s]) => ({ name, ...factorEffect(asset, s) })).filter(p => p.effect !== undefined);
  if (!parts.length) return null;
  const score = parts.reduce((a, p) => a + p.effect, 0) / parts.length;
  return { score, parts, label: score > 0.2 ? 'BULLISH' : score < -0.2 ? 'BEARISH' : 'NETRAL' };
}

const UP = /\b(surge|soar|rall(y|ies)|jump|gain|record|beat|cut rates|rate cut|oversubscribed|upsize|strong demand)\w*/i;
const DOWN = /\b(plunge|slump|crash|fall|drop|sell-?off|delay|postpone|withdraw|probe|lawsuit|tariff|war|rate hike|downsize)\w*/i;
export const newsScore = (title) => (UP.test(title) ? 1 : 0) - (DOWN.test(title) ? 1 : 0);

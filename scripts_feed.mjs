// Dijalankan GitHub Actions: mengisi feed.json (makro, kalender IPO, berita). Node 20+.
import { writeFileSync } from 'node:fs';
const UA = { 'user-agent': 'Mozilla/5.0', accept: 'application/json,text/xml,*/*' };
const errors = [];
const get = async (url) => {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
};
const safe = async (name, fn) => { try { return await fn(); } catch (e) { errors.push(`${name}: ${e.message}`); return null; } };

const macro = {};
for (const [name, sym] of Object.entries({ DXY: 'DX-Y.NYB', US10Y: '^TNX', VIX: '^VIX', NASDAQ: '^IXIC' })) {
  const s = await safe(name, async () => {
    const x = JSON.parse(await get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=6mo&interval=1d`)).chart.result[0];
    return x.timestamp.map((t, i) => [new Date(t * 1000).toISOString().slice(0, 10), x.indicators.quote[0].close[i]]).filter(p => p[1] > 0);
  });
  if (s) macro[name] = s;
}

const ipos = [];
for (const off of [-1, 0, 1, 2]) {
  const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + off);
  await safe('IPO ' + off, async () => {
    const j = JSON.parse(await get(`https://api.nasdaq.com/api/ipo/calendar?date=${d.toISOString().slice(0, 7)}`)).data;
    for (const row of [...(j.priced?.rows || []), ...(j.upcoming?.upcomingTable?.rows || [])]) {
      const raw = row.pricedDate || row.expectedPriceDate;
      if (!raw) continue;
      const [m, dd, y] = raw.split('/');
      ipos.push({ name: row.companyName, symbol: row.proposedTickerSymbol, date: `${y}-${m.padStart(2, '0')}-${dd.padStart(2, '0')}`,
        usd: Number(String(row.dollarValueOfSharesOffered || '').replace(/[$,]/g, '')) || 0 });
    }
  });
}

const decode = (s) => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const news = {};
for (const [k, q] of Object.entries({ IPO: 'mega IPO stock market', Makro: 'Federal Reserve Treasury yields dollar', Emas: 'gold price', Kripto: 'bitcoin ethereum price' })) {
  news[k] = await safe('berita ' + k, async () => {
    const xml = await get(`https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:2d')}&hl=en-US&gl=US&ceid=US:en`);
    return [...xml.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>/g)].slice(0, 8).map(m => ({ title: decode(m[1]), url: m[2] }));
  }) || [];
}

writeFileSync('feed.json', JSON.stringify({ updated: new Date().toISOString(), macro, ipos, news, errors }));
console.log(Object.keys(macro), ipos.length, errors);

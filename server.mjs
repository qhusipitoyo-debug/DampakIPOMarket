// Zero-dependency Node static server with API bridge (Yahoo has no CORS, so proxy it).
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8765);

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.mjs': 'text/javascript', '.css': 'text/css' };

async function serveStatic(req, res) {
  let p = req.url.split('?')[0];
  if (p === '/') p = '/cards.html';
  if (p.includes('/api/')) return sendJson(res, { error: 'api' });
  const file = path.join(__dirname, p);
  try {
    const data = await readFile(file);
    const ext = path.extname(file);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  } catch {
    res.writeHead(404); res.end('not found');
  }
}

function sendJson(res, obj) {
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

// Yahoo chart proxy (no CORS on yahoo)
const yahooBase = 'https://query1.finance.yahoo.com/v8/finance/chart/';
async function yahooSeries(symbol, range = '5d') {
  const r = await fetch(`${yahooBase}${encodeURIComponent(symbol)}?range=${range}&interval=1d`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!r.ok) throw new Error('yahoo http ' + r.status);
  const j = await r.json();
  const r0 = j.chart?.result?.[0];
  if (!r0) throw new Error('yahoo no data ' + symbol);
  const closes = (r0.indicators?.quote?.[0]?.close) || [];
  return closes.map((c, i) => ({ t: r0.timestamp[i], c }));
}

// Hyperliquid candle snapshot proxy
async function hlCandles(coin, interval) {
  const body = { type: 'candleSnapshot', req: { coin, interval, startTime: Date.now() - 1000 * 60 * 60 * 24 * 30 } };
  const r = await fetch('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('hl http ' + r.status);
  return r.json();
}

const http = (await import('node:http'));
const handler = async (req, res) => {
  try {
    if (req.method === 'GET' && req.url.startsWith('/api/')) {
      const url = new URL(req.url, 'http://localhost');
      const p = url.pathname;
      if (p === '/api/health') return sendJson(res, { ok: true });
      if (p === '/api/macro') {
        const syms = ['DX-Y.NYB', '^TNX', '^IRX'];
        const out = {};
        for (const s of syms) out[s] = await yahooSeries(s, '5d');
        return sendJson(res, out);
      }
      if (p === '/api/indices') {
        const syms = ['^GSPC', '^DJI', '^IXIC'];
        const out = {};
        for (const s of syms) out[s] = await yahooSeries(s, '5d');
        return sendJson(res, out);
      }
      if (p === '/api/news') {
        try {
          const r = await fetch('https://news.google.com/rss/search?q=IPO+market&hl=en-US&gl=US&ceid=US:en');
          const text = await r.text();
          const titles = [...text.matchAll(/<title><!\[CDATA\[(.*?)\]\]><\/title>|<title>([^<]+)<\/title>/g)].map(m => m[1] || m[2]).filter(t => t && t !== 'Google News');
          return sendJson(res, titles.slice(0, 20));
        } catch (e) {
          return sendJson(res, { error: String(e?.message || e), items: [] });
        }
      }
      if (p === '/api/mtf') {
        const u = url.searchParams;
        const coin = u.get('coin') || 'BTC';
        const interval = u.get('interval') || '1h';
        return sendJson(res, await hlCandles(coin, interval));
      }
      if (p === '/api/market') {
        // offline pair snapshot summary
        const { PAIR } = await import(path.join(__dirname, 'pair_snapshot.js'));
        return sendJson(res, Object.fromEntries(Object.entries(PAIR).map(([k, v]) => [k, { bars: v.length, last: v.at(-1)?.c }])));
      }
      return sendJson(res, { error: 'unknown api' });
    }
    return serveStatic(req, res);
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: String(e?.message || e) }));
  }
};

http.createServer(handler).listen(PORT, () => console.log(`server on ${PORT}`));

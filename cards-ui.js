// cards-ui.js - Market Cards UI: Real-time + Entry/TP/SL + Expired
// API: Twelve Data (indeks AS, Gold) + CoinGecko (kripto)

(function () {
  'use strict';

  const CONFIG = {
    REFRESH_INTERVAL: 15000,
    STALE_THRESHOLD: 120000,
    DECIMAL_PLACES: 2,
    THEME_ROTATE_INTERVAL: 30000,
    TWELVE_DATA_API: 'https://api.twelvedata.com',
    COINGECKO_API: 'https://api.coingecko.com/api/v3',
    ATR_MULTIPLIER_TP: 2.5,
    ATR_MULTIPLIER_SL: 1.5,
    SIGNAL_EXPIRY_DAYS: 20
  };

  const THEMES = ['indigo', 'ocean', 'sunset', 'forest'];
  let currentThemeIndex = 0;

  const DEFAULT_PAIRS = [
    { ticker:'SPX', name:'S&P 500', price:6827.41, change:-1.74, signal:'HOLD', symbol:'^GSPC', yahoo:'^GSPC', source:'yahoo', atr:0, entry:0, tp:0, sl:0, locked:false, expiredDate:null, prevPrice:0 },
    { ticker:'NDX', name:'NASDAQ 100', price:24789.10, change:-2.38, signal:'HOLD', symbol:'^NDX', yahoo:'^NDX', source:'yahoo', atr:0, entry:0, tp:0, sl:0, locked:false, expiredDate:null, prevPrice:0 },
    { ticker:'DJI', name:'Dow Jones', price:46501.00, change:-1.62, signal:'HOLD', symbol:'^DJI', yahoo:'^DJI', source:'yahoo', atr:0, entry:0, tp:0, sl:0, locked:false, expiredDate:null, prevPrice:0 },
    { ticker:'RUT', name:'Russell 2000', price:2500.06, change:-2.21, signal:'HOLD', symbol:'^RUT', yahoo:'^RUT', source:'yahoo', atr:0, entry:0, tp:0, sl:0, locked:false, expiredDate:null, prevPrice:0 },
    { ticker:'GOLD', name:'Gold (XAU/USD)', price:3636.99, change:0, signal:'HOLD', symbol:'XAU/USD', source:'goldapi', atr:0, entry:0, tp:0, sl:0, locked:false, expiredDate:null, prevPrice:0 },
    { ticker:'BTC', name:'Bitcoin', price:0, change:0, signal:'HOLD', coinId:'bitcoin', source:'coingecko', atr:0, entry:0, tp:0, sl:0, locked:false, expiredDate:null, prevPrice:0 },
    { ticker:'ETH', name:'Ethereum', price:0, change:0, signal:'HOLD', coinId:'ethereum', source:'coingecko', atr:0, entry:0, tp:0, sl:0, locked:false, expiredDate:null, prevPrice:0 },
    { ticker:'ANT', name:'ANT (Anthropic Pre-IPO)', price:125.00, change:0, signal:'HOLD', symbol:'ANTUSD', source:'manual', atr:0, entry:0, tp:0, sl:0, locked:false, expiredDate:null, prevPrice:0 }
  ];

  let state = {
    pairs: JSON.parse(JSON.stringify(DEFAULT_PAIRS)),
    lastUpdate: null,
    priceHistory: {},
    isLive: false,
    liveSources: {},
    apiKey: localStorage.getItem('twelvedata_key') || ''
  };

  state.pairs.forEach(p => { state.priceHistory[p.ticker] = []; });

  // ===== API KEY MANAGEMENT =====
  function getApiKey() {
    return state.apiKey || localStorage.getItem('twelvedata_key') || '';
  }

  function saveApiKey(key) {
    state.apiKey = key;
    localStorage.setItem('twelvedata_key', key);
    fetchAllPrices();
  }

  // ===== FREE & SAFE DATA SOURCES =====
  async function fetchJson(url, timeout = 10000) {
    const resp = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: { 'accept': 'application/json' } });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return resp.json();
  }

  // Gold spot (free, no key)
  async function fetchGoldPrice() {
    const data = await fetchJson('https://api.gold-api.com/price/XAU');
    if (!data || !Number.isFinite(Number(data.price))) throw new Error('gold-api invalid');
    // gold-api gives spot price; estimate day change as 0 if unavailable
    const price = Number(data.price);
    const prevClose = Number(data.prev_close_price || data.open_price || price);
    const change = prevClose ? ((price - prevClose) / prevClose) * 100 : 0;
    return { price, change };
  }

  // Yahoo Finance chart (free, no key). Browser CORS can block direct calls on static hosting,
  // so we try direct then CORS-friendly read proxies.
  async function fetchYahooQuote(yahooSymbol) {
    const target = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?range=5d&interval=1d`;
    const urls = [
      target,
      `https://api.allorigins.win/raw?url=${encodeURIComponent(target)}`,
      `https://cors.isomorphic-git.org/${target}`
    ];
    let lastErr;
    for (const url of urls) {
      try {
        const data = await fetchJson(url);
        const result = data?.chart?.result?.[0];
        const meta = result?.meta;
        const closes = (result?.indicators?.quote?.[0]?.close || []).filter(v => Number.isFinite(v));
        const price = Number(meta?.regularMarketPrice ?? closes[closes.length - 1]);
        const prev = Number(meta?.chartPreviousClose ?? closes[closes.length - 2] ?? price);
        if (!Number.isFinite(price)) throw new Error('yahoo no price');
        const change = prev ? ((price - prev) / prev) * 100 : 0;
        return { price, change, closes };
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('yahoo failed');
  }

  // Optional: Twelve Data (only when user provides own key)
  async function fetchTwelveDataQuote(symbol) {
    const key = getApiKey();
    if (!key) throw new Error('API key belum diisi');
    const url = `${CONFIG.TWELVE_DATA_API}/quote?symbol=${encodeURIComponent(symbol)}&apikey=${key}`;
    const data = await fetchJson(url);
    if (data.status === 'error') throw new Error(data.message);
    return { price: parseFloat(data.close), change: parseFloat(data.percent_change) || 0 };
  }

  async function fetchTwelveDataHistorical(symbol, outputsize = 50) {
    const key = getApiKey();
    if (!key) throw new Error('API key belum diisi');
    const url = `${CONFIG.TWELVE_DATA_API}/time_series?symbol=${encodeURIComponent(symbol)}&interval=1day&outputsize=${outputsize}&apikey=${key}`;
    const data = await fetchJson(url);
    if (data.status === 'error') throw new Error(data.message);
    return data.values.map(v => parseFloat(v.close)).reverse();
  }

  // ===== TRADINGVIEW SCANNER (gratis, tanpa key, CORS-friendly di GitHub Pages) =====
  async function fetchTradingViewIndices() {
    const url = 'https://scanner.tradingview.com/global/scan';
    const body = {
      symbols: { tickers: ['SP:SPX', 'NASDAQ:NDX', 'DJ:DJI', 'TVC:RUT'], query: { types: [] } },
      columns: ['close', 'change', 'change_abs']
    };
    // content-type text/plain avoids CORS preflight (TradingView allows only Referer,Accept)
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000)
    });
    if (!resp.ok) throw new Error('tv HTTP ' + resp.status);
    const data = await resp.json();
    const map = {};
    for (const row of (data.data || [])) {
      map[row.s] = { price: Number(row.d[0]), change: Number(row.d[1]) };
    }
    return map;
  }

  // ===== COINGECKO / BINANCE API (gratis, tanpa key) =====
  async function fetchCoinGecko(coinId) {
    const url = `${CONFIG.COINGECKO_API}/simple/price?ids=${coinId}&vs_currencies=usd&include_24hr_change=true`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (!data[coinId]) throw new Error('Coin not found');
    return { price: data[coinId].usd, change: data[coinId].usd_24h_change || 0 };
  }

  async function fetchBinancePrice(symbol) {
    // symbol e.g. BTCUSDT
    const url = `https://data-api.binance.vision/api/v3/ticker/24hr?symbol=${encodeURIComponent(symbol)}`;
    const data = await fetchJson(url);
    const price = Number(data.lastPrice);
    const change = Number(data.priceChangePercent);
    if (!Number.isFinite(price)) throw new Error('binance invalid');
    return { price, change: Number.isFinite(change) ? change : 0 };
  }

  // ===== ATR & EMA =====
  function calculateATR(prices, period = 14) {
    if (prices.length < period + 1) return prices.length > 1 ? Math.abs(prices[prices.length-1] - prices[0]) / prices.length : 0;
    let tr = [];
    for (let i = 1; i < prices.length; i++) tr.push(Math.abs(prices[i] - prices[i-1]));
    const recent = tr.slice(-period);
    return recent.reduce((a,b) => a+b, 0) / recent.length;
  }

  function calculateEMA(prices, period) {
    if (prices.length < period) return prices[prices.length-1] || 0;
    const mult = 2 / (period + 1);
    let ema = prices.slice(0, period).reduce((a,b) => a+b, 0) / period;
    for (let i = period; i < prices.length; i++) ema = (prices[i] - ema) * mult + ema;
    return ema;
  }

  // ===== MARKET ANALYSIS (applied from finance-skills: stock-correlation + stock-liquidity) =====
  function calcReturns(prices) {
    const out = [];
    for (let i = 1; i < prices.length; i++) {
      const prev = prices[i - 1], cur = prices[i];
      if (prev) out.push((cur - prev) / prev);
    }
    return out;
  }
  function calcStd(xs) {
    if (xs.length < 2) return 0;
    const m = xs.reduce((a,b)=>a+b,0) / xs.length;
    return Math.sqrt(xs.reduce((a,b)=>a + (b-m)*(b-m),0) / (xs.length - 1));
  }
  function calcCorrelation(xs, ys) {
    const n = Math.min(xs.length, ys.length);
    if (n < 5) return null;
    const x = xs.slice(-n), y = ys.slice(-n);
    const mx = x.reduce((a,b)=>a+b,0)/n, my = y.reduce((a,b)=>a+b,0)/n;
    let num=0,dx=0,dy=0;
    for (let i=0;i<n;i++){ const a=x[i]-mx,b=y[i]-my; num+=a*b; dx+=a*a; dy+=b*b; }
    const den = Math.sqrt(dx*dy);
    return den === 0 ? null : +(num/den).toFixed(3);
  }
  function analyzeMarket(pair) {
    const prices = state.priceHistory[pair.ticker] || [];
    const rets = calcReturns(prices);
    const volDaily = calcStd(rets);
    const volAnnPct = +(volDaily * Math.sqrt(252) * 100).toFixed(2);
    // liquidity proxy: based on available history depth + price stability (no volume feed for all assets)
    const depth = prices.length;
    const liquidityScore = Math.max(0, Math.min(100, Math.round((Math.min(depth, 60) / 60) * 70 + Math.max(0, 30 - volAnnPct) )));
    const liquidity = liquidityScore >= 65 ? 'HIGH' : liquidityScore >= 40 ? 'MEDIUM' : 'LOW';
    const risk = (volAnnPct > 80 || liquidity === 'LOW') ? 'HIGH' : (volAnnPct > 40 || liquidity === 'MEDIUM') ? 'MEDIUM' : 'LOW';
    // correlation vs BTC (or SPX for BTC)
    const benchTicker = pair.ticker === 'BTC' ? 'SPX' : 'BTC';
    const bench = calcReturns(state.priceHistory[benchTicker] || []);
    const corr = calcCorrelation(rets, bench);
    return { volAnnPct, liquidity, liquidityScore, risk, corr, benchTicker };
  }

  // ===== SIGNAL GENERATION =====
  function generateSignal(pair) {
    const prices = state.priceHistory[pair.ticker] || [];
    pair.atr = prices.length > 5 ? calculateATR(prices, Math.min(14, prices.length - 1)) : (pair.price * 0.01 || 0);
    if (!(pair.atr > 0)) pair.atr = pair.price * 0.01 || 0;
    const ema20 = prices.length >= 20 ? calculateEMA(prices, 20) : pair.price;
    const ema50 = prices.length >= 50 ? calculateEMA(prices, 50) : ema20;
    // Sebelum histori cukup untuk EMA20/EMA50, pakai momentum 24h + ATR agar sinyal tetap terbentuk
    const trendUp = prices.length >= 20 ? (ema20 > ema50) : (pair.change > 0.3);
    const trendDown = prices.length >= 20 ? (ema20 < ema50) : (pair.change < -0.3);
    pair.analysis = analyzeMarket(pair);

    // Jika sudah ada sinyal terkunci dan belum expired, pertahankan entry/TP/SL (entry terkunci)
    if (pair.locked && pair.expiredDate && new Date(pair.expiredDate) > new Date() && (pair.signal === 'BUY' || pair.signal === 'SELL')) {
      // update hanya analisis/harga realtime, jangan ubah entry/TP/SL
      return;
    }

    // Jika expired
    if (pair.expiredDate && new Date(pair.expiredDate) <= new Date()) {
      pair.locked = false;
      pair.signal = 'EXPIRED';
      // biarkan entry/tp/sl terakhir tampil sebagai riwayat
      return;
    }

    let signal = 'HOLD', entry = pair.price, tp = 0, sl = 0, locked = false, expiredDate = null;

    if (trendUp && pair.change > 0.3) {
      signal = 'BUY'; entry = pair.price;
      tp = entry + pair.atr * CONFIG.ATR_MULTIPLIER_TP;
      sl = entry - pair.atr * CONFIG.ATR_MULTIPLIER_SL;
      locked = true;
      const exp = new Date(); exp.setDate(exp.getDate() + CONFIG.SIGNAL_EXPIRY_DAYS);
      expiredDate = exp.toISOString();
    } else if (trendDown && pair.change < -0.3) {
      signal = 'SELL'; entry = pair.price;
      tp = entry - pair.atr * CONFIG.ATR_MULTIPLIER_TP;
      sl = entry + pair.atr * CONFIG.ATR_MULTIPLIER_SL;
      locked = true;
      const exp = new Date(); exp.setDate(exp.getDate() + CONFIG.SIGNAL_EXPIRY_DAYS);
      expiredDate = exp.toISOString();
    }

    // Risk filter (finance-skills stock-liquidity / risk): flag HIGH risk but keep entry visible
    if (locked && pair.analysis && pair.analysis.risk === 'HIGH') {
      pair.riskNote = 'HIGH risk (vol/likuiditas) — konfirmasi ekstra disarankan';
      // tetap tampilkan entry/TP/SL, tapi status watch
      // locked tetap true agar entry tidak berubah-ubah; user minta entry terkunci
      pair.locked = locked;
    } else {
      pair.riskNote = '';
    }

    // Check expiry
    if (expiredDate && new Date(expiredDate) < new Date()) {
      locked = false; signal = 'EXPIRED';
    }

    pair.signal = signal; pair.entry = entry; pair.tp = tp; pair.sl = sl;
    pair.locked = locked; pair.expiredDate = expiredDate;
  }

  // ===== FETCH ALL =====
  async function fetchAllPrices() {
    let success = false;

    // Fetch all US indices in one CORS-friendly request (TradingView Scanner)
    let tvIndices = null;
    try { tvIndices = await fetchTradingViewIndices(); }
    catch (e) { console.warn('[cards-ui] TradingView indices failed:', e.message); }

    const tasks = state.pairs.map(async pair => {
      try {
        if (pair.source === 'coingecko') {
          let d;
          try {
            d = await fetchCoinGecko(pair.coinId);
          } catch (cgErr) {
            // Binance fallback (free, no key) when CoinGecko rate-limits
            try { d = await fetchBinancePrice(pair.coinId === 'bitcoin' ? 'BTCUSDT' : 'ETHUSDT'); }
            catch (bnErr) { throw cgErr; }
          }
          pair.prevPrice = pair.price; pair.price = d.price; pair.change = d.change;
          state.priceHistory[pair.ticker].push(d.price);
          if (state.priceHistory[pair.ticker].length > 120) state.priceHistory[pair.ticker].shift();
          state.liveSources[pair.ticker] = true;
          success = true;
        } else if (pair.source === 'goldapi') {
          const d = await fetchGoldPrice();
          pair.prevPrice = pair.price; pair.price = d.price; pair.change = d.change;
          state.priceHistory[pair.ticker].push(d.price);
          if (state.priceHistory[pair.ticker].length > 120) state.priceHistory[pair.ticker].shift();
          state.liveSources[pair.ticker] = true;
          success = true;
        } else if (pair.source === 'yahoo') {
          const tvMap = { SPX:'SP:SPX', NDX:'NASDAQ:NDX', DJI:'DJ:DJI', RUT:'TVC:RUT' };
          const tvKey = tvMap[pair.ticker];
          if (tvIndices && tvKey && tvIndices[tvKey]) {
            const d = tvIndices[tvKey];
            pair.prevPrice = pair.price; pair.price = d.price; pair.change = d.change;
            state.priceHistory[pair.ticker].push(d.price);
            if (state.priceHistory[pair.ticker].length > 120) state.priceHistory[pair.ticker].shift();
            state.liveSources[pair.ticker] = true;
            success = true;
            return;
          }
          const d = await fetchYahooQuote(pair.yahoo || pair.symbol);
          pair.prevPrice = pair.price; pair.price = d.price; pair.change = d.change;
          if (Array.isArray(d.closes) && d.closes.length > 0) {
            state.priceHistory[pair.ticker] = d.closes.slice(-120);
          } else {
            state.priceHistory[pair.ticker].push(d.price);
          }
          state.liveSources[pair.ticker] = true;
          success = true;
        } else if (pair.source === 'twelvedata' && getApiKey()) {
          const d = await fetchTwelveDataQuote(pair.symbol);
          pair.prevPrice = pair.price; pair.price = d.price; pair.change = d.change;
          try {
            const hist = await fetchTwelveDataHistorical(pair.symbol);
            state.priceHistory[pair.ticker] = hist;
          } catch(e) {
            state.priceHistory[pair.ticker].push(d.price);
          }
          state.liveSources[pair.ticker] = true;
          success = true;
        } else if (pair.source === 'manual') {
          if (!pair.price || pair.price === 0) pair.price = pair.ticker === 'ANT' ? 125.00 : 0;
          pair.prevPrice = pair.prevPrice || pair.price;
          if (!state.priceHistory[pair.ticker].length && pair.price) state.priceHistory[pair.ticker].push(pair.price);
        }
      } catch (e) {
        state.liveSources[pair.ticker] = false;
        console.warn('[cards-ui] Failed to fetch ' + pair.ticker + ':', e.message);
        if (!pair.price || pair.price === 0) {
          const fallback = { SPX:6827.41, NDX:24789.10, DJI:46501.00, RUT:2500.06, GOLD:3636.99, BTC:49394, ETH:1579.19, ANT:125.00 };
          if (fallback[pair.ticker]) pair.price = fallback[pair.ticker];
        }
      }
    });

    await Promise.allSettled(tasks);

    // ensure no empty prices (fallback snapshot)
    const fallback = { SPX:6827.41, NDX:24789.10, DJI:46501.00, RUT:2500.06, GOLD:3636.99, BTC:49394, ETH:1579.19, ANT:125.00 };
    state.pairs.forEach(p => {
      if (!p.price || p.price === 0) p.price = fallback[p.ticker] || p.price;
      if (p.source === 'manual') state.liveSources[p.ticker] = false;
    });

    state.lastUpdate = new Date();
    state.isLive = success;

    state.pairs.forEach(pair => { generateSignal(pair); });

    // Simpan ke localStorage untuk offline
    localStorage.setItem('market_data', JSON.stringify(state.pairs));

    renderCards();
    updateStatusBar();

    console.log('[cards-ui] Prices updated', state.pairs.map(p => p.ticker + '=' + formatPrice(p.price)));
  }

  // ===== FORMAT HELPERS =====
  function formatPrice(val, decimals) {
    if (!val || val === 0) return '--';
    decimals = decimals !== undefined ? decimals : CONFIG.DECIMAL_PLACES;
    if (val >= 10000) return val.toLocaleString('en-US', { minimumFractionDigits:0, maximumFractionDigits:0 });
    return val.toFixed(decimals);
  }

  function formatChange(val) {
    if (!val && val !== 0) return '--';
    const sign = val >= 0 ? '+' : '';
    return sign + val.toFixed(2) + '%';
  }

  function formatTime(date) {
    const opts = { hour:'2-digit', minute:'2-digit', second:'2-digit' };
    const t = date.toLocaleTimeString('id-ID', opts);
    const off = -date.getTimezoneOffset()/60;
    return t + ' (UTC' + (off>=0?'+':'') + off + ')';
  }

  function formatCountdown(expiredDate) {
    if (!expiredDate) return '';
    const diff = new Date(expiredDate).getTime() - Date.now();
    if (diff <= 0) return 'Expired';
    const h = Math.floor(diff / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    if (h >= 24) {
      const d = Math.floor(h / 24); const rh = h % 24;
      return `${d}h ${rh}j ${m}m lagi`;
    }
    return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')} lagi`;
  }

  function getSentimentClass(change) {
    if (change > 0.3) return 'bullish';
    if (change < -0.3) return 'bearish';
    return 'neutral';
  }

  function getSignalColor(signal) {
    if (signal === 'BUY') return 'var(--positive)';
    if (signal === 'SELL') return 'var(--negative)';
    if (signal === 'EXPIRED') return 'var(--neutral)';
    return 'var(--text-secondary)';
  }

  // ===== RENDER CARDS =====
  function renderCards() {
    const grid = document.getElementById('cardsGrid');
    if (!grid) return;

    grid.innerHTML = state.pairs.map(pair => {
      const isExpired = pair.signal === 'EXPIRED';
      const sentimentClass = getSentimentClass(pair.change);
      const changeClass = pair.change > 0 ? 'positive' : pair.change < 0 ? 'negative' : 'neutral';
      const animClass = pair.price > pair.prevPrice ? 'animate-up' : pair.price < pair.prevPrice ? 'animate-down' : '';

      return `
        <div class="market-card ${isExpired ? 'expired' : ''}">
          <div class="card-header">
            <span class="pair-name">${pair.ticker} - ${pair.name}</span>
            <span style="display:flex;gap:6px;align-items:center">
              <span class="sentiment-badge" style="font-size:10px;background:${state.liveSources[pair.ticker] ? 'rgba(52,211,153,.18)' : 'rgba(148,163,184,.16)'};color:${state.liveSources[pair.ticker] ? 'var(--positive)' : 'var(--text-secondary)'}">${state.liveSources[pair.ticker] ? 'LIVE' : 'SNAPSHOT'}</span>
              <span class="sentiment-badge ${sentimentClass}">${pair.signal}</span>
            </span>
          </div>
          <div class="card-values">
            <div class="value-item">
              <div class="label">Harga</div>
              <div class="number ${changeClass} ${animClass}">${formatPrice(pair.price)}</div>
            </div>
            <div class="value-item">
              <div class="label">Perubahan 24h</div>
              <div class="number ${changeClass}">${formatChange(pair.change)}</div>
            </div>
            <div class="value-item">
              <div class="label">ATR</div>
              <div class="number neutral">${formatPrice(pair.atr)}</div>
            </div>
            <div class="value-item">
              <div class="label">Sinyal</div>
              <div class="number" style="color:${getSignalColor(pair.signal)}">${pair.signal}</div>
            </div>
          </div>
          ${(pair.signal === 'BUY' || pair.signal === 'SELL' || pair.locked) ? `
          <div class="trade-levels">
            <div class="level-title">
              <span>&#x1F4CA;</span> Entry Terkunci ${pair.signal} (TP / SL)
              <span style="margin-left:auto;font-size:11px;color:var(--text-secondary)">${pair.locked ? '&#x1F512; LOCKED' : '&#x1F513; WATCH'}</span>
            </div>
            <div class="levels-grid">
              <div class="level-item entry-lv">
                <div class="lv-label">Entry (${pair.signal})</div>
                <div class="lv-value">${formatPrice(pair.entry)}</div>
              </div>
              <div class="level-item tp-lv">
                <div class="lv-label">Take Profit (TP)</div>
                <div class="lv-value" style="color:var(--positive)">${formatPrice(pair.tp)}</div>
              </div>
              <div class="level-item sl-lv">
                <div class="lv-label">Stop Loss (SL)</div>
                <div class="lv-value" style="color:var(--negative)">${formatPrice(pair.sl)}</div>
              </div>
            </div>
            ${pair.expiredDate ? `<div class="expiry-info" style="margin-top:8px;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
              <span>&#x23F3; Expired: ${new Date(pair.expiredDate).toLocaleString('id-ID', { day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' })}</span>
              <b style="color:var(--accent)">${formatCountdown(pair.expiredDate)}</b>
            </div>` : ''}
          </div>` : ''}
          <div class="trade-levels" style="margin-top:8px">
            <div class="level-title"><span>&#x1F9E0;</span> Market Analysis (finance-skills)</div>
            <div class="levels-grid">
              <div class="level-item">
                <div class="lv-label">Volatilitas (ann.)</div>
                <div class="lv-value">${pair.analysis ? pair.analysis.volAnnPct.toFixed(2) + '%' : 'n/a'}</div>
              </div>
              <div class="level-item">
                <div class="lv-label">Likuiditas / Risk</div>
                <div class="lv-value" style="color:${pair.analysis && pair.analysis.risk==='HIGH' ? 'var(--negative)' : pair.analysis && pair.analysis.risk==='MEDIUM' ? '#f59e0b' : 'var(--positive)'}">${pair.analysis ? (pair.analysis.liquidity + ' / ' + pair.analysis.risk) : 'n/a'}</div>
              </div>
              <div class="level-item">
                <div class="lv-label">Korelasi vs ${pair.analysis ? pair.analysis.benchTicker : 'BTC'}</div>
                <div class="lv-value">${pair.analysis && pair.analysis.corr !== null ? pair.analysis.corr : 'n/a'}</div>
              </div>
            </div>
            ${pair.riskNote ? `<div class="expiry-info" style="color:var(--negative)">${pair.riskNote}</div>` : ''}
          </div>
          <div class="position-status ${pair.locked ? 'locked' : 'free'}">
            <span class="lock-icon">${pair.locked ? '&#x1F512;' : '&#x1F513;'}</span>
            <span>${pair.locked ? 'Posisi Terkunci - Sinyal Aktif' : (pair.riskNote ? pair.riskNote : 'Menunggu Sinyal Baru')}</span>
          </div>

        </div>`;
    }).join('');
  }

  // ===== STATUS BAR =====
  function updateStatusBar() {
    const timeEl = document.getElementById('timeDisplay');
    const lastEl = document.getElementById('lastUpdate');
    const statusEl = document.getElementById('dataStatus');

    if (timeEl) timeEl.textContent = formatTime(new Date());
    if (lastEl && state.lastUpdate) lastEl.textContent = 'Update: ' + formatTime(state.lastUpdate);

    if (statusEl) {
      if (state.isLive) {
        statusEl.className = 'data-status live';
        statusEl.textContent = 'DATA REAL-TIME';
      } else if (state.lastUpdate && (Date.now() - state.lastUpdate.getTime()) > CONFIG.STALE_THRESHOLD) {
        statusEl.className = 'data-status stale';
        statusEl.textContent = 'DATA TERTUNDA';
      } else {
        statusEl.className = 'data-status stale';
        statusEl.textContent = 'SNAPSHOT / FALLBACK';
      }
    }
  }

  // ===== THEME =====
  function setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    document.querySelectorAll('.theme-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.theme === theme);
    });
  }

  function rotateTheme() {
    currentThemeIndex = (currentThemeIndex + 1) % THEMES.length;
    setTheme(THEMES[currentThemeIndex]);
  }

  // ===== INIT =====
  function init() {
    console.log('[cards-ui] Initializing...');

    // API key input
    const keyInput = document.getElementById('apiKeyInput');
    const saveBtn = document.getElementById('saveApiKeyBtn');
    if (keyInput && state.apiKey) keyInput.value = state.apiKey;
    if (saveBtn) saveBtn.addEventListener('click', () => {
      const key = keyInput ? keyInput.value.trim() : '';
      if (key) { saveApiKey(key); alert('API key disimpan!'); }
    });

    // Theme buttons
    document.querySelectorAll('.theme-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        setTheme(btn.dataset.theme);
        currentThemeIndex = THEMES.indexOf(btn.dataset.theme);
      });
    });

    // Auto rotate theme
    setInterval(rotateTheme, CONFIG.THEME_ROTATE_INTERVAL);

    // Clock update + live countdown refresh
    setInterval(() => { updateStatusBar(); renderCards(); }, 1000);

    // Initial fetch
    fetchAllPrices();

    // Periodic refresh (realtime polling)
    setInterval(fetchAllPrices, CONFIG.REFRESH_INTERVAL);

    console.log('[cards-ui] Ready.');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

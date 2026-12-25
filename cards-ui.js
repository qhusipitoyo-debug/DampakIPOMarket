// cards-ui.js - Market Cards UI: tema dinamis + angka bergerak + Entry/TP/SL
// Fix: Twelve Data API (CORS-friendly), Entry Position, TP/SL, Expired, Lock

(function () {
  'use strict';

  // =========================================================================
  // KONFIGURASI
  // =========================================================================
  const CONFIG = {
    REFRESH_INTERVAL: 60000,
    STALE_THRESHOLD: 300000,
    DECIMAL_PLACES: 2,
    THEME_ROTATE_INTERVAL: 30000,
    TWELVE_DATA_API: 'https://api.twelvedata.com',
    TWELVE_DATA_KEY: '2c23746a1ee34688a7ea376732c32609',
    COINGECKO_API: 'https://api.coingecko.com/api/v3',
    ATR_MULTIPLIER_TP: 2.5,
    ATR_MULTIPLIER_SL: 1.5,
    SIGNAL_EXPIRY_DAYS: 20
  };

  const NASDAQ_CORRELATION = {
    'GOLD': 0.15, 'BTC': 0.35, 'ETH': 0.30, 'ANT': 0.60,
    'SPX': 0.90, 'NDX': 0.95, 'DJI': 0.85, 'RUT': 0.70
  };

  const US_INDEX_TICKERS = ['SPX', 'NDX', 'DJI', 'RUT'];

  const DEFAULT_PAIRS = [
    { ticker: 'SPX', name: 'S&P 500', price: 0, change: 0, signal: 'HOLD', symbol: 'SPX', source: 'twelvedata', atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null },
    { ticker: 'NDX', name: 'NASDAQ 100', price: 0, change: 0, signal: 'HOLD', symbol: 'NDX', source: 'twelvedata', atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null },
    { ticker: 'DJI', name: 'Dow Jones', price: 0, change: 0, signal: 'HOLD', symbol: 'DJI', source: 'twelvedata', atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null },
    { ticker: 'RUT', name: 'Russell 2000', price: 0, change: 0, signal: 'HOLD', symbol: 'RUT', source: 'twelvedata', atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null },
    { ticker: 'GOLD', name: 'Gold (XAU/USD)', price: 0, change: 0, signal: 'HOLD', symbol: 'XAU/USD', source: 'twelvedata', atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null },
    { ticker: 'BTC', name: 'Bitcoin', price: 0, change: 0, signal: 'HOLD', symbol: 'BTC/USD', source: 'coingecko', atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null },
    { ticker: 'ETH', name: 'Ethereum', price: 0, change: 0, signal: 'HOLD', symbol: 'ETH/USD', source: 'coingecko', atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null },
    { ticker: 'ANT', name: 'Antam Gold', price: 0, change: 0, signal: 'HOLD', symbol: null, source: 'manual', atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null }
  ];

  let state = {
    pairs: JSON.parse(JSON.stringify(DEFAULT_PAIRS)),
    lastUpdate: null,
    nasdaqSignal: 0.5,
    sentiment: {},
    history: {},
    priceHistory: {},
    isLive: false
  };

  state.pairs.forEach(p => {
    state.history[p.ticker] = [];
    state.priceHistory[p.ticker] = [];
  });

  // =========================================================================
  // TWELVE DATA API
  // =========================================================================
  async function fetchFromTwelveData(symbol) {
    try {
      const url = `${CONFIG.TWELVE_DATA_API}/quote?symbol=${encodeURIComponent(symbol)}&apikey=${CONFIG.TWELVE_DATA_KEY}`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (data.status === 'error') throw new Error(data.message || 'API error');
      return {
        price: parseFloat(data.close),
        change: parseFloat(data.percent_change) || 0
      };
    } catch (err) {
      console.error(`[cards-ui] Twelve Data error for ${symbol}:`, err);
      throw err;
    }
  }

  async function fetchHistoricalFromTwelveData(symbol, outputsize = 20) {
    try {
      const url = `${CONFIG.TWELVE_DATA_API}/time_series?symbol=${encodeURIComponent(symbol)}&interval=1day&outputsize=${outputsize}&apikey=${CONFIG.TWELVE_DATA_KEY}`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (data.status === 'error') throw new Error(data.message || 'API error');
      return data.values.map(v => parseFloat(v.close)).reverse();
    } catch (err) {
      console.error(`[cards-ui] Historical error for ${symbol}:`, err);
      throw err;
    }
  }

  // =========================================================================
  // COINGECKO API
  // =========================================================================
  async function fetchFromCoinGecko(coinId) {
    try {
      const url = `${CONFIG.COINGECKO_API}/simple/price?ids=${coinId}&vs_currencies=usd&include_24hr_change=true`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (!data[coinId]) throw new Error('Coin not found');
      return {
        price: data[coinId].usd,
        change: data[coinId].usd_24h_change || 0
      };
    } catch (err) {
      console.error(`[cards-ui] CoinGecko error for ${coinId}:`, err);
      throw err;
    }
  }

  // =========================================================================
  // ATR & EMA
  // =========================================================================
  function calculateATR(prices, period = 14) {
    if (prices.length < period + 1) return 0;
    let trueRanges = [];
    for (let i = 1; i < prices.length; i++) {
      trueRanges.push(Math.abs(prices[i] - prices[i-1]));
    }
    const recent = trueRanges.slice(-period);
    return recent.reduce((a, b) => a + b, 0) / recent.length;
  }

  function calculateEMA(prices, period) {
    if (prices.length < period) return prices[prices.length - 1] || 0;
    const multiplier = 2 / (period + 1);
    let ema = prices.slice(0, period).reduce((a, b) => a + b, 0) / period;
    for (let i = period; i < prices.length; i++) {
      ema = (prices[i] - ema) * multiplier + ema;
    }
    return ema;
  }

  // =========================================================================
  // SIGNAL GENERATION dengan Entry/TP/SL
  // =========================================================================
  function generateSignalWithLevels(pair) {
    const prices = state.priceHistory[pair.ticker] || [];
    
    if (prices.length < 15) {
      pair.atr = pair.price * 0.02;
    } else {
      pair.atr = calculateATR(prices);
    }
    
    const ema20 = prices.length >= 20 ? calculateEMA(prices, 20) : pair.price;
    const ema50 = prices.length >= 50 ? calculateEMA(prices, 50) : ema20;
    
    let signal = 'HOLD';
    let entry = pair.price;
    let tp = 0, sl = 0;
    let locked = false;
    let expiredDate = null;
    
    if (ema20 > ema50 && pair.change > 0.3) {
      signal = 'BUY';
      entry = pair.price;
      tp = entry + (pair.atr * CONFIG.ATR_MULTIPLIER_TP);
      sl = entry - (pair.atr * CONFIG.ATR_MULTIPLIER_SL);
      locked = true;
      const expiry = new Date();
      expiry.setDate(expiry.getDate() + CONFIG.SIGNAL_EXPIRY_DAYS);
      expiredDate = expiry.toISOString();
    } else if (ema20 < ema50 && pair.change < -0.3) {
      signal = 'SELL';
      entry = pair.price;
      tp = entry - (pair.atr * CONFIG.ATR_MULTIPLIER_TP);
      sl = entry + (pair.atr * CONFIG.ATR_MULTIPLIER_SL);
      locked = true;
      const expiry = new Date();
      expiry.setDate(expiry.getDate() + CONFIG.SIGNAL_EXPIRY_DAYS);
      expiredDate = expiry.toISOString();
    }
    
    pair.signal = signal;
    pair.entry = entry;
    pair.tp = tp;
    pair.sl = sl;
    pair.locked = locked;
    pair.expiredDate = expiredDate;
    
    return signal;
  }

  // =========================================================================
  // FETCH ALL PRICES
  // =========================================================================
  async function fetchAllPrices() {
    console.log('[cards-ui] Fetching prices...');
    let successCount = 0;
    
    for (const pair of state.pairs) {
      try {
        if (pair.source === 'twelvedata') {
          const data = await fetchFromTwelveData(pair.symbol);
          pair.price = data.price;
          pair.change = data.change;
          
          const historical = await fetchHistoricalFromTwelveData(pair.symbol);
          state.priceHistory[pair.ticker] = historical;
          
          successCount++;
        } else if (pair.source === 'coingecko') {
          const coinId = pair.ticker === 'BTC' ? 'bitcoin' : 'ethereum';
          const data = await fetchFromCoinGecko(coinId);
          pair.price = data.price;
          pair.change = data.change;
          
          state.priceHistory[pair.ticker].push(pair.price);
          if (state.priceHistory[pair.ticker].length > 50) {
            state.priceHistory[pair.ticker].shift();
          }
          
          successCount++;
        }
      } catch (err) {
        console.warn(`[cards-ui] Failed to fetch ${pair.ticker}:`, err.message);
      }
      
      generateSignalWithLevels(pair);
    }
    
    state.isLive = successCount > 0;
    if (state.isLive) {
      state.lastUpdate = new Date();
    }
    
    console.log(`[cards-ui] Fetched ${successCount}/${state.pairs.length} pairs`);
    return successCount > 0;
  }

  // =========================================================================
  // UTILITAS
  // =========================================================================
  function formatTime(date) {
    const opts = { hour: '2-digit', minute: '2-digit', second: '2-digit' };
    const timeStr = date.toLocaleTimeString('id-ID', opts);
    const offset = -date.getTimezoneOffset() / 60;
    const tzLabel = 'UTC' + (offset >= 0 ? '+' : '') + offset;
    return timeStr + ' (' + tzLabel + ')';
  }

  function formatDate(date) {
    return date.toLocaleDateString('id-ID', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });
  }

  function formatNumber(value, decimals = CONFIG.DECIMAL_PLACES) {
    if (isNaN(value) || value === 0) return '0.00';
    return value.toFixed(decimals);
  }

  function formatPrice(value) {
    if (value >= 10000) return value.toLocaleString('en-US', { maximumFractionDigits: 0 });
    if (value >= 100) return value.toFixed(2);
    return value.toFixed(4);
  }

  function normalizeZero(value) {
    return Object.is(value, -0) ? 0 : value;
  }

  // =========================================================================
  // SENTIMENT
  // =========================================================================
  function updateSentiment() {
    state.pairs.forEach(pair => {
      if (pair.change > 0.5) state.sentiment[pair.ticker] = 0.5;
      else if (pair.change < -0.5) state.sentiment[pair.ticker] = -0.5;
      else state.sentiment[pair.ticker] = 0;
    });
    
    const ndx = state.pairs.find(p => p.ticker === 'NDX');
    if (ndx) {
      state.nasdaqSignal = Math.max(-1, Math.min(1, ndx.change / 2));
    }
  }

  // =========================================================================
  // RENDER CARDS
  // =========================================================================
  function renderCards() {
    const grid = document.getElementById('cardsGrid');
    if (!grid) return;
    
    grid.innerHTML = state.pairs.map(pair => {
      const sentimentClass = pair.signal === 'BUY' ? 'bullish' : 
                             pair.signal === 'SELL' ? 'bearish' : 'neutral';
      
      const changeClass = pair.change > 0 ? 'positive' : 
                          pair.change < 0 ? 'negative' : 'neutral';
      
      const isUSIndex = US_INDEX_TICKERS.includes(pair.ticker);
      const correlation = NASDAQ_CORRELATION[pair.ticker] || 0;
      
      const expiredInfo = pair.expiredDate ? 
        `Expired: ${new Date(pair.expiredDate).toLocaleDateString('id-ID')}` : 
        'Tidak ada sinyal aktif';
      
      return `
        <div class="market-card" data-ticker="${pair.ticker}">
          <div class="card-header">
            <span class="pair-name">${pair.ticker} - ${pair.name}</span>
            <span class="sentiment-badge ${sentimentClass}">${pair.signal}</span>
          </div>
          
          <div class="card-values">
            <div class="value-item">
              <div class="label">Harga</div>
              <div class="number ${changeClass}" data-price="${pair.ticker}">
                ${formatPrice(pair.price)}
              </div>
            </div>
            <div class="value-item">
              <div class="label">Perubahan 24h</div>
              <div class="number ${changeClass}">
                ${pair.change > 0 ? '+' : ''}${formatNumber(pair.change)}%
              </div>
            </div>
          </div>
          
          ${pair.locked ? `
            <div class="signal-bar">
              <span class="signal-label">Entry (Terkunci):</span>
              <span class="signal-value">${formatPrice(pair.entry)}</span>
            </div>
            <div class="signal-bar">
              <span class="signal-label">TP:</span>
              <span class="signal-value positive">${formatPrice(pair.tp)}</span>
            </div>
            <div class="signal-bar">
              <span class="signal-label">SL:</span>
              <span class="signal-value negative">${formatPrice(pair.sl)}</span>
            </div>
            <div class="signal-bar">
              <span class="signal-label">Status:</span>
              <span class="signal-value">${expiredInfo}</span>
            </div>
          ` : `
            <div class="signal-bar">
              <span class="signal-label">Status:</span>
              <span class="signal-value">Menunggu sinyal...</span>
            </div>
          `}
          
          <div class="signal-bar">
            <span class="signal-label">ATR:</span>
            <span class="signal-value">${formatNumber(pair.atr)}</span>
          </div>
          
          ${isUSIndex ? `
            <div class="signal-bar">
              <span class="signal-label">Korelasi NASDAQ:</span>
              <span class="signal-value">${(correlation * 100).toFixed(0)}%</span>
            </div>
          ` : `
            <div class="signal-bar">
              <span class="signal-label">Korelasi NASDAQ:</span>
              <span class="signal-value">${(correlation * 100).toFixed(0)}%</span>
            </div>
            <div class="signal-bar">
              <span class="signal-label">Info:</span>
              <span class="signal-value">Pair non-indeks AS</span>
            </div>
          `}
          
          <div class="sparkline-container">
            <canvas id="sparkline-${pair.ticker}" width="300" height="40"></canvas>
          </div>
        </div>
      `;
    }).join('');
    
    // Render sparklines
    state.pairs.forEach(pair => {
      renderSparkline(pair.ticker);
    });
  }

  // =========================================================================
  // RENDER SPARKLINE
  // =========================================================================
  function renderSparkline(ticker) {
    const canvas = document.getElementById(`sparkline-${ticker}`);
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    const prices = state.priceHistory[ticker] || [];
    
    if (prices.length < 2) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#666';
      ctx.font = '10px sans-serif';
      ctx.fillText('Data belum cukup', 10, 25);
      return;
    }
    
    const width = canvas.width;
    const height = canvas.height;
    const padding = 2;
    
    ctx.clearRect(0, 0, width, height);
    
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const range = max - min || 1;
    
    const stepX = (width - padding * 2) / (prices.length - 1);
    
    ctx.beginPath();
    ctx.strokeStyle = prices[prices.length - 1] > prices[0] ? 
      getComputedStyle(document.documentElement).getPropertyValue('--positive').trim() :
      getComputedStyle(document.documentElement).getPropertyValue('--negative').trim();
    ctx.lineWidth = 2;
    
    prices.forEach((price, i) => {
      const x = padding + i * stepX;
      const y = height - padding - ((price - min) / range) * (height - padding * 2);
      
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    
    ctx.stroke();
  }

  // =========================================================================
  // UPDATE STATUS BAR
  // =========================================================================
  function updateStatusBar() {
    const timeDisplay = document.getElementById('timeDisplay');
    const dataStatus = document.getElementById('dataStatus');
    
    if (timeDisplay) {
      const now = new Date();
      timeDisplay.textContent = `Waktu: ${formatTime(now)} | ${formatDate(now)}`;
    }
    
    if (dataStatus) {
      if (state.isLive) {
        dataStatus.className = 'data-status live';
        dataStatus.textContent = 'DATA REAL-TIME';
      } else if (state.lastUpdate && 
                 Date.now() - state.lastUpdate.getTime() < CONFIG.STALE_THRESHOLD) {
        dataStatus.className = 'data-status stale';
        dataStatus.textContent = 'DATA TERAKHIR: ' + formatTime(state.lastUpdate);
      } else {
        dataStatus.className = 'data-status error';
        dataStatus.textContent = 'KONEKSI GAGAL';
      }
    }
  }

  // =========================================================================
  // THEME SWITCHER
  // =========================================================================
  function initThemeSwitcher() {
    const buttons = document.querySelectorAll('.theme-btn');
    
    buttons.forEach(btn => {
      btn.addEventListener('click', () => {
        const theme = btn.dataset.theme;
        document.documentElement.setAttribute('data-theme', theme);
        
        buttons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        
        document.body.classList.add('theme-transitioning');
        setTimeout(() => {
          document.body.classList.remove('theme-transitioning');
        }, 500);
      });
    });
  }

  // =========================================================================
  // AUTO REFRESH
  // =========================================================================
  function startAutoRefresh() {
    setInterval(async () => {
      await fetchAllPrices();
      updateSentiment();
      renderCards();
      updateStatusBar();
    }, CONFIG.REFRESH_INTERVAL);
    
    setInterval(() => {
      updateStatusBar();
    }, 1000);
  }

  // =========================================================================
  // INIT
  // =========================================================================
  async function init() {
    console.log('[cards-ui] Initializing...');
    
    initThemeSwitcher();
    
    await fetchAllPrices();
    updateSentiment();
    renderCards();
    updateStatusBar();
    
    startAutoRefresh();
    
    console.log('[cards-ui] Ready!');
  }

  // Run on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();

// cards-ui.js - Market Cards UI: Real-time + Entry/TP/SL + Expired
// API: Twelve Data (indeks AS, Gold) + CoinGecko (kripto)

(function () {
  'use strict';

  const CONFIG = {
    REFRESH_INTERVAL: 60000,
    STALE_THRESHOLD: 300000,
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
    { ticker:'SPX', name:'S&P 500', price:0, change:0, signal:'HOLD', symbol:'SPX', source:'twelvedata', atr:0, entry:0, tp:0, sl:0, locked:false, expiredDate:null, prevPrice:0 },
    { ticker:'NDX', name:'NASDAQ 100', price:0, change:0, signal:'HOLD', symbol:'NDX', source:'twelvedata', atr:0, entry:0, tp:0, sl:0, locked:false, expiredDate:null, prevPrice:0 },
    { ticker:'DJI', name:'Dow Jones', price:0, change:0, signal:'HOLD', symbol:'DJI', source:'twelvedata', atr:0, entry:0, tp:0, sl:0, locked:false, expiredDate:null, prevPrice:0 },
    { ticker:'RUT', name:'Russell 2000', price:0, change:0, signal:'HOLD', symbol:'RUT', source:'twelvedata', atr:0, entry:0, tp:0, sl:0, locked:false, expiredDate:null, prevPrice:0 },
    { ticker:'GOLD', name:'Gold (XAU/USD)', price:0, change:0, signal:'HOLD', symbol:'XAU/USD', source:'twelvedata', atr:0, entry:0, tp:0, sl:0, locked:false, expiredDate:null, prevPrice:0 },
    { ticker:'BTC', name:'Bitcoin', price:0, change:0, signal:'HOLD', coinId:'bitcoin', source:'coingecko', atr:0, entry:0, tp:0, sl:0, locked:false, expiredDate:null, prevPrice:0 },
    { ticker:'ETH', name:'Ethereum', price:0, change:0, signal:'HOLD', coinId:'ethereum', source:'coingecko', atr:0, entry:0, tp:0, sl:0, locked:false, expiredDate:null, prevPrice:0 },
    { ticker:'ANT', name:'Antam Gold', price:0, change:0, signal:'HOLD', source:'manual', atr:0, entry:0, tp:0, sl:0, locked:false, expiredDate:null, prevPrice:0 }
  ];

  let state = {
    pairs: JSON.parse(JSON.stringify(DEFAULT_PAIRS)),
    lastUpdate: null,
    priceHistory: {},
    isLive: false,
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

  // ===== TWELVE DATA API =====
  async function fetchTwelveDataQuote(symbol) {
    const key = getApiKey();
    if (!key) throw new Error('API key belum diisi');
    const url = `${CONFIG.TWELVE_DATA_API}/quote?symbol=${encodeURIComponent(symbol)}&apikey=${key}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (data.status === 'error') throw new Error(data.message);
    return { price: parseFloat(data.close), change: parseFloat(data.percent_change) || 0 };
  }

  async function fetchTwelveDataHistorical(symbol, outputsize = 50) {
    const key = getApiKey();
    if (!key) throw new Error('API key belum diisi');
    const url = `${CONFIG.TWELVE_DATA_API}/time_series?symbol=${encodeURIComponent(symbol)}&interval=1day&outputsize=${outputsize}&apikey=${key}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (data.status === 'error') throw new Error(data.message);
    return data.values.map(v => parseFloat(v.close)).reverse();
  }

  // ===== COINGECKO API =====
  async function fetchCoinGecko(coinId) {
    const url = `${CONFIG.COINGECKO_API}/simple/price?ids=${coinId}&vs_currencies=usd&include_24hr_change=true`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (!data[coinId]) throw new Error('Coin not found');
    return { price: data[coinId].usd, change: data[coinId].usd_24h_change || 0 };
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

  // ===== SIGNAL GENERATION =====
  function generateSignal(pair) {
    const prices = state.priceHistory[pair.ticker] || [];
    pair.atr = prices.length > 14 ? calculateATR(prices) : pair.price * 0.02;
    const ema20 = prices.length >= 20 ? calculateEMA(prices, 20) : pair.price;
    const ema50 = prices.length >= 50 ? calculateEMA(prices, 50) : ema20;

    let signal = 'HOLD', entry = pair.price, tp = 0, sl = 0, locked = false, expiredDate = null;

    if (ema20 > ema50 && pair.change > 0.3) {
      signal = 'BUY'; entry = pair.price;
      tp = entry + pair.atr * CONFIG.ATR_MULTIPLIER_TP;
      sl = entry - pair.atr * CONFIG.ATR_MULTIPLIER_SL;
      locked = true;
      const exp = new Date(); exp.setDate(exp.getDate() + CONFIG.SIGNAL_EXPIRY_DAYS);
      expiredDate = exp.toISOString();
    } else if (ema20 < ema50 && pair.change < -0.3) {
      signal = 'SELL'; entry = pair.price;
      tp = entry - pair.atr * CONFIG.ATR_MULTIPLIER_TP;
      sl = entry + pair.atr * CONFIG.ATR_MULTIPLIER_SL;
      locked = true;
      const exp = new Date(); exp.setDate(exp.getDate() + CONFIG.SIGNAL_EXPIRY_DAYS);
      expiredDate = exp.toISOString();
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
    const tasks = state.pairs.map(async pair => {
      try {
        if (pair.source === 'coingecko') {
          const d = await fetchCoinGecko(pair.coinId);
          pair.prevPrice = pair.price; pair.price = d.price; pair.change = d.change;
          state.priceHistory[pair.ticker].push(d.price);
          if (state.priceHistory[pair.ticker].length > 50) state.priceHistory[pair.ticker].shift();
          success = true;
        } else if (pair.source === 'twelvedata' && getApiKey()) {
          const d = await fetchTwelveDataQuote(pair.symbol);
          pair.prevPrice = pair.price; pair.price = d.price; pair.change = d.change;
          state.priceHistory[pair.ticker].push(d.price);
          if (state.priceHistory[pair.ticker].length > 50) state.priceHistory[pair.ticker].shift();
          success = true;
        }
      } catch (err) { console.warn(`[${pair.ticker}]`, err.message); }
    });

    await Promise.allSettled(tasks);

    // Fetch historical for ATR (only if we have key)
    if (getApiKey()) {
      const histTasks = state.pairs.filter(p => p.source === 'twelvedata').map(async pair => {
        try {
          const hist = await fetchTwelveDataHistorical(pair.symbol, 50);
          state.priceHistory[pair.ticker] = hist;
        } catch (err) { console.warn(`[hist ${pair.ticker}]`, err.message); }
      });
      await Promise.allSettled(histTasks);
    }

    // Generate signals
    state.pairs.forEach(pair => { if (pair.price > 0) generateSignal(pair); });

    if (success) { state.isLive = true; state.lastUpdate = new Date(); }
    renderCards();
    updateStatusBar();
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
            <span class="sentiment-badge ${sentimentClass}">${pair.signal}</span>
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
          ${pair.locked || pair.signal !== 'HOLD' ? `
          <div class="trade-levels">
            <div class="level-title">
              <span>&#x1F4CA;</span> Level Trading (Entry / TP / SL)
            </div>
            <div class="levels-grid">
              <div class="level-item entry-lv">
                <div class="lv-label">Entry</div>
                <div class="lv-value">${formatPrice(pair.entry)}</div>
              </div>
              <div class="level-item tp-lv">
                <div class="lv-label">Take Profit</div>
                <div class="lv-value" style="color:var(--positive)">${formatPrice(pair.tp)}</div>
              </div>
              <div class="level-item sl-lv">
                <div class="lv-label">Stop Loss</div>
                <div class="lv-value" style="color:var(--negative)">${formatPrice(pair.sl)}</div>
              </div>
            </div>
          </div>` : ''}
          <div class="position-status ${pair.locked ? 'locked' : 'free'}">
            <span class="lock-icon">${pair.locked ? '&#x1F512;' : '&#x1F513;'}</span>
            <span>${pair.locked ? 'Posisi Terkunci - Sinyal Aktif' : 'Menunggu Sinyal Baru'}</span>
          </div>
          ${pair.expiredDate ? `
          <div class="expiry-info">
            Expired: ${new Date(pair.expiredDate).toLocaleDateString('id-ID', { day:'numeric', month:'short', year:'numeric' })}
          </div>` : ''}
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
        statusEl.className = 'data-status error';
        statusEl.textContent = 'MENUNGGU API KEY';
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

    // Clock update
    setInterval(updateStatusBar, 1000);

    // Initial fetch
    fetchAllPrices();

    // Periodic refresh
    setInterval(fetchAllPrices, CONFIG.REFRESH_INTERVAL);

    console.log('[cards-ui] Ready.');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

// cards-ui.js - Market Cards UI dengan Entry/TP/SL/Expired
// Fix: CORS proxy untuk Yahoo Finance, Entry Position, TP/SL, Expired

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
    API_BASE: 'https://api.coingecko.com/api/v3',
    // CORS proxy untuk bypass blokir Yahoo Finance
    CORS_PROXIES: [
      'https://api.allorigins.win/raw?url=',
      'https://corsproxy.io/?',
      'https://api.codetabs.com/v1/proxy?quest='
    ],
    YAHOO_API: 'https://query1.finance.yahoo.com/v8/finance/chart',
    // Parameter ATR untuk TP/SL
    ATR_MULTIPLIER_TP: 2.5,
    ATR_MULTIPLIER_SL: 1.5,
    // Masa expired sinyal (hari)
    SIGNAL_EXPIRY_DAYS: 20
  };

  // =========================================================================
  // KORELASI NASDAQ PER PAIR
  // =========================================================================
  const NASDAQ_CORRELATION = {
    'GOLD': 0.15, 'BTC': 0.35, 'ETH': 0.30, 'ANT': 0.60,
    'SPX': 0.90, 'NDX': 0.95, 'DJI': 0.85, 'RUT': 0.70
  };

  const US_INDEX_TICKERS = ['SPX', 'NDX', 'DJI', 'RUT'];

  // =========================================================================
  // DATA PAIR dengan metadata lengkap
  // =========================================================================
  const DEFAULT_PAIRS = [
    { 
      ticker: 'SPX', name: 'S&P 500', price: 0, change: 0, signal: 'HOLD', 
      apiId: '^GSPC', source: 'yahoo',
      atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null
    },
    { 
      ticker: 'NDX', name: 'NASDAQ 100', price: 0, change: 0, signal: 'HOLD', 
      apiId: '^NDX', source: 'yahoo',
      atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null
    },
    { 
      ticker: 'DJI', name: 'Dow Jones', price: 0, change: 0, signal: 'HOLD', 
      apiId: '^DJI', source: 'yahoo',
      atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null
    },
    { 
      ticker: 'RUT', name: 'Russell 2000', price: 0, change: 0, signal: 'HOLD', 
      apiId: '^RUT', source: 'yahoo',
      atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null
    },
    { 
      ticker: 'GOLD', name: 'Gold (XAU)', price: 0, change: 0, signal: 'HOLD', 
      apiId: 'pax-gold', source: 'coingecko',
      atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null
    },
    { 
      ticker: 'BTC', name: 'Bitcoin', price: 0, change: 0, signal: 'HOLD', 
      apiId: 'bitcoin', source: 'coingecko',
      atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null
    },
    { 
      ticker: 'ETH', name: 'Ethereum', price: 0, change: 0, signal: 'HOLD', 
      apiId: 'ethereum', source: 'coingecko',
      atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null
    },
    { 
      ticker: 'ANT', name: 'Antam Gold', price: 0, change: 0, signal: 'HOLD', 
      apiId: null, source: 'manual',
      atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null
    }
  ];

  // =========================================================================
  // STATE
  // =========================================================================
  let state = {
    pairs: JSON.parse(JSON.stringify(DEFAULT_PAIRS)),
    lastUpdate: null,
    nasdaqSignal: 0.5,
    sentiment: {},
    history: {},
    priceHistory: {},
    isLive: false,
    currentProxyIndex: 0
  };

  state.pairs.forEach(p => {
    state.history[p.ticker] = [];
    state.priceHistory[p.ticker] = [];
  });

  // =========================================================================
  // CORS PROXY HELPER
  // =========================================================================
  async function fetchWithProxy(url) {
    for (let i = 0; i < CONFIG.CORS_PROXIES.length; i++) {
      const proxyIndex = (state.currentProxyIndex + i) % CONFIG.CORS_PROXIES.length;
      const proxy = CONFIG.CORS_PROXIES[proxyIndex];
      const proxiedUrl = proxy + encodeURIComponent(url);
      
      try {
        const resp = await fetch(proxiedUrl, { 
          signal: AbortSignal.timeout(10000) 
        });
        if (resp.ok) {
          state.currentProxyIndex = proxyIndex;
          return await resp.json();
        }
      } catch (err) {
        console.warn(`[cards-ui] Proxy ${i} failed:`, err.message);
      }
    }
    throw new Error('All CORS proxies failed');
  }

  // =========================================================================
  // ATR CALCULATION (Average True Range - simplified)
  // =========================================================================
  function calculateATR(prices, period = 14) {
    if (prices.length < period + 1) return 0;
    
    let trueRanges = [];
    for (let i = 1; i < prices.length; i++) {
      const tr = Math.abs(prices[i] - prices[i-1]);
      trueRanges.push(tr);
    }
    
    // Simple moving average of true ranges
    const recent = trueRanges.slice(-period);
    return recent.reduce((a, b) => a + b, 0) / recent.length;
  }

  // =========================================================================
  // EMA CALCULATION (Exponential Moving Average)
  // =========================================================================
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
    
    if (prices.length < 20) {
      // Fallback: gunakan perubahan harga untuk estimasi
      pair.atr = pair.price * 0.02; // Default 2% volatility
    } else {
      pair.atr = calculateATR(prices);
    }
    
    const ema20 = prices.length >= 20 ? calculateEMA(prices, 20) : pair.price;
    const ema50 = prices.length >= 50 ? calculateEMA(prices, 50) : ema20;
    
    // Signal logic berdasarkan EMA crossover + ATR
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
    } 
    else if (ema20 < ema50 && pair.change < -0.3) {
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
  // REAL-TIME DATA FETCHING - COINGECKO (langsung, tanpa proxy)
  // =========================================================================
  async function fetchCryptoPrices() {
    try {
      const ids = 'bitcoin,ethereum,pax-gold';
      const url = `${CONFIG.API_BASE}/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true`;
      
      const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
      const data = await resp.json();

      // BTC
      if (data.bitcoin) {
        const btc = state.pairs.find(p => p.ticker === 'BTC');
        if (btc) {
          const oldPrice = btc.price;
          btc.price = data.bitcoin.usd;
          btc.change = data.bitcoin.usd_24h_change || 0;
          
          // Simpan history
          if (!state.priceHistory['BTC']) state.priceHistory['BTC'] = [];
          state.priceHistory['BTC'].push(btc.price);
          if (state.priceHistory['BTC'].length > 100) state.priceHistory['BTC'].shift();
          
          // Generate signal jika harga berubah
          if (oldPrice !== btc.price) {
            generateSignalWithLevels(btc);
          }
        }
      }

      // ETH
      if (data.ethereum) {
        const eth = state.pairs.find(p => p.ticker === 'ETH');
        if (eth) {
          const oldPrice = eth.price;
          eth.price = data.ethereum.usd;
          eth.change = data.ethereum.usd_24h_change || 0;
          
          if (!state.priceHistory['ETH']) state.priceHistory['ETH'] = [];
          state.priceHistory['ETH'].push(eth.price);
          if (state.priceHistory['ETH'].length > 100) state.priceHistory['ETH'].shift();
          
          if (oldPrice !== eth.price) {
            generateSignalWithLevels(eth);
          }
        }
      }

      // GOLD (PAX Gold sebagai proxy)
      if (data['pax-gold']) {
        const gold = state.pairs.find(p => p.ticker === 'GOLD');
        if (gold) {
          const oldPrice = gold.price;
          gold.price = data['pax-gold'].usd;
          gold.change = data['pax-gold'].usd_24h_change || 0;
          
          if (!state.priceHistory['GOLD']) state.priceHistory['GOLD'] = [];
          state.priceHistory['GOLD'].push(gold.price);
          if (state.priceHistory['GOLD'].length > 100) state.priceHistory['GOLD'].shift();
          
          if (oldPrice !== gold.price) {
            generateSignalWithLevels(gold);
          }
        }
      }

      return true;
    } catch (err) {
      console.error('[cards-ui] Crypto API error:', err);
      return false;
    }
  }

  // =========================================================================
  // REAL-TIME DATA FETCHING - YAHOO FINANCE (dengan CORS proxy)
  // =========================================================================
  async function fetchStockPrices() {
    const stockPairs = state.pairs.filter(p => p.source === 'yahoo' && p.apiId);
    let success = false;

    for (const pair of stockPairs) {
      try {
        const url = `${CONFIG.YAHOO_API}/${encodeURIComponent(pair.apiId)}?interval=1d&range=5d`;
        const data = await fetchWithProxy(url);

        const result = data.chart?.result?.[0];
        if (result?.meta) {
          const meta = result.meta;
          const oldPrice = pair.price;
          
          pair.price = meta.regularMarketPrice || pair.price;
          const prevClose = meta.chartPreviousClose || meta.previousClose;
          
          if (prevClose && prevClose > 0) {
            pair.change = ((pair.price - prevClose) / prevClose) * 100;
          }
          
          // Simpan harga historis dari response
          const closes = result.indicators?.quote?.[0]?.close || [];
          if (closes.length > 0) {
            if (!state.priceHistory[pair.ticker]) state.priceHistory[pair.ticker] = [];
            closes.forEach(c => {
              if (c && !state.priceHistory[pair.ticker].includes(c)) {
                state.priceHistory[pair.ticker].push(c);
              }
            });
            if (state.priceHistory[pair.ticker].length > 100) {
              state.priceHistory[pair.ticker] = state.priceHistory[pair.ticker].slice(-100);
            }
          }
          
          // Generate signal
          if (oldPrice !== pair.price || state.priceHistory[pair.ticker].length > 20) {
            generateSignalWithLevels(pair);
          }
          
          success = true;
        }
      } catch (err) {
        console.error(`[cards-ui] Yahoo API error for ${pair.ticker}:`, err.message);
      }
    }

    return success;
  }

  // =========================================================================
  // FETCH ALL PRICES
  // =========================================================================
  async function fetchAllPrices() {
    const results = await Promise.allSettled([
      fetchCryptoPrices(),
      fetchStockPrices()
    ]);

    const anySuccess = results.some(r => r.status === 'fulfilled' && r.value === true);
    state.isLive = anySuccess;

    if (anySuccess) {
      state.lastUpdate = new Date();

      // Update NASDAQ signal
      const ndx = state.pairs.find(p => p.ticker === 'NDX');
      if (ndx) {
        state.nasdaqSignal = Math.max(-1, Math.min(1, ndx.change / 2));
      }

      // Update sentiment
      state.pairs.forEach(pair => {
        if (pair.change > 0.5) state.sentiment[pair.ticker] = 0.5;
        else if (pair.change < -0.5) state.sentiment[pair.ticker] = -0.5;
        else state.sentiment[pair.ticker] = 0;
      });
    }

    return anySuccess;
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
    if (isNaN(Number(value))) return '0.00';
    return Number(value).toFixed(decimals);
  }

  function formatCurrency(value) {
    if (value >= 1000) {
      return value.toLocaleString('id-ID', { 
        minimumFractionDigits: 2, 
        maximumFractionDigits: 2 
      });
    }
    return value.toFixed(2);
  }

  function getDaysUntilExpired(expiredDate) {
    if (!expiredDate) return null;
    const expiry = new Date(expiredDate);
    const now = new Date();
    const diff = expiry - now;
    const days = Math.ceil(diff / (1000 * 60 * 60 * 24));
    return days > 0 ? days : 0;
  }

  // =========================================================================
  // RENDER CARDS dengan Entry/TP/SL/Expired
  // =========================================================================
  function renderCards() {
    const grid = document.getElementById('cardsGrid');
    if (!grid) return;

    grid.innerHTML = state.pairs.map(pair => {
      const sentiment = pair.signal === 'BUY' ? 'bullish' : 
                        pair.signal === 'SELL' ? 'bearish' : 'neutral';
      const sentimentText = pair.signal === 'BUY' ? 'BULLISH' : 
                           pair.signal === 'SELL' ? 'BEARISH' : 'NETRAL';
      
      const changeClass = pair.change > 0 ? 'positive' : 
                         pair.change < 0 ? 'negative' : 'neutral';
      
      const isUSIndex = US_INDEX_TICKERS.includes(pair.ticker);
      const daysLeft = getDaysUntilExpired(pair.expiredDate);
      
      // Trading info HTML
      let tradingInfo = '';
      if (pair.locked && pair.signal !== 'HOLD') {
        tradingInfo = `
          <div class="trading-section">
            <div class="trading-header">
              <span class="position-badge ${pair.signal === 'BUY' ? 'buy' : 'sell'}">
                ${pair.signal === 'BUY' ? '🔒 LONG' : '🔒 SHORT'}
              </span>
              <span class="expired-badge ${daysLeft <= 3 ? 'urgent' : ''}">
                ${daysLeft !== null ? daysLeft + ' hari lagi' : '-'}
              </span>
            </div>
            <div class="trading-levels">
              <div class="level-item entry">
                <span class="level-label">Entry</span>
                <span class="level-value">${formatCurrency(pair.entry)}</span>
              </div>
              <div class="level-item tp">
                <span class="level-label">TP</span>
                <span class="level-value positive">${formatCurrency(pair.tp)}</span>
              </div>
              <div class="level-item sl">
                <span class="level-label">SL</span>
                <span class="level-value negative">${formatCurrency(pair.sl)}</span>
              </div>
            </div>
            <div class="rr-ratio">
              RR: ${pair.atr > 0 ? (CONFIG.ATR_MULTIPLIER_TP / CONFIG.ATR_MULTIPLIER_SL).toFixed(1) : '-'}:1
            </div>
          </div>
        `;
      } else {
        tradingInfo = `
          <div class="trading-section waiting">
            <div class="waiting-text">⏳ Menunggu sinyal...</div>
          </div>
        `;
      }

      return `
        <div class="market-card" data-ticker="${pair.ticker}">
          <div class="card-header">
            <span class="pair-name">${pair.ticker} - ${pair.name}</span>
            <span class="sentiment-badge ${sentiment}">${sentimentText}</span>
          </div>
          
          <div class="card-values">
            <div class="value-item">
              <div class="label">Harga</div>
              <div class="number ${changeClass}">${formatCurrency(pair.price)}</div>
            </div>
            <div class="value-item">
              <div class="label">Perubahan %</div>
              <div class="number ${changeClass}">
                ${pair.change >= 0 ? '+' : ''}${formatNumber(pair.change)}%
              </div>
            </div>
            <div class="value-item">
              <div class="label">NASDAQ Korelasi</div>
              <div class="number neutral">${(NASDAQ_CORRELATION[pair.ticker] * 100).toFixed(0)}%</div>
            </div>
            <div class="value-item">
              <div class="label">Kontribusi</div>
              <div class="number neutral">${formatNumber(state.sentiment[pair.ticker] || 0)}</div>
            </div>
          </div>
          
          ${tradingInfo}
          
          <div class="signal-bar">
            <span class="signal-label">Sinyal EMA20/50 + ATR</span>
            <span class="signal-value ${changeClass}">${pair.signal}</span>
          </div>
          
          ${!isUSIndex ? '<div class="non-us-note">*Non-indeks AS: sinyal teknikal saja</div>' : ''}
        </div>
      `;
    }).join('');
  }

  // =========================================================================
  // UPDATE STATUS BAR
  // =========================================================================
  function updateStatusBar() {
    const timeDisplay = document.getElementById('timeDisplay');
    const dataStatus = document.getElementById('dataStatus');
    const lastUpdate = document.getElementById('lastUpdate');

    if (timeDisplay) {
      timeDisplay.textContent = 'Waktu: ' + formatTime(new Date());
    }

    if (lastUpdate && state.lastUpdate) {
      lastUpdate.textContent = 'Terakhir update: ' + formatTime(state.lastUpdate);
    }

    if (dataStatus) {
      if (state.isLive) {
        dataStatus.className = 'data-status live';
        dataStatus.textContent = 'DATA REAL-TIME';
      } else {
        dataStatus.className = 'data-status stale';
        dataStatus.textContent = 'DATA TERTUNDA';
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
        
        localStorage.setItem('marketCardsTheme', theme);
      });
    });

    // Load saved theme
    const savedTheme = localStorage.getItem('marketCardsTheme');
    if (savedTheme) {
      document.documentElement.setAttribute('data-theme', savedTheme);
      buttons.forEach(b => {
        b.classList.toggle('active', b.dataset.theme === savedTheme);
      });
    }
  }

  // =========================================================================
  // INIT & AUTO-REFRESH
  // =========================================================================
  async function init() {
    console.log('[cards-ui] Initializing...');
    
    initThemeSwitcher();
    
    // Initial fetch
    await fetchAllPrices();
    renderCards();
    updateStatusBar();
    
    // Auto refresh
    setInterval(async () => {
      await fetchAllPrices();
      renderCards();
      updateStatusBar();
    }, CONFIG.REFRESH_INTERVAL);

    // Update clock every second
    setInterval(updateStatusBar, 1000);

    console.log('[cards-ui] Initialized with refresh interval:', CONFIG.REFRESH_INTERVAL);
  }

  // Start
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();

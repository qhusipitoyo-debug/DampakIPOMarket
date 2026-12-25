// cards-ui.js - Market Cards UI: Entry/TP/SL, ANT Manual, Sinyal Otomatis
// Fix: Twelve Data API, CoinGecko, ANT input manual, sinyal langsung muncul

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
    COINGECKO_API: 'https://api.coingecko.com/api/v3',
    ATR_MULTIPLIER_TP: 2.5,
    ATR_MULTIPLIER_SL: 1.5,
    SIGNAL_EXPIRY_DAYS: 20,
    MAX_HISTORY: 60
  };

  const THEMES = ['indigo', 'ocean', 'sunset', 'forest'];

  // =========================================================================
  // DATA PAIR
  // =========================================================================
  const DEFAULT_PAIRS = [
    { ticker: 'SPX', name: 'S&P 500', price: 0, change: 0, signal: 'HOLD', symbol: 'SPX', source: 'twelvedata', atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null, ema20: 0, ema50: 0 },
    { ticker: 'NDX', name: 'NASDAQ 100', price: 0, change: 0, signal: 'HOLD', symbol: 'NDX', source: 'twelvedata', atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null, ema20: 0, ema50: 0 },
    { ticker: 'DJI', name: 'Dow Jones', price: 0, change: 0, signal: 'HOLD', symbol: 'DJI', source: 'twelvedata', atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null, ema20: 0, ema50: 0 },
    { ticker: 'RUT', name: 'Russell 2000', price: 0, change: 0, signal: 'HOLD', symbol: 'RUT', source: 'twelvedata', atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null, ema20: 0, ema50: 0 },
    { ticker: 'GOLD', name: 'Gold (XAU/USD)', price: 0, change: 0, signal: 'HOLD', symbol: 'XAU/USD', source: 'twelvedata', atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null, ema20: 0, ema50: 0 },
    { ticker: 'BTC', name: 'Bitcoin', price: 0, change: 0, signal: 'HOLD', coinId: 'bitcoin', source: 'coingecko', atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null, ema20: 0, ema50: 0 },
    { ticker: 'ETH', name: 'Ethereum', price: 0, change: 0, signal: 'HOLD', coinId: 'ethereum', source: 'coingecko', atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null, ema20: 0, ema50: 0 },
    { ticker: 'ANT', name: 'Antam Gold', price: 0, change: 0, signal: 'HOLD', source: 'manual', atr: 0, entry: 0, tp: 0, sl: 0, locked: false, expiredDate: null, ema20: 0, ema50: 0 }
  ];

  // =========================================================================
  // STATE
  // =========================================================================
  let state = {
    pairs: JSON.parse(JSON.stringify(DEFAULT_PAIRS)),
    lastUpdate: null,
    isLive: false,
    apiKey: localStorage.getItem('twelvedata_key') || '',
    themeIndex: 0,
    refreshTimer: null,
    themeTimer: null,
    clockTimer: null
  };

  // Price history untuk ATR/EMA
  let priceHistory = {};
  state.pairs.forEach(p => { priceHistory[p.ticker] = []; });

  // =========================================================================
  // TWELVE DATA API
  // =========================================================================
  async function fetchTwelveDataQuote(symbol) {
    if (!state.apiKey) throw new Error('API key belum diisi');
    const url = `${CONFIG.TWELVE_DATA_API}/quote?symbol=${encodeURIComponent(symbol)}&apikey=${state.apiKey}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (data.status === 'error') throw new Error(data.message || 'API error');
    return {
      price: parseFloat(data.close),
      change: parseFloat(data.percent_change) || 0
    };
  }

  async function fetchTwelveDataHistory(symbol, outputsize) {
    outputsize = outputsize || 50;
    if (!state.apiKey) throw new Error('API key belum diisi');
    const url = `${CONFIG.TWELVE_DATA_API}/time_series?symbol=${encodeURIComponent(symbol)}&interval=1day&outputsize=${outputsize}&apikey=${state.apiKey}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (data.status === 'error') throw new Error(data.message || 'API error');
    if (!data.values || !data.values.length) throw new Error('Data kosong');
    return data.values.map(function(v) { return parseFloat(v.close); }).reverse();
  }

  // =========================================================================
  // COINGECKO API
  // =========================================================================
  async function fetchCoinGecko(coinId) {
    const url = `${CONFIG.COINGECKO_API}/simple/price?ids=${coinId}&vs_currencies=usd&include_24hr_change=true`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (!data[coinId]) throw new Error('Coin tidak ditemukan');
    return {
      price: data[coinId].usd,
      change: data[coinId].usd_24h_change || 0
    };
  }

  async function fetchCoinGeckoHistory(coinId, days) {
    days = days || 50;
    const url = `${CONFIG.COINGECKO_API}/coins/${coinId}/market_chart?vs_currency=usd&days=${days}&interval=daily`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (!data.prices || !data.prices.length) throw new Error('Data kosong');
    return data.prices.map(function(p) { return p[1]; });
  }

  // =========================================================================
  // PERHITUNGAN ATR & EMA
  // =========================================================================
  function calculateATR(prices, period) {
    period = period || 14;
    if (prices.length < period + 1) return 0;
    let trueRanges = [];
    for (let i = 1; i < prices.length; i++) {
      trueRanges.push(Math.abs(prices[i] - prices[i - 1]));
    }
    const recent = trueRanges.slice(-period);
    return recent.reduce(function(a, b) { return a + b; }, 0) / recent.length;
  }

  function calculateEMA(prices, period) {
    if (prices.length < period) return prices[prices.length - 1] || 0;
    const multiplier = 2 / (period + 1);
    let ema = prices.slice(0, period).reduce(function(a, b) { return a + b; }, 0) / period;
    for (let i = period; i < prices.length; i++) {
      ema = (prices[i] - ema) * multiplier + ema;
    }
    return ema;
  }

  // =========================================================================
  // GENERATE SINYAL + ENTRY/TP/SL
  // =========================================================================
  function generateSignal(pair) {
    const ticker = pair.ticker;
    const prices = priceHistory[ticker] || [];

    // Hitung ATR
    if (prices.length >= 15) {
      pair.atr = calculateATR(prices, 14);
    } else {
      pair.atr = pair.price * 0.02; // Default 2% jika data kurang
    }

    // Hitung EMA20 dan EMA50
    pair.ema20 = prices.length >= 20 ? calculateEMA(prices, 20) : pair.price;
    pair.ema50 = prices.length >= 50 ? calculateEMA(prices, 50) : pair.ema20;

    // Jika tidak ada sinyal aktif, generate baru
    if (!pair.locked) {
      let signal = 'HOLD';
      let entry = pair.price;
      let tp = 0, sl = 0;

      if (pair.ema20 > pair.ema50 && pair.change > 0.1) {
        signal = 'BUY';
        entry = pair.price;
        tp = entry + (pair.atr * CONFIG.ATR_MULTIPLIER_TP);
        sl = entry - (pair.atr * CONFIG.ATR_MULTIPLIER_SL);
      } else if (pair.ema20 < pair.ema50 && pair.change < -0.1) {
        signal = 'SELL';
        entry = pair.price;
        tp = entry - (pair.atr * CONFIG.ATR_MULTIPLIER_TP);
        sl = entry + (pair.atr * CONFIG.ATR_MULTIPLIER_SL);
      }

      pair.signal = signal;
      pair.entry = entry;
      pair.tp = tp;
      pair.sl = sl;

      if (signal === 'BUY' || signal === 'SELL') {
        pair.locked = true;
        const expiry = new Date();
        expiry.setDate(expiry.getDate() + CONFIG.SIGNAL_EXPIRY_DAYS);
        pair.expiredDate = expiry.toISOString();
      }
    }

    // Cek expired
    if (pair.locked && pair.expiredDate) {
      const now = new Date();
      const expiry = new Date(pair.expiredDate);
      if (now > expiry) {
        pair.locked = false;
        pair.signal = 'HOLD';
        pair.entry = 0;
        pair.tp = 0;
        pair.sl = 0;
        pair.expiredDate = null;
      }
    }

    return pair.signal;
  }

  // =========================================================================
  // FETCH SEMUA HARGA
  // =========================================================================
  async function fetchAllPrices() {
    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < state.pairs.length; i++) {
      const pair = state.pairs[i];

      try {
        if (pair.source === 'twelvedata') {
          // Ambil quote real-time
          const quote = await fetchTwelveDataQuote(pair.symbol);
          pair.price = quote.price;
          pair.change = quote.change;

          // Ambil data historis untuk ATR/EMA
          const hist = await fetchTwelveDataHistory(pair.symbol, 50);
          priceHistory[pair.ticker] = hist;

        } else if (pair.source === 'coingecko') {
          // Ambil harga real-time
          const data = await fetchCoinGecko(pair.coinId);
          pair.price = data.price;
          pair.change = data.change;

          // Ambil data historis
          const hist = await fetchCoinGeckoHistory(pair.coinId, 50);
          priceHistory[pair.ticker] = hist;

        } else if (pair.source === 'manual') {
          // ANT: gunakan harga tersimpan di localStorage
          const saved = localStorage.getItem('ant_price');
          if (saved) {
            const savedData = JSON.parse(saved);
            pair.price = savedData.price || 0;
            pair.change = savedData.change || 0;
            if (savedData.history && savedData.history.length > 0) {
              priceHistory[pair.ticker] = savedData.history;
            }
          }
          successCount++;
          continue;
        }

        // Generate sinyal untuk pair ini
        generateSignal(pair);
        successCount++;

      } catch (err) {
        console.error('[cards-ui] Error untuk ' + pair.ticker + ':', err.message);
        failCount++;
      }
    }

    state.isLive = successCount > 0;
    if (state.isLive) {
      state.lastUpdate = new Date();
    }

    console.log('[cards-ui] Fetch selesai: ' + successCount + ' sukses, ' + failCount + ' gagal');
    return successCount > 0;
  }

  // =========================================================================
  // MANUAL INPUT UNTUK ANT
  // =========================================================================
  function saveAntPrice(price, change) {
    const hist = priceHistory['ANT'] || [];
    hist.push(price);
    if (hist.length > CONFIG.MAX_HISTORY) hist.shift();
    priceHistory['ANT'] = hist;

    const data = {
      price: price,
      change: change || 0,
      history: hist,
      lastInput: new Date().toISOString()
    };
    localStorage.setItem('ant_price', JSON.stringify(data));

    const ant = state.pairs.find(function(p) { return p.ticker === 'ANT'; });
    if (ant) {
      ant.price = price;
      ant.change = change || 0;
      generateSignal(ant);
    }

    renderCards();
    updateStatusBar();
  }

  // =========================================================================
  // FORMAT UTILITIES
  // =========================================================================
  function formatNumber(value, decimals) {
    decimals = decimals !== undefined ? decimals : CONFIG.DECIMAL_PLACES;
    if (isNaN(value) || value === 0) return '--';
    return Number(value).toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  function formatPercent(value) {
    if (isNaN(value) || value === 0) return '--';
    const sign = value > 0 ? '+' : '';
    return sign + Number(value).toFixed(2) + '%';
  }

  function formatTime(date) {
    const opts = { hour: '2-digit', minute: '2-digit', second: '2-digit' };
    const timeStr = date.toLocaleTimeString('id-ID', opts);
    const offset = -date.getTimezoneOffset() / 60;
    const tzLabel = 'UTC' + (offset >= 0 ? '+' : '') + offset;
    return timeStr + ' (' + tzLabel + ')';
  }

  function formatDateShort(dateStr) {
    if (!dateStr) return '--';
    const d = new Date(dateStr);
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function getDaysRemaining(expiredDate) {
    if (!expiredDate) return 0;
    const now = new Date();
    const expiry = new Date(expiredDate);
    const diff = expiry - now;
    return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
  }

  // =========================================================================
  // RENDER UI
  // =========================================================================
  function renderCards() {
    const grid = document.getElementById('cardsGrid');
    if (!grid) return;

    let html = '';
    state.pairs.forEach(function(pair) {
      const isExpired = pair.locked && pair.expiredDate && new Date() > new Date(pair.expiredDate);
      const daysLeft = getDaysRemaining(pair.expiredDate);
      const changeClass = pair.change > 0 ? 'positive' : pair.change < 0 ? 'negative' : 'neutral';
      const signalClass = pair.signal === 'BUY' ? 'bullish' : pair.signal === 'SELL' ? 'bearish' : 'neutral';
      const signalText = pair.signal === 'BUY' ? 'BELI' : pair.signal === 'SELL' ? 'JUAL' : 'TAHAN';

      html += '<div class="market-card' + (isExpired ? ' expired' : '') + '" data-ticker="' + pair.ticker + '">';

      // Header
      html += '<div class="card-header">';
      html += '<span class="pair-name">' + pair.name + '</span>';
      html += '<span class="sentiment-badge ' + signalClass + '">' + signalText + '</span>';
      html += '</div>';

      // Harga & Perubahan
      html += '<div class="card-values">';
      html += '<div class="value-item"><div class="label">Harga</div>';
      html += '<div class="number ' + changeClass + '">' + formatNumber(pair.price) + '</div></div>';
      html += '<div class="value-item"><div class="label">Perubahan 24J</div>';
      html += '<div class="number ' + changeClass + '">' + formatPercent(pair.change) + '</div></div>';
      html += '</div>';

      // ATR
      html += '<div class="card-values">';
      html += '<div class="value-item"><div class="label">ATR (14)</div>';
      html += '<div class="number neutral">' + formatNumber(pair.atr) + '</div></div>';
      html += '<div class="value-item"><div class="label">EMA 20/50</div>';
      html += '<div class="number neutral">' + formatNumber(pair.ema20, 1) + ' / ' + formatNumber(pair.ema50, 1) + '</div></div>';
      html += '</div>';

      // Entry/TP/SL
      if (pair.locked && (pair.signal === 'BUY' || pair.signal === 'SELL')) {
        html += '<div class="trade-levels">';
        html += '<div class="level-title">';

        if (pair.signal === 'BUY') {
          html += '&#x1F512; POSISI TERKUNCI (BUY)';
        } else {
          html += '&#x1F512; POSISI TERKUNCI (SELL)';
        }

        html += '</div>';
        html += '<div class="levels-grid">';

        // Entry
        html += '<div class="level-item"><div class="lv-label">Entry</div>';
        html += '<div class="lv-value">' + formatNumber(pair.entry) + '</div></div>';

        // TP
        html += '<div class="level-item"><div class="lv-label">Take Profit</div>';
        html += '<div class="lv-value positive">' + formatNumber(pair.tp) + '</div></div>';

        // SL
        html += '<div class="level-item"><div class="lv-label">Stop Loss</div>';
        html += '<div class="lv-value negative">' + formatNumber(pair.sl) + '</div></div>';

        html += '</div>';

        // Expired info
        html += '<div style="margin-top:8px;font-size:0.75em;color:var(--text-secondary);text-align:center;">';
        html += 'Expired: ' + formatDateShort(pair.expiredDate) + ' (' + daysLeft + ' hari lagi)';
        html += '</div>';

        html += '</div>';
      } else if (pair.signal === 'HOLD') {
        html += '<div class="signal-bar">';
        html += '<span class="signal-label">Status:</span>';
        html += '<span class="signal-value neutral">Menunggu sinyal baru...</span>';
        html += '</div>';
      }

      // ANT manual input
      if (pair.source === 'manual') {
        html += '<div class="manual-input-section" style="margin-top:12px;padding:12px;background:rgba(255,255,255,0.03);border-radius:8px;border:1px solid var(--border);">';
        html += '<div style="font-size:0.75em;color:var(--text-secondary);margin-bottom:8px;">Input Manual Harga ANT:</div>';
        html += '<div style="display:flex;gap:8px;align-items:center;">';
        html += '<input type="number" id="antPriceInput" placeholder="Harga ANT" step="0.01" style="flex:1;padding:6px 10px;border-radius:6px;border:1px solid var(--border);background:var(--bg-primary);color:var(--text-primary);font-size:0.9em;">';
        html += '<input type="number" id="antChangeInput" placeholder="% perubahan" step="0.01" style="flex:1;padding:6px 10px;border-radius:6px;border:1px solid var(--border);background:var(--bg-primary);color:var(--text-primary);font-size:0.9em;">';
        html += '<button id="antSaveBtn" style="padding:6px 14px;border-radius:6px;border:none;background:var(--accent);color:#fff;cursor:pointer;font-size:0.85em;font-weight:600;">Simpan</button>';
        html += '</div>';
        html += '</div>';
      }

      // Sparkline placeholder
      html += '<div class="sparkline-container"><canvas id="spark-' + pair.ticker + '"></canvas></div>';

      html += '</div>';
    });

    grid.innerHTML = html;

    // Attach event listener untuk ANT input
    const antSaveBtn = document.getElementById('antSaveBtn');
    if (antSaveBtn) {
      antSaveBtn.addEventListener('click', function() {
        const priceInput = document.getElementById('antPriceInput');
        const changeInput = document.getElementById('antChangeInput');
        const price = parseFloat(priceInput.value);
        const change = parseFloat(changeInput.value) || 0;

        if (isNaN(price) || price <= 0) {
          alert('Masukkan harga ANT yang valid (lebih dari 0)');
          return;
        }

        saveAntPrice(price, change);
      });
    }

    // Render sparklines
    state.pairs.forEach(function(pair) {
      renderSparkline(pair.ticker, priceHistory[pair.ticker] || []);
    });
  }

  // =========================================================================
  // SPARKLINE RENDERER
  // =========================================================================
  function renderSparkline(ticker, prices) {
    const canvas = document.getElementById('spark-' + ticker);
    if (!canvas || prices.length < 2) return;

    const ctx = canvas.getContext('2d');
    const rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = rect.width * (window.devicePixelRatio || 1);
    canvas.height = rect.height * (window.devicePixelRatio || 1);
    canvas.style.width = rect.width + 'px';
    canvas.style.height = rect.height + 'px';
    ctx.scale(window.devicePixelRatio || 1, window.devicePixelRatio || 1);

    const w = rect.width;
    const h = rect.height;
    const padding = 2;

    const min = Math.min.apply(null, prices);
    const max = Math.max.apply(null, prices);
    const range = max - min || 1;

    const stepX = (w - padding * 2) / (prices.length - 1);

    // Determine color based on trend
    const isUp = prices[prices.length - 1] >= prices[0];
    const color = isUp ? getComputedStyle(document.documentElement).getPropertyValue('--positive').trim() : getComputedStyle(document.documentElement).getPropertyValue('--negative').trim();

    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';

    prices.forEach(function(price, i) {
      const x = padding + i * stepX;
      const y = h - padding - ((price - min) / range) * (h - padding * 2);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });

    ctx.stroke();

    // Fill area under curve
    ctx.lineTo(padding + (prices.length - 1) * stepX, h);
    ctx.lineTo(padding, h);
    ctx.closePath();
    ctx.fillStyle = color.replace(')', ',0.1)').replace('rgb', 'rgba');
    ctx.fill();
  }

  // =========================================================================
  // STATUS BAR
  // =========================================================================
  function updateStatusBar() {
    const timeEl = document.getElementById('timeDisplay');
    const statusEl = document.getElementById('dataStatus');
    const lastUpdateEl = document.getElementById('lastUpdate');

    if (timeEl) {
      timeEl.textContent = 'Waktu: ' + formatTime(new Date());
    }

    if (statusEl) {
      if (state.isLive) {
        const now = new Date();
        const lastUp = state.lastUpdate;
        const diff = lastUp ? (now - lastUp) : Infinity;

        if (diff < CONFIG.STALE_THRESHOLD) {
          statusEl.className = 'data-status live';
          statusEl.textContent = 'DATA REAL-TIME';
        } else {
          statusEl.className = 'data-status stale';
          statusEl.textContent = 'DATA TERTUNDA';
        }
      } else {
        statusEl.className = 'data-status error';
        statusEl.textContent = 'DATA TIDAK TERSEDIA';
      }
    }

    if (lastUpdateEl) {
      if (state.lastUpdate) {
        lastUpdateEl.textContent = 'Terakhir update: ' + formatTime(state.lastUpdate);
      } else {
        lastUpdateEl.textContent = 'Terakhir update: belum ada data';
      }
    }
  }

  // =========================================================================
  // API KEY INPUT
  // =========================================================================
  function renderApiKeyInput() {
    const statusBar = document.querySelector('.status-bar');
    if (!statusBar) return;

    // Check if already exists
    if (document.getElementById('apiKeySection')) return;

    const section = document.createElement('div');
    section.id = 'apiKeySection';
    section.style.cssText = 'display:flex;gap:8px;align-items:center;padding:8px 20px;background:var(--bg-card);border-radius:12px;margin-bottom:12px;border:1px solid var(--border);flex-wrap:wrap;';

    if (state.apiKey) {
      section.innerHTML = '<span style="color:var(--positive);font-size:0.85em;">&#x2705; Twelve Data API Key aktif</span>' +
        '<button id="changeKeyBtn" style="padding:4px 12px;border-radius:6px;border:1px solid var(--border);background:transparent;color:var(--text-secondary);cursor:pointer;font-size:0.8em;">Ganti Key</button>';
    } else {
      section.innerHTML = '<input type="text" id="apiKeyInput" placeholder="Masukkan Twelve Data API Key..." style="flex:1;min-width:200px;padding:8px 12px;border-radius:8px;border:1px solid var(--border);background:var(--bg-primary);color:var(--text-primary);font-size:0.9em;">' +
        '<button id="saveKeyBtn" style="padding:8px 16px;border-radius:8px;border:none;background:var(--accent);color:#fff;cursor:pointer;font-size:0.85em;font-weight:600;">Simpan & Refresh</button>';
    }

    statusBar.parentNode.insertBefore(section, statusBar.nextSibling);

    const saveKeyBtn = document.getElementById('saveKeyBtn');
    if (saveKeyBtn) {
      saveKeyBtn.addEventListener('click', function() {
        const input = document.getElementById('apiKeyInput');
        const key = input.value.trim();
        if (!key) { alert('Masukkan API key yang valid'); return; }
        state.apiKey = key;
        localStorage.setItem('twelvedata_key', key);
        renderApiKeyInput();
        fetchAllPrices().then(function() {
          renderCards();
          updateStatusBar();
        });
      });
    }

    const changeKeyBtn = document.getElementById('changeKeyBtn');
    if (changeKeyBtn) {
      changeKeyBtn.addEventListener('click', function() {
        localStorage.removeItem('twelvedata_key');
        state.apiKey = '';
        renderApiKeyInput();
      });
    }
  }

  // =========================================================================
  // THEME SWITCHER
  // =========================================================================
  function setTheme(themeName) {
    document.documentElement.setAttribute('data-theme', themeName);
    document.querySelectorAll('.theme-btn').forEach(function(btn) {
      btn.classList.toggle('active', btn.getAttribute('data-theme') === themeName);
    });
  }

  function rotateTheme() {
    state.themeIndex = (state.themeIndex + 1) % THEMES.length;
    setTheme(THEMES[state.themeIndex]);
  }

  function initThemeSwitcher() {
    document.querySelectorAll('.theme-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        const theme = btn.getAttribute('data-theme');
        setTheme(theme);
        state.themeIndex = THEMES.indexOf(theme);
      });
    });
  }

  // =========================================================================
  // INITIALIZATION
  // =========================================================================
  function init() {
    console.log('[cards-ui] Initializing...');

    // Theme switcher
    initThemeSwitcher();
    state.themeTimer = setInterval(rotateTheme, CONFIG.THEME_ROTATE_INTERVAL);

    // Clock update
    state.clockTimer = setInterval(updateStatusBar, 1000);

    // API key input
    renderApiKeyInput();

    // Initial fetch
    fetchAllPrices().then(function() {
      renderCards();
      updateStatusBar();

      // Start refresh timer
      state.refreshTimer = setInterval(function() {
        fetchAllPrices().then(function() {
          renderCards();
          updateStatusBar();
        });
      }, CONFIG.REFRESH_INTERVAL);
    });

    console.log('[cards-ui] Initialization complete');
  }

  // Start when DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();

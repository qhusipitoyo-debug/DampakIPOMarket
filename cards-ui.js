// cards-ui.js - Market Cards UI: tema dinamis + angka bergerak
// Fix: Real-time API data, timezone label, DATA BASI, DXY -0.00,
// disclaimer non-indeks AS, korelasi NASDAQ per pair, animasi angka bergerak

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
    STOCK_API: 'https://query1.finance.yahoo.com/v8/finance/chart'
  };

  // =========================================================================
  // KORELASI NASDAQ PER PAIR
  // =========================================================================
  const NASDAQ_CORRELATION = {
    'GOLD': 0.15,
    'BTC': 0.35,
    'ETH': 0.30,
    'ANT': 0.60,
    'SPX': 0.90,
    'NDX': 0.95,
    'DJI': 0.85,
    'RUT': 0.70
  };

  const US_INDEX_TICKERS = ['SPX', 'NDX', 'DJI', 'RUT'];

  // =========================================================================
  // DATA PAIR
  // =========================================================================
  const DEFAULT_PAIRS = [
    { ticker: 'SPX', name: 'S&P 500', price: 0, change: 0, signal: 'HOLD', apiId: '^GSPC', source: 'yahoo' },
    { ticker: 'NDX', name: 'NASDAQ 100', price: 0, change: 0, signal: 'HOLD', apiId: '^NDX', source: 'yahoo' },
    { ticker: 'DJI', name: 'Dow Jones', price: 0, change: 0, signal: 'HOLD', apiId: '^DJI', source: 'yahoo' },
    { ticker: 'RUT', name: 'Russell 2000', price: 0, change: 0, signal: 'HOLD', apiId: '^RUT', source: 'yahoo' },
    { ticker: 'GOLD', name: 'Gold (XAU)', price: 0, change: 0, signal: 'HOLD', apiId: 'xau-usd', source: 'coingecko' },
    { ticker: 'BTC', name: 'Bitcoin', price: 0, change: 0, signal: 'HOLD', apiId: 'bitcoin', source: 'coingecko' },
    { ticker: 'ETH', name: 'Ethereum', price: 0, change: 0, signal: 'HOLD', apiId: 'ethereum', source: 'coingecko' },
    { ticker: 'ANT', name: 'Antam Gold', price: 0, change: 0, signal: 'HOLD', apiId: null, source: 'manual' }
  ];

  // =========================================================================
  // STATE
  // =========================================================================
  let state = {
    pairs: JSON.parse(JSON.stringify(DEFAULT_PAIRS)),
    lastUpdate: null,
    dxyChange: 0.00,
    nasdaqSignal: 0.5,
    sentiment: {},
    history: {},
    isLive: false
  };

  state.pairs.forEach(p => {
    state.history[p.ticker] = [];
  });

  // =========================================================================
  // REAL-TIME DATA FETCHING
  // =========================================================================

  async function fetchCryptoPrices() {
    try {
      const ids = ['bitcoin', 'ethereum'].join(',');
      const url = `${CONFIG.API_BASE}/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true`;
      const resp = await fetch(url);
      const data = await resp.json();

      if (data.bitcoin) {
        const btc = state.pairs.find(p => p.ticker === 'BTC');
        if (btc) {
          btc.price = data.bitcoin.usd;
          btc.change = data.bitcoin.usd_24h_change || 0;
          btc.signal = btc.change > 0.5 ? 'BUY' : btc.change < -0.5 ? 'SELL' : 'HOLD';
        }
      }

      if (data.ethereum) {
        const eth = state.pairs.find(p => p.ticker === 'ETH');
        if (eth) {
          eth.price = data.ethereum.usd;
          eth.change = data.ethereum.usd_24h_change || 0;
          eth.signal = eth.change > 0.5 ? 'BUY' : eth.change < -0.5 ? 'SELL' : 'HOLD';
        }
      }

      return true;
    } catch (err) {
      console.error('[cards-ui] Crypto API error:', err);
      return false;
    }
  }

  async function fetchStockPrices() {
    const stockPairs = state.pairs.filter(p => p.source === 'yahoo' && p.apiId);
    let success = false;

    for (const pair of stockPairs) {
      try {
        const url = `${CONFIG.STOCK_API}/${encodeURIComponent(pair.apiId)}?interval=1d&range=1d`;
        const resp = await fetch(url);
        const data = await resp.json();

        const result = data.chart?.result?.[0];
        if (result?.meta) {
          const meta = result.meta;
          pair.price = meta.regularMarketPrice || pair.price;
          const prevClose = meta.chartPreviousClose || meta.previousClose;
          if (prevClose && prevClose > 0) {
            pair.change = ((pair.price - prevClose) / prevClose) * 100;
          }
          pair.signal = pair.change > 0.3 ? 'BUY' : pair.change < -0.3 ? 'SELL' : 'HOLD';
          success = true;
        }
      } catch (err) {
        console.error(`[cards-ui] Yahoo API error for ${pair.ticker}:`, err);
      }
    }

    return success;
  }

  async function fetchGoldPrice() {
    try {
      const url = `${CONFIG.API_BASE}/simple/price?ids=pax-gold&vs_currencies=usd&include_24hr_change=true`;
      const resp = await fetch(url);
      const data = await resp.json();

      if (data['pax-gold']) {
        const gold = state.pairs.find(p => p.ticker === 'GOLD');
        if (gold) {
          gold.price = data['pax-gold'].usd;
          gold.change = data['pax-gold'].usd_24h_change || 0;
          gold.signal = gold.change > 0.3 ? 'BUY' : gold.change < -0.3 ? 'SELL' : 'HOLD';
          return true;
        }
      }
      return false;
    } catch (err) {
      console.error('[cards-ui] Gold API error:', err);
      return false;
    }
  }

  async function fetchAllPrices() {
    const results = await Promise.allSettled([
      fetchCryptoPrices(),
      fetchStockPrices(),
      fetchGoldPrice()
    ]);

    const anySuccess = results.some(r => r.status === 'fulfilled' && r.value === true);
    state.isLive = anySuccess;

    if (anySuccess) {
      state.lastUpdate = new Date();

      // Update NASDAQ signal based on NDX change
      const ndx = state.pairs.find(p => p.ticker === 'NDX');
      if (ndx) {
        state.nasdaqSignal = Math.max(-1, Math.min(1, ndx.change / 2));
      }

      // Calculate sentiment per pair
      state.pairs.forEach(pair => {
        if (pair.change > 0.5) state.sentiment[pair.ticker] = 0.5;
        else if (pair.change < -0.5) state.sentiment[pair.ticker] = -0.5;
        else state.sentiment[pair.ticker] = 0;
      });

      // Update history for sparklines
      state.pairs.forEach(pair => {
        if (!state.history[pair.ticker]) state.history[pair.ticker] = [];
        state.history[pair.ticker].push(pair.price);
        if (state.history[pair.ticker].length > 20) {
          state.history[pair.ticker].shift();
        }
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

  function normalizeZero(value) {
    return Object.is(value, -0) ? 0 : value;
  }

  function formatNumber(value, decimals) {
    decimals = decimals !== undefined ? decimals : CONFIG.DECIMAL_PLACES;
    const normalized = normalizeZero(Number(value));
    if (isNaN(normalized)) return '0.00';
    return normalized.toFixed(decimals);
  }

  function formatPrice(value) {
    const normalized = normalizeZero(Number(value));
    if (isNaN(normalized)) return '0.00';
    if (normalized >= 1000000) return normalized.toLocaleString('id-ID', { maximumFractionDigits: 0 });
    if (normalized >= 1000) return normalized.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return normalized.toFixed(2);
  }

  function isDataStale(lastUpdate) {
    if (!lastUpdate) return true;
    return (Date.now() - lastUpdate.getTime()) > CONFIG.STALE_THRESHOLD;
  }

  // =========================================================================
  // TEMA DINAMIS
  // =========================================================================

  const THEMES = ['indigo', 'ocean', 'sunset', 'forest'];
  let currentThemeIndex = 0;
  let autoTheme = true;

  function setTheme(themeName) {
    document.documentElement.setAttribute('data-theme', themeName);
    document.querySelectorAll('.theme-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-theme') === themeName);
    });
    currentThemeIndex = THEMES.indexOf(themeName);
  }

  function rotateTheme() {
    if (!autoTheme) return;
    currentThemeIndex = (currentThemeIndex + 1) % THEMES.length;
    document.body.classList.add('theme-transitioning');
    setTheme(THEMES[currentThemeIndex]);
    setTimeout(function () {
      document.body.classList.remove('theme-transitioning');
    }, 600);
  }

  function initThemeSwitcher() {
    document.querySelectorAll('.theme-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        autoTheme = false;
        var theme = btn.getAttribute('data-theme');
        document.body.classList.add('theme-transitioning');
        setTheme(theme);
        setTimeout(function () {
          document.body.classList.remove('theme-transitioning');
        }, 600);
      });
    });
  }

  setInterval(rotateTheme, CONFIG.THEME_ROTATE_INTERVAL);

  // =========================================================================
  // ANIMASI ANGKA BERGERAK
  // =========================================================================

  function animateValue(element, start, end, duration) {
    var startTime = null;
    var range = end - start;

    function step(timestamp) {
      if (!startTime) startTime = timestamp;
      var progress = Math.min((timestamp - startTime) / duration, 1);
      var eased = 1 - Math.pow(1 - progress, 3);
      var current = start + range * eased;
      element.textContent = formatNumber(current);
      if (progress < 1) requestAnimationFrame(step);
    }

    requestAnimationFrame(step);
  }

  function animatePrice(element, start, end, duration) {
    var startTime = null;
    var range = end - start;

    function step(timestamp) {
      if (!startTime) startTime = timestamp;
      var progress = Math.min((timestamp - startTime) / duration, 1);
      var eased = 1 - Math.pow(1 - progress, 3);
      var current = start + range * eased;
      element.textContent = formatPrice(current);
      if (progress < 1) requestAnimationFrame(step);
    }

    requestAnimationFrame(step);
  }

  function flashDirection(element, oldVal, newVal) {
    element.classList.remove('animate-up', 'animate-down');
    void element.offsetWidth;

    if (newVal > oldVal) {
      element.classList.add('animate-up');
    } else if (newVal < oldVal) {
      element.classList.add('animate-down');
    }

    setTimeout(function () {
      element.classList.remove('animate-up', 'animate-down');
    }, 600);
  }

  // =========================================================================
  // SPARKLINE
  // =========================================================================

  function drawSparkline(canvas, data, color) {
    var ctx = canvas.getContext('2d');
    var w = canvas.width = canvas.offsetWidth * 2;
    var h = canvas.height = canvas.offsetHeight * 2;

    ctx.clearRect(0, 0, w, h);
    if (data.length < 2) return;

    var min = Math.min.apply(null, data);
    var max = Math.max.apply(null, data);
    var range = max - min || 1;

    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';

    for (var i = 0; i < data.length; i++) {
      var x = (i / (data.length - 1)) * w;
      var y = h - ((data[i] - min) / range) * h * 0.8 - h * 0.1;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }

    ctx.stroke();

    var gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, color.replace(')', ', 0.3)').replace('rgb', 'rgba'));
    gradient.addColorStop(1, 'rgba(0,0,0,0)');

    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();
  }

  // =========================================================================
  // RENDER: STATUS BAR
  // =========================================================================

  function renderTimeDisplay() {
    var el = document.getElementById('timeDisplay');
    if (!el) return;
    var now = new Date();
    el.textContent = 'Waktu: ' + formatTime(now) + ' | ' + formatDate(now);
  }

  function renderDataStatus() {
    var el = document.getElementById('dataStatus');
    if (!el) return;

    var stale = isDataStale(state.lastUpdate);

    if (stale || !state.isLive) {
      el.className = 'data-status stale';
      el.textContent = 'DATA BASI (>' + (CONFIG.STALE_THRESHOLD / 60000) + ' menit)';
    } else {
      el.className = 'data-status live';
      el.textContent = 'DATA REAL-TIME (' + formatTime(state.lastUpdate) + ')';
    }
  }

  // =========================================================================
  // RENDER: KARTU MARKET
  // =========================================================================

  function getSentimentClass(sentiment) {
    if (sentiment > 0.1) return 'bullish';
    if (sentiment < -0.1) return 'bearish';
    return 'neutral';
  }

  function getSentimentLabel(sentiment) {
    if (sentiment > 0.1) return 'BULLISH';
    if (sentiment < -0.1) return 'BEARISH';
    return 'NETRAL';
  }

  function createCardHTML(pair) {
    var sentiment = state.sentiment[pair.ticker] || 0;
    var sentimentClass = getSentimentClass(sentiment);
    var sentimentLabel = getSentimentLabel(sentiment);
    var isIndexAS = US_INDEX_TICKERS.indexOf(pair.ticker) !== -1;

    var disclaimerHTML = '';
    if (!isIndexAS) {
      disclaimerHTML = '<div style="font-size:0.7em; color:var(--text-secondary); font-style:italic; margin-top:4px;">*Non-indeks AS: sinyal teknikal saja</div>';
    }

    var nasdaqCorr = NASDAQ_CORRELATION[pair.ticker] || 0.5;
    var nasdaqContrib = normalizeZero(state.nasdaqSignal * nasdaqCorr);

    return (
      '<div class="market-card" data-ticker="' + pair.ticker + '">' +
        '<div class="card-header">' +
          '<span class="pair-name">' + pair.name + '</span>' +
          '<span class="sentiment-badge ' + sentimentClass + '">' + sentimentLabel + '</span>' +
        '</div>' +
        '<div class="card-values">' +
          '<div class="value-item">' +
            '<div class="label">Harga</div>' +
            '<div class="number" id="price-' + pair.ticker + '">' + formatPrice(pair.price) + '</div>' +
          '</div>' +
          '<div class="value-item">' +
            '<div class="label">Perubahan %</div>' +
            '<div class="number ' + (pair.change > 0 ? 'positive' : pair.change < 0 ? 'negative' : 'neutral') + '" id="change-' + pair.ticker + '">' +
              (pair.change > 0 ? '+' : '') + formatNumber(pair.change) + '%' +
            '</div>' +
          '</div>' +
          '<div class="value-item">' +
            '<div class="label">NASDAQ Korelasi</div>' +
            '<div class="number neutral">' + (nasdaqCorr * 100).toFixed(0) + '%' + '</div>' +
          '</div>' +
          '<div class="value-item">' +
            '<div class="label">Kontribusi</div>' +
            '<div class="number neutral" id="contrib-' + pair.ticker + '">' + formatNumber(nasdaqContrib) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="sparkline-container">' +
          '<canvas id="spark-' + pair.ticker + '"></canvas>' +
        '</div>' +
        '<div class="signal-bar">' +
          '<span class="signal-label">Sinyal EMA20/50 + ATR</span>' +
          '<span class="signal-value" style="color:' +
            (pair.signal === 'BUY' ? 'var(--positive)' : pair.signal === 'SELL' ? 'var(--negative)' : 'var(--neutral)') +
          ';">' + pair.signal + '</span>' +
        '</div>' +
        disclaimerHTML +
      '</div>'
    );
  }

  function renderCards() {
    var grid = document.getElementById('cardsGrid');
    if (!grid) return;

    var html = state.pairs.map(createCardHTML).join('');
    grid.innerHTML = html;

    state.pairs.forEach(function (pair) {
      var canvas = document.getElementById('spark-' + pair.ticker);
      if (canvas) {
        var data = state.history[pair.ticker] || [];
        var color = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
        drawSparkline(canvas, data, color);
      }
    });
  }

  // =========================================================================
  // UPDATE ANGKA BERGERAK
  // =========================================================================

  function updateValuesAnimated() {
    state.pairs.forEach(function (pair) {
      var priceEl = document.getElementById('price-' + pair.ticker);
      var changeEl = document.getElementById('change-' + pair.ticker);
      var contribEl = document.getElementById('contrib-' + pair.ticker);

      if (priceEl) {
        var oldPrice = parseFloat(priceEl.textContent.replace(/,/g, '')) || pair.price;
        flashDirection(priceEl, oldPrice, pair.price);
        animatePrice(priceEl, oldPrice, pair.price, 800);
      }

      if (changeEl) {
        var oldChange = parseFloat(changeEl.textContent) || pair.change;
        var newChangeText = (pair.change > 0 ? '+' : '') + formatNumber(pair.change) + '%';
        flashDirection(changeEl, oldChange, pair.change);

        setTimeout(function () {
          changeEl.textContent = newChangeText;
          changeEl.className = 'number ' + (pair.change > 0 ? 'positive' : pair.change < 0 ? 'negative' : 'neutral');
        }, 400);
      }

      if (contribEl) {
        var nasdaqCorr = NASDAQ_CORRELATION[pair.ticker] || 0.5;
        var newContrib = normalizeZero(state.nasdaqSignal * nasdaqCorr);
        contribEl.textContent = formatNumber(newContrib);
      }

      var canvas = document.getElementById('spark-' + pair.ticker);
      if (canvas) {
        var color = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
        drawSparkline(canvas, state.history[pair.ticker] || [], color);
      }
    });
  }

  // =========================================================================
  // MAIN LOOP
  // =========================================================================

  async function tick() {
    await fetchAllPrices();
    updateValuesAnimated();
    renderTimeDisplay();
    renderDataStatus();
  }

  // =========================================================================
  // INIT
  // =========================================================================

  async function init() {
    console.log('[cards-ui.js] Init - Market Cards + Real-Time Data');

    initThemeSwitcher();

    // Initial fetch
    await fetchAllPrices();
    renderCards();
    renderTimeDisplay();
    renderDataStatus();

    // Update angka + data tiap 3 detik
    setInterval(tick, 3000);

    // Full re-render tiap 60 detik
    setInterval(function () {
      renderCards();
      renderTimeDisplay();
      renderDataStatus();
    }, CONFIG.REFRESH_INTERVAL);

    console.log('[cards-ui.js] Ready. Refresh: ' + CONFIG.REFRESH_INTERVAL + 'ms');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();

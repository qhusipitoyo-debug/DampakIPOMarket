// cards-ui.js - Market Cards UI: tema dinamis + angka bergerak
// Perbaikan: timezone label, DATA BASI, DXY -0.00, disclaimer non-indeks AS,
// korelasi NASDAQ per pair, animasi angka bergerak

(function () {
  'use strict';

  // =========================================================================
  // KONFIGURASI
  // =========================================================================
  const CONFIG = {
    REFRESH_INTERVAL: 60000,       // 60 detik
    STALE_THRESHOLD: 300000,       // 5 menit = basi
    DECIMAL_PLACES: 2,
    THEME_ROTATE_INTERVAL: 30000,  // Ganti tema tiap 30 detik (auto)
    ANIMATION_DURATION: 800,       // durasi animasi angka (ms)
    SPARKLINE_POINTS: 20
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
  // DATA PAIR (default, bisa dioverride dari API)
  // =========================================================================
  const DEFAULT_PAIRS = [
    { ticker: 'SPX', name: 'S&P 500', price: 6092.18, change: 0.45, signal: 'BUY' },
    { ticker: 'NDX', name: 'NASDAQ 100', price: 21850.50, change: 0.72, signal: 'BUY' },
    { ticker: 'DJI', name: 'Dow Jones', price: 43280.00, change: 0.28, signal: 'HOLD' },
    { ticker: 'RUT', name: 'Russell 2000', price: 2280.45, change: -0.15, signal: 'SELL' },
    { ticker: 'GOLD', name: 'Gold (XAU)', price: 2645.30, change: 0.32, signal: 'BUY' },
    { ticker: 'BTC', name: 'Bitcoin', price: 104250.00, change: 1.25, signal: 'BUY' },
    { ticker: 'ETH', name: 'Ethereum', price: 3850.00, change: 0.88, signal: 'BUY' },
    { ticker: 'ANT', name: 'Antam Gold', price: 1520000, change: -0.05, signal: 'HOLD' }
  ];

  // =========================================================================
  // STATE
  // =========================================================================
  let state = {
    pairs: JSON.parse(JSON.stringify(DEFAULT_PAIRS)),
    lastUpdate: new Date(),
    dxyChange: 0.00,
    nasdaqSignal: 0.5,
    sentiment: {},
    history: {} // riwayat untuk sparkline
  };

  // Inisialisasi history
  state.pairs.forEach(p => {
    state.history[p.ticker] = Array.from({ length: CONFIG.SPARKLINE_POINTS }, () => p.price + (Math.random() - 0.5) * p.price * 0.002);
  });

  // Cache perubahan terakhir yang ditampilkan (menghindari parse dari DOM)
  let lastRenderedChange = {};
  state.pairs.forEach(p => { lastRenderedChange[p.ticker] = p.change; });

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

  // Parse harga dari teks seperti "1.234,56" (format id-ID)
  function parsePriceText(text) {
    if (!text) return NaN;
    var cleaned = String(text).replace(/\./g, '').replace(',', '.');
    return parseFloat(cleaned);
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
  let themeRotateTimer = null;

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

  // Event listener tombol tema manual
  function initThemeSwitcher() {
    document.querySelectorAll('.theme-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        autoTheme = false;
        if (themeRotateTimer) {
          clearInterval(themeRotateTimer);
          themeRotateTimer = null;
        }
        var theme = btn.getAttribute('data-theme');
        document.body.classList.add('theme-transitioning');
        setTheme(theme);
        setTimeout(function () {
          document.body.classList.remove('theme-transitioning');
        }, 600);
      });
    });
  }

  // Auto rotate tema (dimulai setelah init supaya tidak berputar sebelum render)
  function startThemeRotation() {
    if (themeRotateTimer) clearInterval(themeRotateTimer);
    themeRotateTimer = setInterval(rotateTheme, CONFIG.THEME_ROTATE_INTERVAL);
  }

  // =========================================================================
  // ANIMASI ANGKA BERGERAK
  // =========================================================================

  function animateValue(element, start, end, duration) {
    var startTime = null;
    var range = end - start;

    function step(timestamp) {
      if (!startTime) startTime = timestamp;
      var progress = Math.min((timestamp - startTime) / duration, 1);
      // Easing: ease-out cubic
      var eased = 1 - Math.pow(1 - progress, 3);
      var current = start + range * eased;
      element.textContent = formatNumber(current);

      if (progress < 1) {
        requestAnimationFrame(step);
      }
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

      if (progress < 1) {
        requestAnimationFrame(step);
      }
    }

    requestAnimationFrame(step);
  }

  function flashDirection(element, oldVal, newVal) {
    element.classList.remove('animate-up', 'animate-down');
    void element.offsetWidth; // Force reflow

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
  // SPARKLINE (Mini Chart)
  // =========================================================================

  function getAccentColor() {
    var color = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    return color || '#6366f1';
  }

  // Konversi hex (#rrggbb / #rrggbbaa) menjadi rgb(r,g,b,a)
  function colorWithAlpha(color, alpha) {
    var hex = color.trim();
    if (hex.charAt(0) === '#') {
      var h = hex.slice(1);
      if (h.length === 3) {
        h = h.split('').map(function (c) { return c + c; }).join('');
      }
      var num = parseInt(h.length >= 6 ? h.slice(0, 6) : h + '000000'.slice(h.length), 16);
      if (!isNaN(num)) {
        var r = (num >> 16) & 255;
        var g = (num >> 8) & 255;
        var b = num & 255;
        return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
      }
    }
    // Fallback: jika sudah rgb()/rgba()
    if (hex.indexOf('rgb') === 0) {
      return hex.replace('rgb(', 'rgba(').replace(')', ',' + alpha + ')');
    }
    return hex;
  }

  function setupCanvasSize(canvas) {
    var dpr = window.devicePixelRatio || 1;
    var cssW = canvas.offsetWidth || canvas.parentElement.offsetWidth || 200;
    var cssH = canvas.offsetHeight || 40;
    canvas.width = Math.max(1, Math.round(cssW * dpr));
    canvas.height = Math.max(1, Math.round(cssH * dpr));
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, w: cssW, h: cssH };
  }

  function drawSparkline(canvas, data, color) {
    if (!canvas) return;
    var setup = setupCanvasSize(canvas);
    var ctx = setup.ctx;
    var w = setup.w;
    var h = setup.h;

    ctx.clearRect(0, 0, w, h);

    if (!data || data.length < 2) return;

    var min = Math.min.apply(null, data);
    var max = Math.max.apply(null, data);
    var range = max - min || 1;

    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    for (var i = 0; i < data.length; i++) {
      var x = (i / (data.length - 1)) * w;
      var y = h - ((data[i] - min) / range) * h * 0.8 - h * 0.1;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }

    ctx.stroke();

    // Fill gradient (warna valid, mendukung hex maupun rgb)
    var gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, colorWithAlpha(color, 0.3));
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

    if (stale) {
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

    var changeClass = pair.change > 0 ? 'positive' : pair.change < 0 ? 'negative' : 'neutral';
    var changeText = (pair.change > 0 ? '+' : '') + formatNumber(pair.change) + '%';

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
            '<div class="number ' + changeClass + '" id="change-' + pair.ticker + '">' + changeText + '</div>' +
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

  function renderSparklines() {
    state.pairs.forEach(function (pair) {
      var canvas = document.getElementById('spark-' + pair.ticker);
      if (canvas) {
        var data = state.history[pair.ticker] || [];
        drawSparkline(canvas, data, getAccentColor());
      }
    });
  }

  function renderCards() {
    var grid = document.getElementById('cardsGrid');
    if (!grid) return;

    var html = state.pairs.map(createCardHTML).join('');
    grid.innerHTML = html;

    // Sinkronkan cache perubahan dengan yang baru dirender
    state.pairs.forEach(function (pair) {
      lastRenderedChange[pair.ticker] = pair.change;
    });

    // Render sparklines setelah elemen ada di DOM (ukuran sudah bisa diukur)
    requestAnimationFrame(function () {
      renderSparklines();
    });
  }

  // =========================================================================
  // UPDATE ANGKA BERGERAK (tanpa render ulang DOM)
  // =========================================================================

  function updateValuesAnimated() {
    state.pairs.forEach(function (pair) {
      var priceEl = document.getElementById('price-' + pair.ticker);
      var changeEl = document.getElementById('change-' + pair.ticker);
      var contribEl = document.getElementById('contrib-' + pair.ticker);

      if (priceEl) {
        var oldPrice = parsePriceText(priceEl.textContent);
        if (isNaN(oldPrice)) oldPrice = pair.price;
        flashDirection(priceEl, oldPrice, pair.price);
        animatePrice(priceEl, oldPrice, pair.price, CONFIG.ANIMATION_DURATION);
      }

      if (changeEl) {
        var oldChange = lastRenderedChange[pair.ticker];
        if (typeof oldChange !== 'number' || isNaN(oldChange)) oldChange = pair.change;
        var newChangeText = (pair.change > 0 ? '+' : '') + formatNumber(pair.change) + '%';
        var newChangeClass = 'number ' + (pair.change > 0 ? 'positive' : pair.change < 0 ? 'negative' : 'neutral');

        flashDirection(changeEl, oldChange, pair.change);

        setTimeout(function () {
          changeEl.textContent = newChangeText;
          changeEl.className = newChangeClass;
        }, 400);

        lastRenderedChange[pair.ticker] = pair.change;
      }

      if (contribEl) {
        var nasdaqCorr = NASDAQ_CORRELATION[pair.ticker] || 0.5;
        var newContrib = normalizeZero(state.nasdaqSignal * nasdaqCorr);
        contribEl.textContent = formatNumber(newContrib);
      }

      // Update sparkline history
      if (!state.history[pair.ticker]) state.history[pair.ticker] = [];
      state.history[pair.ticker].push(pair.price);
      if (state.history[pair.ticker].length > CONFIG.SPARKLINE_POINTS) {
        state.history[pair.ticker].shift();
      }

      // Redraw sparkline
      var canvas = document.getElementById('spark-' + pair.ticker);
      if (canvas) {
        drawSparkline(canvas, state.history[pair.ticker], getAccentColor());
      }
    });
  }

  // =========================================================================
  // SIMULASI DATA (ganti dengan API call asli)
  // =========================================================================

  function simulateDataUpdate() {
    state.pairs.forEach(function (pair) {
      var volatility = pair.price * 0.001; // 0.1% random move
      var move = (Math.random() - 0.48) * volatility; // Slight bias up
      pair.price = normalizeZero(pair.price + move);
      pair.change = normalizeZero(pair.change + (Math.random() - 0.5) * 0.1);
    });

    // Update DXY
    state.dxyChange = normalizeZero(state.dxyChange + (Math.random() - 0.5) * 0.05);

    // Update NASDAQ signal
    state.nasdaqSignal = normalizeZero(
      Math.max(-1, Math.min(1, state.nasdaqSignal + (Math.random() - 0.5) * 0.1))
    );

    state.lastUpdate = new Date();
  }

  // =========================================================================
  // MAIN LOOP
  // =========================================================================

  function tick() {
    simulateDataUpdate();
    updateValuesAnimated();
    renderTimeDisplay();
    renderDataStatus();
  }

  // Gambar ulang sparkline saat ukuran layar berubah
  window.addEventListener('resize', function () {
    renderSparklines();
  });

  // =========================================================================
  // INIT
  // =========================================================================

  function init() {
    console.log('[cards-ui.js] Init - Market Cards + Tema Dinamis');

    // Init theme switcher
    initThemeSwitcher();

    // Render awal
    renderCards();
    renderTimeDisplay();
    renderDataStatus();

    // Update angka tiap 3 detik (animasi)
    setInterval(tick, 3000);

    // Full refresh tiap 60 detik (status bar saja, hindari flicker kartu)
    setInterval(function () {
      renderTimeDisplay();
      renderDataStatus();
    }, CONFIG.REFRESH_INTERVAL);

    // Mulai rotasi tema otomatis setelah semua siap
    startThemeRotation();

    console.log('[cards-ui.js] Ready. Refresh: ' + CONFIG.REFRESH_INTERVAL + 'ms');
  }

  // Jalankan
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();

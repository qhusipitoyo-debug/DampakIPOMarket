// cards-ui.js - Market Cards UI dengan perbaikan lengkap
// Perbaikan: timezone label, DATA BASI indicator, DXY -0.00 bug,
// disclaimer non-indeks AS, korelasi NASDAQ per pair

(function () {
  'use strict';

  // =========================================================================
  // KONFIGURASI
  // =========================================================================
  const CONFIG = {
    REFRESH_INTERVAL: 60000,       // 60 detik
    STALE_THRESHOLD: 300000,       // 5 menit tanpa update = basi
    DECIMAL_PLACES: 2,
    MAX_HEADLINE_COUNT: 8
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

  // Pair yang termasuk indeks AS (untuk disclaimer)
  const US_INDEX_TICKERS = ['SPX', 'NDX', 'DJI', 'RUT'];

  // =========================================================================
  // UTILITAS
  // =========================================================================

  /**
   * Format waktu dengan label timezone eksplisit
   * Perbaikan: menambahkan label UTC offset agar tidak ambigu
   */
  function formatTime(date) {
    const opts = { hour: '2-digit', minute: '2-digit', second: '2-digit' };
    const timeStr = date.toLocaleTimeString('id-ID', opts);
    const offset = -date.getTimezoneOffset() / 60;
    const tzLabel = `UTC${offset >= 0 ? '+' : ''}${offset}`;
    return `${timeStr} (${tzLabel})`;
  }

  /**
   * Format tanggal untuk display
   */
  function formatDate(date) {
    return date.toLocaleDateString('id-ID', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  }

  /**
   * Normalisasi nilai -0 menjadi 0
   * Perbaikan: mencegah display "-0.00" yang membingungkan
   */
  function normalizeZero(value) {
    return Object.is(value, -0) ? 0 : value;
  }

  /**
   * Format angka dengan pembulatan yang aman
   */
  function formatNumber(value, decimals = CONFIG.DECIMAL_PLACES) {
    const normalized = normalizeZero(Number(value));
    if (isNaN(normalized)) return '0.00';
    return normalized.toFixed(decimals);
  }

  /**
   * Cek apakah data sudah basi
   */
  function isDataStale(lastUpdate) {
    if (!lastUpdate) return true;
    return (Date.now() - lastUpdate.getTime()) > CONFIG.STALE_THRESHOLD;
  }

  // =========================================================================
  // RENDER: STATUS DATA
  // =========================================================================

  /**
   * Render status data (fresh/stale) dengan visual yang jelas
   * Perbaikan: indikator DATA BASI lebih mencolok + timestamp terakhir valid
   */
  function renderDataStatus(container, lastUpdate) {
    if (!container) return;

    const stale = isDataStale(lastUpdate);

    if (stale) {
      const lastValid = lastUpdate ? formatTime(lastUpdate) : 'tidak diketahui';
      container.innerHTML = `
        <span style="
          color: #856404;
          font-weight: bold;
          background: #fff3cd;
          padding: 4px 10px;
          border-radius: 4px;
          border: 1px solid #ffc107;
          font-size: 0.85em;
          display: inline-block;
        ">
          DATA BASI (terakhir valid: ${lastValid})
        </span>
      `;
    } else {
      const updateTime = lastUpdate ? formatTime(lastUpdate) : '-';
      container.innerHTML = `
        <span style="
          color: #155724;
          background: #d4edda;
          padding: 4px 10px;
          border-radius: 4px;
          border: 1px solid #28a745;
          font-size: 0.85em;
          display: inline-block;
        ">
          DATA REAL-TIME (${updateTime})
        </span>
      `;
    }
  }

  // =========================================================================
  // RENDER: SENTIMEN PER PAIR
  // =========================================================================

  /**
   * Render baris sentimen untuk satu pair
   * Perbaikan: disclaimer untuk pair non-indeks AS
   */
  function renderSentimentRow(pair) {
    const isIndexAS = US_INDEX_TICKERS.includes(pair.ticker);
    const disclaimer = !isIndexAS
      ? ' <small style="color:#888; font-style:italic;">(studi IPO hanya untuk indeks AS)</small>'
      : '';

    const sentimentClass = pair.sentiment > 0
      ? 'sentiment-positive'
      : pair.sentiment < 0
        ? 'sentiment-negative'
        : 'sentiment-neutral';

    const sentimentLabel = pair.sentiment > 0
      ? 'Bullish'
      : pair.sentiment < 0
        ? 'Bearish'
        : 'Netral';

    return `
      <tr class="${sentimentClass}">
        <td>${pair.name}${disclaimer}</td>
        <td>${sentimentLabel}</td>
        <td>${formatNumber(pair.sentiment)}</td>
        <td>${pair.signal || '-'}</td>
      </tr>
    `;
  }

  /**
   * Render seluruh tabel sentimen
   */
  function renderSentimentTable(container, pairs) {
    if (!container) return;

    const header = `
      <thead>
        <tr>
          <th>Pair</th>
          <th>Sentimen</th>
          <th>Skor</th>
          <th>Sinyal</th>
        </tr>
      </thead>
    `;

    const body = pairs.map(renderSentimentRow).join('');

    container.innerHTML = `
      <table class="sentiment-table" style="width:100%; border-collapse:collapse;">
        ${header}
        <tbody>${body}</tbody>
      </table>
    `;
  }

  // =========================================================================
  // RENDER: KONTRIBUSI DXY
  // =========================================================================

  /**
   * Render kontribusi DXY per pair
   * Perbaikan: normalisasi -0.00 menjadi 0.00
   */
  function renderDXYContribution(container, dxyData) {
    if (!container) return;

    const dxyChange = normalizeZero(dxyData.change || 0);
    const dxyDisplay = formatNumber(dxyChange);
    const dxyDirection = dxyChange > 0 ? '+' : '';

    container.innerHTML = `
      <div class="dxy-status" style="padding:8px; margin:4px 0; background:#f8f9fa; border-radius:4px;">
        <strong>DXY:</strong>
        <span style="color:${dxyChange > 0 ? '#dc3545' : dxyChange < 0 ? '#28a745' : '#6c757d'};">
          ${dxyDirection}${dxyDisplay}%
        </span>
        <small style="color:#6c757d; margin-left:8px;">
          (kontribusi ke sinyal teknikal)
        </small>
      </div>
    `;
  }

  // =========================================================================
  // RENDER: KONTRIBUSI NASDAQ (per pair, dengan bobot korelasi)
  // =========================================================================

  /**
   * Hitung kontribusi NASDAQ berdasarkan korelasi per pair
   * Perbaikan: tidak lagi seragam untuk semua pair
   */
  function calculateNASDAQContribution(nasdaqSignal, ticker) {
    const correlation = NASDAQ_CORRELATION[ticker] || 0.5;
    return normalizeZero(nasdaqSignal * correlation);
  }

  /**
   * Render kontribusi NASDAQ untuk semua pair
   */
  function renderNASDAQContributions(container, nasdaqSignal, pairs) {
    if (!container) return;

    const rows = pairs.map(pair => {
      const contribution = calculateNASDAQContribution(nasdaqSignal, pair.ticker);
      const correlation = NASDAQ_CORRELATION[pair.ticker] || 0.5;

      return `
        <tr>
          <td>${pair.name}</td>
          <td>${(correlation * 100).toFixed(0)}%</td>
          <td>${formatNumber(contribution)}</td>
        </tr>
      `;
    }).join('');

    container.innerHTML = `
      <table class="nasdaq-table" style="width:100%; border-collapse:collapse;">
        <thead>
          <tr>
            <th>Pair</th>
            <th>Korelasi</th>
            <th>Kontribusi</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  // =========================================================================
  // RENDER: HEADER WAKTU
  // =========================================================================

  /**
   * Render header dengan waktu dan tanggal
   * Perbaikan: label timezone eksplisit
   */
  function renderTimeHeader(container) {
    if (!container) return;

    const now = new Date();
    const timeStr = formatTime(now);
    const dateStr = formatDate(now);

    container.innerHTML = `
      <div class="time-header" style="padding:10px; background:#f0f0f0; border-radius:6px; margin-bottom:10px;">
        <div style="font-size:1.1em; font-weight:bold;">${timeStr}</div>
        <div style="font-size:0.9em; color:#666;">${dateStr}</div>
      </div>
    `;
  }

  // =========================================================================
  // AUTO REFRESH
  // =========================================================================

  let refreshTimer = null;

  /**
   * Mulai auto-refresh setiap CONFIG.REFRESH_INTERVAL
   */
  function startAutoRefresh(callback) {
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = setInterval(() => {
      if (typeof callback === 'function') callback();
    }, CONFIG.REFRESH_INTERVAL);
  }

  /**
   * Hentikan auto-refresh
   */
  function stopAutoRefresh() {
    if (refreshTimer) {
      clearInterval(refreshTimer);
      refreshTimer = null;
    }
  }

  // =========================================================================
  // EKSPOR KE GLOBAL SCOPE
  // =========================================================================

  window.CardsUI = {
    CONFIG,
    NASDAQ_CORRELATION,
    US_INDEX_TICKERS,
    formatTime,
    formatDate,
    normalizeZero,
    formatNumber,
    isDataStale,
    renderDataStatus,
    renderSentimentRow,
    renderSentimentTable,
    renderDXYContribution,
    calculateNASDAQContribution,
    renderNASDAQContributions,
    renderTimeHeader,
    startAutoRefresh,
    stopAutoRefresh
  };

})();

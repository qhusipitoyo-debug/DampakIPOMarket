// ipo-impact.js - Dampak IPO terhadap Market dengan perbaikan lengkap
// Perbaikan: korelasi NASDAQ per pair, normalisasi -0.00, validasi cakupan berita

(function () {
  'use strict';

  // =========================================================================
  // KONFIGURASI
  // =========================================================================
  const CONFIG = {
    DECIMAL_PLACES: 2,
    EMA_PERIOD: 20,
    ATR_PERIOD: 14,
    MAX_NEWS_COUNT: 8
  };

  // =========================================================================
  // KORELASI NASDAQ PER PAIR (sama dengan cards-ui.js)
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

  // =========================================================================
  // UTILITAS
  // =========================================================================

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
   * Clamp nilai antara min dan max
   */
  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  // =========================================================================
  // PERHITUNGAN TEKNIKAL
  // =========================================================================

  /**
   * Hitung EMA (Exponential Moving Average)
   */
  function calculateEMA(prices, period) {
    if (!prices || prices.length < period) return null;

    const multiplier = 2 / (period + 1);
    let ema = prices.slice(0, period).reduce((sum, p) => sum + p, 0) / period;

    for (let i = period; i < prices.length; i++) {
      ema = (prices[i] - ema) * multiplier + ema;
    }

    return ema;
  }

  /**
   * Hitung ATR (Average True Range)
   */
  function calculateATR(highs, lows, closes, period) {
    if (!highs || !lows || !closes || highs.length < period + 1) return null;

    const trueRanges = [];

    for (let i = 1; i < highs.length; i++) {
      const tr = Math.max(
        highs[i] - lows[i],
        Math.abs(highs[i] - closes[i - 1]),
        Math.abs(lows[i] - closes[i - 1])
      );
      trueRanges.push(tr);
    }

    if (trueRanges.length < period) return null;

    return trueRanges.slice(-period).reduce((sum, tr) => sum + tr, 0) / period;
  }

  /**
   * Generate sinyal teknikal berdasarkan EMA20/50 dan ATR
   * Perbaikan: normalisasi output
   */
  function generateTechnicalSignal(prices, highs, lows, closes) {
    const ema20 = calculateEMA(closes, CONFIG.EMA_PERIOD);
    const ema50 = calculateEMA(closes, 50);
    const atr = calculateATR(highs, lows, closes, CONFIG.ATR_PERIOD);

    if (!ema20 || !ema50 || !atr) {
      return { signal: 'NETRAL', confidence: 0, ema20: null, ema50: null, atr: null };
    }

    let signal = 'NETRAL';
    let confidence = 0;

    if (ema20 > ema50) {
      signal = 'BUY';
      confidence = clamp(((ema20 - ema50) / ema50) * 100, 0, 100);
    } else if (ema20 < ema50) {
      signal = 'SELL';
      confidence = clamp(((ema50 - ema20) / ema50) * 100, 0, 100);
    }

    return {
      signal,
      confidence: normalizeZero(confidence),
      ema20: normalizeZero(ema20),
      ema50: normalizeZero(ema50),
      atr: normalizeZero(atr)
    };
  }

  // =========================================================================
  // KONTRIBUSI DXY (perbaikan -0.00)
  // =========================================================================

  /**
   * Hitung kontribusi DXY terhadap pair
   * Perbaikan: normalisasi -0.00 menjadi 0.00
   */
  function calculateDXYContribution(dxyChange, pairType) {
    const normalized = normalizeZero(dxyChange);

    // DXY negatively correlated dengan GOLD dan pair yang berbasis USD
    if (pairType === 'GOLD') {
      return normalizeZero(-normalized * 0.8);
    } else if (pairType === 'INDEX_AS') {
      return normalizeZero(-normalized * 0.3);
    } else if (pairType === 'CRYPTO') {
      return normalizeZero(-normalized * 0.5);
    }

    return normalizeZero(-normalized * 0.2);
  }

  // =========================================================================
  // KONTRIBUSI NASDAQ (perbaikan korelasi per pair)
  // =========================================================================

  /**
   * Hitung kontribusi NASDAQ berdasarkan korelasi spesifik pair
   * Perbaikan: tidak lagi seragam untuk semua pair
   */
  function calculateNASDAQContribution(nasdaqChange, ticker) {
    const correlation = NASDAQ_CORRELATION[ticker] || 0.5;
    return normalizeZero(nasdaqChange * correlation);
  }

  // =========================================================================
  // VALIDASI CAKUPAN BERITA
  // =========================================================================

  /**
   * Validasi bahwa semua berita sudah terkategori
   * Perbaikan: pastikan tidak ada berita yang terlewat
   */
  function validateNewsCoverage(newsItems) {
    if (!newsItems || newsItems.length === 0) {
      return {
        valid: false,
        total: 0,
        categorized: 0,
        uncategorized: 0,
        message: 'Tidak ada berita untuk divalidasi'
      };
    }

    const validCategories = ['IPO', 'MAKRO', 'NETRAL'];
    const categorized = newsItems.filter(n =>
      n.category && validCategories.includes(n.category.toUpperCase())
    );

    const uncategorized = newsItems.length - categorized.length;

    const result = {
      valid: uncategorized === 0,
      total: newsItems.length,
      categorized: categorized.length,
      uncategorized: uncategorized,
      message: uncategorized === 0
        ? `Semua ${newsItems.length} berita terkategori`
        : `${uncategorized} dari ${newsItems.length} berita tidak terkategori`
    };

    if (!result.valid) {
      console.warn(`Peringatan: ${result.message}`);
    }

    return result;
  }

  /**
   * Hitung ringkasan sentimen dari berita yang sudah tervalidasi
   */
  function calculateNewsSentiment(newsItems) {
    const validation = validateNewsCoverage(newsItems);

    if (!validation.valid) {
      console.warn(`Sentimen dihitung dengan peringatan: ${validation.message}`);
    }

    const ipoNews = newsItems.filter(n => n.category === 'IPO');
    const makroNews = newsItems.filter(n => n.category === 'MAKRO');
    const neutralNews = newsItems.filter(n => n.category === 'NETRAL');

    const ipoPositive = ipoNews.filter(n => n.sentiment > 0).length;
    const makroPositive = makroNews.filter(n => n.sentiment > 0).length;

    return {
      ipoCount: ipoNews.length,
      ipoPositive: ipoPositive,
      ipoLabel: `IPO: nada judul +${ipoPositive} dari ${ipoNews.length} berita`,
      makroCount: makroNews.length,
      makroPositive: makroPositive,
      makroLabel: `Makro: nada judul +${makroPositive} dari ${makroNews.length} berita`,
      neutralCount: neutralNews.length,
      validation: validation
    };
  }

  // =========================================================================
  // HITUNGAN DAMPAK KESELURUHAN
  // =========================================================================

  /**
   * Hitung dampak keseluruhan untuk satu pair
   */
  function calculateOverallImpact(pairData) {
    const {
      dxyChange,
      nasdaqChange,
      ticker,
      pairType,
      technicalSignal
    } = pairData;

    const dxyContribution = calculateDXYContribution(dxyChange, pairType);
    const nasdaqContribution = calculateNASDAQContribution(nasdaqChange, ticker);
    const technicalScore = technicalSignal.signal === 'BUY'
      ? technicalSignal.confidence
      : technicalSignal.signal === 'SELL'
        ? -technicalSignal.confidence
        : 0;

    const overallScore = normalizeZero(
      dxyContribution + nasdaqContribution + (technicalScore * 0.5)
    );

    return {
      ticker,
      dxyContribution,
      nasdaqContribution,
      technicalScore: normalizeZero(technicalScore),
      overallScore,
      signal: overallScore > 10 ? 'BUY' : overallScore < -10 ? 'SELL' : 'NETRAL',
      confidence: normalizeZero(Math.abs(overallScore))
    };
  }

  // =========================================================================
  // EKSPOR KE GLOBAL SCOPE
  // =========================================================================

  window.IPOImpact = {
    CONFIG,
    NASDAQ_CORRELATION,
    normalizeZero,
    formatNumber,
    calculateEMA,
    calculateATR,
    generateTechnicalSignal,
    calculateDXYContribution,
    calculateNASDAQContribution,
    validateNewsCoverage,
    calculateNewsSentiment,
    calculateOverallImpact
  };

})();

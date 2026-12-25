// sentiment.js - Analisis Sentimen Berita dengan perbaikan lengkap
// Perbaikan: validateNewsCoverage(), kategorisasi berita, skor sentimen

(function () {
  'use strict';

  // =========================================================================
  // KONFIGURASI
  // =========================================================================
  const CONFIG = {
    DECIMAL_PLACES: 2,
    MAX_HEADLINE_COUNT: 8,
    SENTIMENT_SCALE: {
      BULLISH: 1,
      BEARISH: -1,
      NEUTRAL: 0
    }
  };

  // =========================================================================
  // KATA KUNCI UNTUK KATEGORISASI
  // =========================================================================
  const KEYWORDS = {
    IPO: [
      'ipo', 'listing', 'public offering', 'initial public',
      'anthropic', 'spacex', 'pre-ipo', 'prospektus'
    ],
    MAKRO: [
      'fed', 'the fed', 'interest rate', 'suku bunga', 'inflasi',
      'gdp', 'pengangguran', 'unemployment', 'cpi', 'ppi',
      'quantitative easing', 'tapering', 'bank sentral'
    ]
  };

  // =========================================================================
  // KATA KUNCI UNTUK SKOR SENTIMEN
  // =========================================================================
  const SENTIMENT_KEYWORDS = {
    positive: [
      'bullish', 'naik', 'rise', 'gain', 'profit', 'positif',
      'optimis', 'recovery', 'pemulihan', 'pertumbuhan', 'growth',
      'breakout', ' rally', 'melonjak', 'meningkat', 'kuat', 'strong'
    ],
    negative: [
      'bearish', 'turun', 'fall', 'drop', 'loss', 'negatif',
      'pesimis', 'resesi', 'recession', 'koreksi', 'correction',
      ' crash', 'jatuh', 'melemah', 'lemah', 'weak', 'penurunan'
    ]
  };

  // =========================================================================
  // UTILITAS
  // =========================================================================

  function normalizeZero(value) {
    return Object.is(value, -0) ? 0 : value;
  }

  function formatNumber(value, decimals = CONFIG.DECIMAL_PLACES) {
    const normalized = normalizeZero(Number(value));
    if (isNaN(normalized)) return '0.00';
    return normalized.toFixed(decimals);
  }

  // =========================================================================
  // KATEGORISASI BERITA
  // =========================================================================

  /**
   * Kategorikan berita berdasarkan keyword
   */
  function categorizeNews(headline) {
    if (!headline || typeof headline !== 'string') return 'NETRAL';

    const lowerHeadline = headline.toLowerCase();

    for (const keyword of KEYWORDS.IPO) {
      if (lowerHeadline.includes(keyword)) return 'IPO';
    }

    for (const keyword of KEYWORDS.MAKRO) {
      if (lowerHeadline.includes(keyword)) return 'MAKRO';
    }

    return 'NETRAL';
  }

  /**
   * Hitung skor sentimen berdasarkan keyword
   * Range: -1 (bearish) sampai +1 (bullish)
   */
  function calculateSentimentScore(headline) {
    if (!headline || typeof headline !== 'string') return 0;

    const lowerHeadline = headline.toLowerCase();
    let score = 0;
    let matches = 0;

    for (const keyword of SENTIMENT_KEYWORDS.positive) {
      if (lowerHeadline.includes(keyword.trim())) {
        score += 1;
        matches++;
      }
    }

    for (const keyword of SENTIMENT_KEYWORDS.negative) {
      if (lowerHeadline.includes(keyword.trim())) {
        score -= 1;
        matches++;
      }
    }

    if (matches === 0) return 0;

    // Normalisasi ke range -1 sampai +1
    return normalizeZero(score / matches);
  }

  /**
   * Proses satu item berita
   */
  function processNewsItem(newsItem) {
    const headline = newsItem.headline || newsItem.title || '';
    
    return {
      ...newsItem,
      headline,
      category: categorizeNews(headline),
      sentiment: calculateSentimentScore(headline),
      processed: true
    };
  }

  /**
   * Proses array berita
   */
  function processNewsArray(newsItems) {
    if (!Array.isArray(newsItems)) return [];

    return newsItems
      .map(processNewsItem)
      .slice(0, CONFIG.MAX_HEADLINE_COUNT);
  }

  // =========================================================================
  // VALIDASI CAKUPAN BERITA
  // =========================================================================

  /**
   * Validasi bahwa semua berita sudah terkategori
   * Fungsi ini sama dengan di ipo-impact.js tapi bisa dipanggil terpisah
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

    return {
      valid: uncategorized === 0,
      total: newsItems.length,
      categorized: categorized.length,
      uncategorized,
      message: uncategorized === 0
        ? `Semua ${newsItems.length} berita sudah terkategori`
        : `${uncategorized} dari ${newsItems.length} berita belum terkategori`
    };
  }

  // =========================================================================
  // AGREGASI SENTIMEN
  // =========================================================================

  /**
   * Hitung sentimen agregat untuk satu pair
   */
  function calculateAggregateSentiment(newsItems) {
    if (!newsItems || newsItems.length === 0) return 0;

    const scores = newsItems.map(item => item.sentiment || 0);
    const avgScore = scores.reduce((sum, s) => sum + s, 0) / scores.length;

    return normalizeZero(avgScore);
  }

  /**
   * Tentukan label sentimen dari skor
   */
  function getSentimentLabel(score) {
    if (score > 0.1) return 'Bullish';
    if (score < -0.1) return 'Bearish';
    return 'Netral';
  }

  /**
   * Generate ringkasan sentimen untuk dashboard
   */
  function generateSentimentSummary(newsItems) {
    const processed = processNewsArray(newsItems);
    const validation = validateNewsCoverage(processed);
    const aggregateScore = calculateAggregateSentiment(processed);

    return {
      score: aggregateScore,
      label: getSentimentLabel(aggregateScore),
      validation,
      items: processed,
      bullishCount: processed.filter(n => n.sentiment > 0).length,
      bearishCount: processed.filter(n => n.sentiment < 0).length,
      neutralCount: processed.filter(n => n.sentiment === 0).length
    };
  }

  // =========================================================================
  // EKSPOR KE GLOBAL SCOPE
  // =========================================================================

  window.Sentiment = {
    CONFIG,
    KEYWORDS,
    SENTIMENT_KEYWORDS,
    normalizeZero,
    formatNumber,
    categorizeNews,
    calculateSentimentScore,
    processNewsItem,
    processNewsArray,
    validateNewsCoverage,
    calculateAggregateSentiment,
    getSentimentLabel,
    generateSentimentSummary
  };

})();

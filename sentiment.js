// sentiment.js - Analisis Sentimen Berita dengan perbaikan lengkap
// Perbaikan: validasi cakupan berita, kategorisasi konsisten, normalisasi skor

(function () {
  'use strict';

  // =========================================================================
  // KONFIGURASI
  // =========================================================================
  const CONFIG = {
    MAX_NEWS_COUNT: 8,
    DECIMAL_PLACES: 2,
    KEYWORDS: {
      IPO: ['IPO', 'initial public offering', 'listing', 'go public', 'underwriting'],
      MAKRO: ['DXY', 'NASDAQ', 'S&P', 'Fed', 'suku bunga', 'inflasi', 'GDP', 'The Fed'],
      BULLISH: ['naik', 'bullish', 'positif', 'rally', 'melonjak', 'kuat', 'optimis'],
      BEARISH: ['turun', 'bearish', 'negatif', 'jatuh', 'melemah', 'pesimis', 'resesi']
    }
  };

  // =========================================================================
  // UTILITAS
  // =========================================================================

  /**
   * Normalisasi nilai -0 menjadi 0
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

  // =========================================================================
  // KATEGORISASI BERITA
  // =========================================================================

  /**
   * Kategorikan satu berita berdasarkan keywords
   * Perbaikan: setiap berita pasti mendapat kategori (IPO, MAKRO, atau NETRAL)
   */
  function categorizeNews(newsItem) {
    if (!newsItem || !newsItem.title) {
      return { ...newsItem, category: 'NETRAL', sentiment: 0 };
    }

    const titleLower = newsItem.title.toLowerCase();

    // Cek kategori IPO
    const isIPO = CONFIG.KEYWORDS.IPO.some(keyword =>
      titleLower.includes(keyword.toLowerCase())
    );

    // Cek kategori Makro
    const isMakro = CONFIG.KEYWORDS.MAKRO.some(keyword =>
      titleLower.includes(keyword.toLowerCase())
    );

    let category = 'NETRAL';
    if (isIPO) category = 'IPO';
    else if (isMakro) category = 'MAKRO';

    // Hitung sentimen
    let sentiment = 0;

    const isBullish = CONFIG.KEYWORDS.BULLISH.some(keyword =>
      titleLower.includes(keyword.toLowerCase())
    );
    const isBearish = CONFIG.KEYWORDS.BEARISH.some(keyword =>
      titleLower.includes(keyword.toLowerCase())
    );

    if (isBullish && !isBearish) sentiment = 1;
    else if (isBearish && !isBullish) sentiment = -1;

    return {
      ...newsItem,
      category,
      sentiment: normalizeZero(sentiment)
    };
  }

  /**
   * Kategorikan seluruh daftar berita
   * Perbaikan: pastikan semua berita terkategori
   */
  function categorizeAllNews(newsItems) {
    if (!newsItems || !Array.isArray(newsItems)) return [];

    return newsItems.map(item => categorizeNews(item));
  }

  // =========================================================================
  // VALIDASI CAKUPAN BERITA
  // =========================================================================

  /**
   * Validasi bahwa semua berita sudah terkategori dengan benar
   * Perbaikan: deteksi berita yang belum terkategori
   */
  function validateNewsCoverage(newsItems) {
    if (!newsItems || newsItems.length === 0) {
      return {
        valid: false,
        total: 0,
        categorized: 0,
        uncategorized: 0,
        ipoCount: 0,
        makroCount: 0,
        neutralCount: 0,
        message: 'Tidak ada berita untuk divalidasi'
      };
    }

    const validCategories = ['IPO', 'MAKRO', 'NETRAL'];
    const categorized = newsItems.filter(n =>
      n.category && validCategories.includes(n.category.toUpperCase())
    );

    const uncategorized = newsItems.length - categorized.length;

    const ipoCount = newsItems.filter(n => n.category === 'IPO').length;
    const makroCount = newsItems.filter(n => n.category === 'MAKRO').length;
    const neutralCount = newsItems.filter(n => n.category === 'NETRAL').length;

    const result = {
      valid: uncategorized === 0,
      total: newsItems.length,
      categorized: categorized.length,
      uncategorized: uncategorized,
      ipoCount,
      makroCount,
      neutralCount,
      message: uncategorized === 0
        ? `Semua ${newsItems.length} berita terkategori (IPO: ${ipoCount}, Makro: ${makroCount}, Netral: ${neutralCount})`
        : `${uncategorized} dari ${newsItems.length} berita tidak terkategori`
    };

    if (!result.valid) {
      console.warn(`Peringatan validasi: ${result.message}`);
    }

    return result;
  }

  // =========================================================================
  // PERHITUNGAN SENTIMEN
  // =========================================================================

  /**
   * Hitung sentimen agregat dari berita yang sudah terkategori
   */
  function calculateAggregateSentiment(newsItems) {
    const validation = validateNewsCoverage(newsItems);
    const categorized = categorizeAllNews(newsItems);

    const ipoNews = categorized.filter(n => n.category === 'IPO');
    const makroNews = categorized.filter(n => n.category === 'MAKRO');
    const neutralNews = categorized.filter(n => n.category === 'NETRAL');

    // Hitung sentimen per kategori
    const ipoPositive = ipoNews.filter(n => n.sentiment > 0).length;
    const ipoNegative = ipoNews.filter(n => n.sentiment < 0).length;
    const makroPositive = makroNews.filter(n => n.sentiment > 0).length;
    const makroNegative = makroNews.filter(n => n.sentiment < 0).length;

    // Skor agregat (normalized -1 sampai 1)
    const totalScored = ipoPositive + ipoNegative + makroPositive + makroNegative;
    const netPositive = (ipoPositive + makroPositive) - (ipoNegative + makroNegative);
    const aggregateScore = totalScored > 0
      ? normalizeZero(netPositive / totalScored)
      : 0;

    return {
      validation,
      ipo: {
        count: ipoNews.length,
        positive: ipoPositive,
        negative: ipoNegative,
        label: `IPO: nada judul +${ipoPositive} dari ${ipoNews.length} berita`
      },
      makro: {
        count: makroNews.length,
        positive: makroPositive,
        negative: makroNegative,
        label: `Makro: nada judul +${makroPositive} dari ${makroNews.length} berita`
      },
      neutral: {
        count: neutralNews.length
      },
      aggregateScore,
      aggregateLabel: aggregateScore > 0.2 ? 'Bullish' : aggregateScore < -0.2 ? 'Bearish' : 'Netral'
    };
  }

  /**
   * Hitung sentimen untuk satu kategori spesifik
   */
  function calculateCategorySentiment(newsItems, category) {
    const filtered = newsItems.filter(n => n.category === category);

    const positive = filtered.filter(n => n.sentiment > 0).length;
    const negative = filtered.filter(n => n.sentiment < 0).length;
    const neutral = filtered.length - positive - negative;

    return {
      category,
      total: filtered.length,
      positive,
      negative,
      neutral,
      score: filtered.length > 0
        ? normalizeZero((positive - negative) / filtered.length)
        : 0
    };
  }

  // =========================================================================
  // GENERATING REPORT
  // =========================================================================

  /**
   * Buat laporan sentimen lengkap dalam format teks
   */
  function generateSentimentReport(newsItems) {
    const categorized = categorizeAllNews(newsItems);
    const sentiment = calculateAggregateSentiment(categorized);

    const lines = [
      '=== LAPORAN SENTIMEN BERITA ===',
      '',
      `Total berita: ${sentiment.validation.total}`,
      `Status validasi: ${sentiment.validation.valid ? 'LULUS' : 'GAGAL'}`,
      `Detail: ${sentiment.validation.message}`,
      '',
      `--- IPO (${sentiment.ipo.count} berita) ---`,
      `  ${sentiment.ipo.label}`,
      `  Bullish: ${sentiment.ipo.positive}, Bearish: ${sentiment.ipo.negative}`,
      '',
      `--- MAKRO (${sentiment.makro.count} berita) ---`,
      `  ${sentiment.makro.label}`,
      `  Bullish: ${sentiment.makro.positive}, Bearish: ${sentiment.makro.negative}`,
      '',
      `--- NETRAL (${sentiment.neutral.count} berita) ---`,
      '',
      `Skor agregat: ${formatNumber(sentiment.aggregateScore)}`,
      `Label: ${sentiment.aggregateLabel}`,
      '',
      '=== AKHIR LAPORAN ==='
    ];

    return lines.join('\n');
  }

  // =========================================================================
  // EKSPOR KE GLOBAL SCOPE
  // =========================================================================

  window.Sentiment = {
    CONFIG,
    normalizeZero,
    formatNumber,
    categorizeNews,
    categorizeAllNews,
    validateNewsCoverage,
    calculateAggregateSentiment,
    calculateCategorySentiment,
    generateSentimentReport
  };

})();

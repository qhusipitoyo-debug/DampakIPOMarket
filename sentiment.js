// sentiment.js - Modul Sentiment Analysis untuk Market Cards

(function () {
  'use strict';

  const SentimentAnalyzer = {
    // Korelasi NASDAQ per pair
    correlations: {
      'GOLD': 0.15, 'BTC': 0.35, 'ETH': 0.30, 'ANT': 0.60,
      'SPX': 0.90, 'NDX': 0.95, 'DJI': 0.85, 'RUT': 0.70
    },

    // Hitung sentiment score berdasarkan perubahan harga
    calculateScore(change, ticker) {
      let score = 0;
      if (change > 2) score = 1.0;
      else if (change > 1) score = 0.7;
      else if (change > 0.3) score = 0.5;
      else if (change > -0.3) score = 0;
      else if (change > -1) score = -0.5;
      else if (change > -2) score = -0.7;
      else score = -1.0;

      // Sesuaikan dengan korelasi NASDAQ
      const corr = this.correlations[ticker] || 0.5;
      return score * corr;
    },

    // Klasifikasi sentiment
    classify(score) {
      if (score > 0.3) return 'bullish';
      if (score < -0.3) return 'bearish';
      return 'neutral';
    },

    // Dapatkan label Indonesia
    getLabel(classification) {
      const labels = { bullish: 'BULLISH', bearish: 'BEARISH', neutral: 'NETRAL' };
      return labels[classification] || 'NETRAL';
    },

    // Analisis pair berdasarkan data
    analyze(pair) {
      const score = this.calculateScore(pair.change, pair.ticker);
      const classification = this.classify(score);
      const label = this.getLabel(classification);
      return { score, classification, label };
    },

    // Analisis semua pairs
    analyzeAll(pairs) {
      return pairs.map(pair => ({
        ticker: pair.ticker,
        ...this.analyze(pair)
      }));
    }
  };

  // Export ke global
  window.SentimentAnalyzer = SentimentAnalyzer;
})();

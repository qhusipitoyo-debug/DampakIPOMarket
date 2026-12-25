// sentiment.js - Modul Sentiment Analysis
(function() {
  'use strict';

  const SentimentAnalyzer = {
    // Analisis sentiment berdasarkan perubahan harga
    analyzePriceChange: function(change) {
      if (change > 2) return { label: 'bullish', score: 0.8 };
      if (change > 0.5) return { label: 'bullish', score: 0.6 };
      if (change > -0.5) return { label: 'neutral', score: 0.5 };
      if (change > -2) return { label: 'bearish', score: 0.4 };
      return { label: 'bearish', score: 0.2 };
    },

    // Analisis sentimen berdasarkan EMA crossover
    analyzeEMA: function(ema20, ema50, currentPrice) {
      if (ema20 > ema50 && currentPrice > ema20) {
        return { label: 'bullish', score: 0.9 };
      }
      if (ema20 > ema50 && currentPrice <= ema20) {
        return { label: 'bullish', score: 0.6 };
      }
      if (ema20 < ema50 && currentPrice < ema20) {
        return { label: 'bearish', score: 0.9 };
      }
      if (ema20 < ema50 && currentPrice >= ema20) {
        return { label: 'bearish', score: 0.6 };
      }
      return { label: 'neutral', score: 0.5 };
    },

    // Combine sentimen
    combine: function(priceChange, ema20, ema50, currentPrice) {
      const changeAnalysis = this.analyzePriceChange(priceChange);
      const emaAnalysis = this.analyzeEMA(ema20, ema50, currentPrice);

      const combinedScore = (changeAnalysis.score * 0.4) + (emaAnalysis.score * 0.6);

      let label;
      if (combinedScore > 0.6) label = 'bullish';
      else if (combinedScore < 0.4) label = 'bearish';
      else label = 'neutral';

      return {
        label: label,
        score: combinedScore,
        details: {
          priceChange: changeAnalysis,
          emaCrossover: emaAnalysis
        }
      };
    }
  };

  // Export ke global scope
  window.SentimentAnalyzer = SentimentAnalyzer;

})();

// ipo-impact.js - Modul Dampak IPO
(function() {
  'use strict';

  const IPOImpact = {
    // Konfigurasi event-study IPO
    EVENT_STUDY: {
      preEventDays: 5,
      postEventDays: 20,
      significanceLevel: 0.05
    },

    // Hitung dampak IPO terhadap pair
    calculateImpact: function(pairData, ipoEvent) {
      if (!ipoEvent || !ipoEvent.date) {
        return { impact: 0, confidence: 0, direction: 'none' };
      }

      // Simulasi dampak berdasarkan tipe IPO
      const impactFactors = {
        'tech': { baseImpact: 2.5, decay: 0.95, duration: 20 },
        'finance': { baseImpact: 1.8, decay: 0.92, duration: 15 },
        'mining': { baseImpact: 3.0, decay: 0.90, duration: 25 },
        'retail': { baseImpact: 1.5, decay: 0.93, duration: 10 }
      };

      const factor = impactFactors[ipoEvent.sector] || impactFactors['tech'];

      // Hitung hari sejak IPO
      const eventDate = new Date(ipoEvent.date);
      const now = new Date();
      const daysSinceEvent = Math.floor((now - eventDate) / (1000 * 60 * 60 * 24));

      // Hitung dampak yang sudah ter-decay
      let impact = 0;
      if (daysSinceEvent >= 0 && daysSinceEvent <= factor.duration) {
        impact = factor.baseImpact * Math.pow(factor.decay, daysSinceEvent);
      }

      // Confidence berdasarkan proximity ke event
      let confidence = 0;
      if (daysSinceEvent >= 0 && daysSinceEvent <= factor.duration) {
        confidence = Math.max(0, 1 - (daysSinceEvent / factor.duration));
      }

      // Direction
      let direction = 'none';
      if (impact > 1) direction = 'positive';
      else if (impact < -1) direction = 'negative';
      else if (impact > 0) direction = 'slightly_positive';
      else if (impact < 0) direction = 'slightly_negative';

      return {
        impact: Math.round(impact * 100) / 100,
        confidence: Math.round(confidence * 100) / 100,
        direction: direction,
        daysSinceEvent: daysSinceEvent,
        remainingDays: Math.max(0, factor.duration - daysSinceEvent)
      };
    },

    // Korelasi NASDAQ per pair
    getNasdaqCorrelation: function(ticker) {
      const correlations = {
        'SPX': 0.90, 'NDX': 0.95, 'DJI': 0.85, 'RUT': 0.70,
        'GOLD': 0.15, 'BTC': 0.35, 'ETH': 0.30, 'ANT': 0.60
      };
      return correlations[ticker] || 0;
    },

    // Adjust signal berdasarkan korelasi NASDAQ
    adjustSignal: function(originalSignal, ticker, nasdaqChange) {
      const correlation = this.getNasdaqCorrelation(ticker);

      // Jika NASDAQ sangat bearish dan korelasi tinggi, turunkan confidence
      let adjustedSignal = originalSignal;
      let adjustment = 0;

      if (nasdaqChange < -1 && correlation > 0.7) {
        adjustment = -0.3;
        if (originalSignal === 'BUY') adjustedSignal = 'HOLD';
      } else if (nasdaqChange > 1 && correlation > 0.7) {
        adjustment = 0.3;
        if (originalSignal === 'SELL') adjustedSignal = 'HOLD';
      }

      return {
        signal: adjustedSignal,
        adjustment: adjustment,
        correlation: correlation
      };
    }
  };

  // Export ke global scope
  window.IPOImpact = IPOImpact;

})();

// ipo-impact.js - Modul Dampak IPO untuk Market Cards

(function () {
  'use strict';

  const IpoImpact = {
    // Data event IPO yang sedang aktif
    activeEvents: [
      {
        id: 'UOBKH-2026',
        name: 'UOBKH IPO',
        market: 'MY',
        date: '2026-12-25',
        status: 'active',
        impactWindow: { start: '2026-12-20', end: '2027-01-15' }
      },
      {
        id: 'US-MEGA-2026',
        name: 'US Mega IPO',
        market: 'US',
        date: '2026-12-25',
        status: 'active',
        impactWindow: { start: '2026-12-20', end: '2027-01-15' }
      }
    ],

    // Pair yang terdampak oleh IPO event
    affectedPairs: {
      'UOBKH-2026': ['SPX', 'NDX', 'GOLD'],
      'US-MEGA-2026': ['SPX', 'NDX', 'DJI', 'RUT']
    },

    // Hitung dampak IPO terhadap pair
    calculateImpact(ticker) {
      let impact = 0;
      let events = [];

      this.activeEvents.forEach(event => {
        if (event.status === 'active' && this.affectedPairs[event.id]) {
          if (this.affectedPairs[event.id].includes(ticker)) {
            impact += 0.1;
            events.push(event.name);
          }
        }
      });

      return { impact, events, hasImpact: events.length > 0 };
    },

    // Dapatkan overlay info untuk pair
    getOverlay(ticker) {
      const impact = this.calculateImpact(ticker);
      if (!impact.hasImpact) return null;

      return {
        hasIpoImpact: true,
        impactScore: impact.impact,
        relatedEvents: impact.events,
        note: 'Pair ini terdampak oleh event IPO aktif'
      };
    },

    // Cek apakah dalam window dampak
    isInImpactWindow(ticker) {
      const now = new Date();
      for (const event of this.activeEvents) {
        if (event.status !== 'active') continue;
        const start = new Date(event.impactWindow.start);
        const end = new Date(event.impactWindow.end);
        if (now >= start && now <= end) {
          if (this.affectedPairs[event.id] && this.affectedPairs[event.id].includes(ticker)) {
            return true;
          }
        }
      }
      return false;
    },

    // Dapatkan semua event aktif
    getActiveEvents() {
      return this.activeEvents.filter(e => e.status === 'active');
    }
  };

  // Export ke global
  window.IpoImpact = IpoImpact;
})();

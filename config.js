// config.js - Konfigurasi API (JANGAN commit ke repo publik!)
// Tambahkan ke .gitignore

(function() {
  'use strict';

  // ISI API KEY ANDA DI SINI
  // Atau biarkan kosong dan isi via browser localStorage
  const API_CONFIG = {
    TWELVEDATA_KEY: '2c23746a1ee34688a7ea376732c32609', // Kosongkan jika ingin input via browser
    REFRESH_INTERVAL: 60000,
    STALE_THRESHOLD: 300000
  };

  // Jika ada key di localStorage, gunakan itu
  const savedKey = localStorage.getItem('twelvedata_key');
  if (savedKey) {
    API_CONFIG.TWELVEDATA_KEY = savedKey;
  }

  window.API_CONFIG = API_CONFIG;

})();

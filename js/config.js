/**
 * Konfigurasi Publik Frontend Bazaar Pro
 * Hanya berisi URL Web App (/exec) dari Google Apps Script — bukan rahasia.
 */
window.BAZAAR_CONFIG = {
  // URL Deployment Web App Google Apps Script (/exec)
  GAS_URL: 'https://script.google.com/macros/s/AKfycbzvKeF5OE8frLbPE3Y5tcfa9zqIXcTvo1Z5xtY1ERYYPaMgI6Cw9Bkzk4RDx73n105P/exec',

  // Mode pratinjau lokal otomatis aktif jika GAS_URL belum diisi
  // sehingga tampilan, QRIS dinamis, cetak struk, & alur order tetap bisa diuji.
  ALLOW_DEMO_IF_UNCONFIGURED: true,

  // TTL cache menu di browser (ms) -> 2 menit
  MENU_CACHE_TTL_MS: 120000
};

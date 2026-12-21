/**
 * Konverter QRIS Statis -> QRIS Dinamis (EMVCo Tag 54 + CRC16-CCITT)
 * Berjalan 100% di browser klien tanpa biaya payment gateway.
 */
window.QRISHelper = (function () {
  function crc16ccitt(str) {
    let crc = 0xffff;
    for (let i = 0; i < str.length; i++) {
      crc ^= str.charCodeAt(i) << 8;
      for (let j = 0; j < 8; j++) {
        if ((crc & 0x8000) !== 0) {
          crc = ((crc << 1) ^ 0x1021) & 0xffff;
        } else {
          crc = (crc << 1) & 0xffff;
        }
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  /**
   * Mengubah string QRIS statis menjadi QRIS dinamis dengan nominal otomatis.
   * Jika string kosong/tidak valid, mengembalikan null.
   */
  function toDynamic(staticQris, amount) {
    const raw = String(staticQris || '').trim();
    const nominal = Math.round(Number(amount) || 0);
    if (!raw || raw.length < 20 || nominal <= 0) return null;

    // Hapus CRC lama (4 karakter terakhir setelah '6304')
    const idx63 = raw.lastIndexOf('6304');
    let body = idx63 !== -1 ? raw.slice(0, idx63) : raw;

    // Ubah Point of Initiation Method dari statis (010211) ke dinamis (010212)
    body = body.replace('010211', '010212');

    // Hapus Tag 54 lama jika sudah ada, lalu sisipkan Tag 54 sebelum Tag 58 (ID)
    const amtStr = String(nominal);
    const tag54 = '54' + String(amtStr.length).padStart(2, '0') + amtStr;

    const idx58 = body.indexOf('5802ID');
    if (idx58 !== -1) {
      body = body.slice(0, idx58) + tag54 + body.slice(idx58);
    } else {
      body += tag54;
    }

    const withCrcPrefix = body + '6304';
    return withCrcPrefix + crc16ccitt(withCrcPrefix);
  }

  function renderQR(containerEl, text, size = 210) {
    if (!containerEl) return;
    containerEl.innerHTML = '';
    if (!text) {
      containerEl.innerHTML = '<div class="text-xs text-slate-500 p-4 text-center">String QRIS toko belum diatur di Pengaturan Booth.</div>';
      return;
    }
    if (typeof window.QRCode === 'function') {
      new window.QRCode(containerEl, {
        text: text,
        width: size,
        height: size,
        colorDark: '#1E293B',
        colorLight: '#FFFFFF',
        correctLevel: window.QRCode.CorrectLevel.M
      });
    } else {
      containerEl.innerHTML = '<div class="text-xs font-mono break-all p-2 border">' + text + '</div>';
    }
  }

  return { toDynamic, renderQR, crc16ccitt };
})();

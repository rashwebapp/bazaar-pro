/**
 * API Client Bazaar Pro — CORS-safe fetch + SWR Cache + In-Flight Dedup + Mode Demo (Data & Gambar Stitch)
 */
window.BazaarAPI = (function () {
  const inFlight = new Map();
  const DEMO_KEY = 'bazaar_pro_demo_db_v7';

  function getGasUrl() {
    const urlParam = new URLSearchParams(window.location.search).get('api');
    if (urlParam && urlParam.startsWith('https://script.google.com/')) return urlParam;
    return (window.BAZAAR_CONFIG && window.BAZAAR_CONFIG.GAS_URL) || '';
  }

  function isConfigured() {
    const u = getGasUrl();
    return Boolean(u && !/GANTI|XXXX/i.test(u) && u.startsWith('https://'));
  }

  function initDemoDb() {
    const saved = localStorage.getItem(DEMO_KEY);
    if (saved) return JSON.parse(saved);
    const now = new Date();
    const t1 = new Date(now.getTime() - 18 * 60000).toISOString();
    const t2 = new Date(now.getTime() - 9 * 60000).toISOString();
    const initial = {
      toko: {
        nama: 'SEGAR JAYA',
        tagline: 'Pilih menu, masukkan nomor WhatsApp, dan bayar langsung via QRIS Dinamis.',
        alamat: 'Car Free Day Sudirman • Booth C-02',
        qrisStatis: '00020101021126570011ID.DANA.WWW011893600915300000000002090000000000303UMI51440014ID.CO.QRIS.WWW0215ID10200000000000303UMI5204581253033605802ID5914SEGAR JAYA CFD6007JAKARTA6105101106304ABCD',
        rekening: 'BCA • 1234567890 a.n. Segar Jaya',
        modeWa: 'Manual_1Klik'
      },
      produk: [
        { id: 'PRD-001', nama: 'Roti Canai Telor', kategori: 'Kari', harga: 15000, hargaDingin: 0, stok: 'Tersedia', foto: './images/menu/roti_canai_telur.jpg', deskripsi: 'Disajikan dengan kuah kari gurih', badge: 'Kari' },
        { id: 'PRD-002', nama: 'Roti Canai Telor Keju', kategori: 'Kari', harga: 20000, hargaDingin: 0, stok: 'Tersedia', foto: './images/menu/roti_canai_telur.jpg', deskripsi: 'Telur & keju dengan kuah kari gurih', badge: 'Kari' },
        { id: 'PRD-003', nama: 'Roti Canai Telor Bawang', kategori: 'Kari', harga: 15000, hargaDingin: 0, stok: 'Tersedia', foto: './images/menu/roti_canai_telur.jpg', deskripsi: 'Telur & bawang dengan kuah kari gurih', badge: 'Kari' },
        { id: 'PRD-004', nama: 'Roti Canai Sarang Burung', kategori: 'Kari', harga: 20000, hargaDingin: 0, stok: 'Tersedia', foto: './images/menu/roti_canai_telur.jpg', deskripsi: 'Telur setengah matang dengan kuah kari', badge: 'Kari' },
        { id: 'PRD-005', nama: 'Martabak Daging', kategori: 'Kari', harga: 30000, hargaDingin: 0, stok: 'Tersedia', foto: './images/menu/martabak_daging.jpg', deskripsi: 'Martabak daging cincang dengan kuah kari', badge: 'Kari' },
        { id: 'PRD-006', nama: 'Roti Canai Coklat', kategori: 'Manis', harga: 15000, hargaDingin: 0, stok: 'Tersedia', foto: './images/menu/roti_canai_coklat.jpg', deskripsi: 'Isian coklat lumer di dalam', badge: 'Manis' },
        { id: 'PRD-007', nama: 'Roti Canai Keju', kategori: 'Manis', harga: 15000, hargaDingin: 0, stok: 'Tersedia', foto: './images/menu/roti_canai_keju.jpg', deskripsi: 'Isian keju leleh di dalam', badge: 'Manis' },
        { id: 'PRD-008', nama: 'Roti Canai Coklat Keju', kategori: 'Manis', harga: 20000, hargaDingin: 0, stok: 'Tersedia', foto: './images/menu/roti_canai_manis.jpg', deskripsi: 'Perpaduan coklat & keju di dalam', badge: 'Favorit' },
        { id: 'PRD-009', nama: 'Nasi Lemak Telor', kategori: 'Manis', harga: 10000, hargaDingin: 0, stok: 'Tersedia', foto: './images/menu/nasi_lemak.jpg', deskripsi: 'Nasi lemak gurih dengan telur & sambal', badge: '' },
        { id: 'PRD-010', nama: 'Nasi Lemak Ayam', kategori: 'Manis', harga: 15000, hargaDingin: 0, stok: 'Tersedia', foto: './images/menu/nasi_lemak.jpg', deskripsi: 'Nasi lemak gurih dengan ayam & sambal', badge: '' },
        { id: 'PRD-011', nama: 'Mie Goreng Mamak', kategori: 'Manis', harga: 20000, hargaDingin: 0, stok: 'Tersedia', foto: './images/menu/mie_goreng_mamak.jpg', deskripsi: 'Mie goreng khas Malaysia bumbu rempah', badge: '' },
        { id: 'PRD-012', nama: 'Teh Tarik', kategori: 'Minuman', harga: 15000, hargaDingin: 15000, stok: 'Tersedia', foto: './images/menu/teh_tarik.jpg', deskripsi: 'Teh tarik khas Malaysia (Panas / Dingin)', badge: 'Spesial' },
        { id: 'PRD-013', nama: 'Manggo Thai', kategori: 'Minuman', harga: 10000, hargaDingin: 0, stok: 'Tersedia', foto: './images/menu/manggo_thai.jpg', deskripsi: 'Minuman mangga creamy segar', badge: '' },
        { id: 'PRD-014', nama: 'Semangka Palestin', kategori: 'Minuman', harga: 10000, hargaDingin: 0, stok: 'Tersedia', foto: './images/menu/semangka_palestin.jpg', deskripsi: 'Jus semangka merah segar dingin', badge: '' },
        { id: 'PRD-015', nama: 'Aneka Kue-Kue', kategori: 'Manis', harga: 4000, hargaDingin: 0, stok: 'Tersedia', foto: './images/menu/kue_kue.jpg', deskripsi: 'Rp 4.000/pcs • 4 pcs otomatis Rp 15.000', badge: '4 = 15K' }
      ],
      pesanan: [
        {
          idOrder: 'ORD-014', nomorAntrian: 'A-014', waktu: t2,
          namaPemesan: 'Rina Kusuma', noWa: '081234567890',
          items: [
            { id: 'PRD-001', nama: 'Es Kelapa Jeruk', harga: 15000, qty: 2, foto: './images/order/image_1.png' },
            { id: 'PRD-004', nama: 'Roti Bakar Cokelat Keju', harga: 18000, qty: 1, foto: './images/order/image_4.png' }
          ],
          total: 48000, metode: 'QRIS', statusBayar: 'Lunas', statusPesanan: 'Diproses', statusNotaWa: 'Belum', catatan: 'Es sedikit', sig: 'DEMO-014'
        },
        {
          idOrder: 'ORD-013', nomorAntrian: 'A-013', waktu: t1,
          namaPemesan: 'Budi Santoso', noWa: '085611223344',
          items: [
            { id: 'PRD-002', nama: 'Mango Sticky Rice', harga: 25000, qty: 1, foto: './images/order/image_2.png' },
            { id: 'PRD-005', nama: 'Es Kopi Gula Aren', harga: 18000, qty: 1, foto: './images/order/image_5.png' }
          ],
          total: 43000, metode: 'Transfer', statusBayar: 'Menunggu', statusPesanan: 'Diproses', statusNotaWa: 'Belum', catatan: '', sig: 'DEMO-013'
        }
      ],
      pelanggan: [
        { noWa: '081234567890', nama: 'Rina Kusuma', kunjungan: 3, totalBelanja: 128000, terakhirOrder: t2 },
        { noWa: '085611223344', nama: 'Budi Santoso', kunjungan: 2, totalBelanja: 86000, terakhirOrder: t1 }
      ]
    };
    localStorage.setItem(DEMO_KEY, JSON.stringify(initial));
    return initial;
  }

  function saveDemoDb(db) {
    localStorage.setItem(DEMO_KEY, JSON.stringify(db));
  }

  async function demoCall(action, payload = {}) {
    const db = initDemoDb();
    if (action === 'menu') return { success: true, data: { produk: db.produk, toko: db.toko } };
    if (action === 'trackVisit' || action === 'trafficStats') {
      const tKey = 'bp_demo_traffic_v1';
      const today = new Date().toLocaleDateString('en-CA');
      const cur = JSON.parse(localStorage.getItem(tKey) || '{"totalVisits":12,"todayVisits":3,"todayDate":""}');
      if (cur.todayDate !== today) { cur.todayDate = today; cur.todayVisits = 1; }
      if (action === 'trackVisit' && !payload.counted) { cur.totalVisits += 1; cur.todayVisits += 1; }
      localStorage.setItem(tKey, JSON.stringify(cur));
      return { success: true, data: cur };
    }
    if (action === 'resetDemoDatabase') {
      localStorage.removeItem(DEMO_KEY);
      initDemoDb();
      return { success: true, message: 'Database demo berhasil di-reset ke kondisi awal!' };
    }
    if (action === 'loginPin') {
      if (payload.pin === '9999') return { success: true, data: { role: 'admin', token: 'demo-admin' } };
      if (payload.pin === '1234') return { success: true, data: { role: 'kasir', token: 'demo-kasir' } };
      return { success: false, message: 'PIN salah. (Mode Demo: Kasir 1234, Admin 9999)' };
    }
    if (action === 'createOrder') {
      const d = payload.data;
      if (d.requestId) {
        const dup = db.pesanan.find((p) => p.requestId === d.requestId);
        if (dup) return { success: true, data: dup, deduplicated: true };
      }
      const total = d.items.reduce((s, it) => {
        if (it.subtotal !== undefined) return s + Number(it.subtotal);
        const isKue = it.id === 'PRD-015' || (it.nama || '').toLowerCase().includes('kue');
        return s + (isKue ? (Math.floor(it.qty / 4) * 15000 + (it.qty % 4) * it.harga) : (it.harga * it.qty));
      }, 0);
      const antrian = 'A-' + String(db.pesanan.length + 13).padStart(3, '0');
      const idOrder = 'ORD-' + Date.now().toString().slice(-4);
      const order = {
        idOrder, requestId: d.requestId || '', nomorAntrian: antrian, waktu: new Date().toISOString(),
        namaPemesan: d.namaPemesan, noWa: d.noWa || '-', items: d.items,
        total, metode: d.metodeBayar || 'QRIS', tipePesanan: d.tipePesanan === 'Bungkus' ? 'Bungkus' : 'Makan di Tempat',
        statusBayar: d.isPaid ? 'Lunas' : 'Menunggu',
        statusPesanan: d.isCompleted ? 'Selesai' : 'Diproses', statusNotaWa: 'Belum', catatan: d.catatan || '', sig: 'DEMO-SIG'
      };
      db.pesanan.unshift(order);
      const cust = db.pelanggan.find((c) => c.noWa === d.noWa);
      if (cust) { cust.kunjungan++; cust.totalBelanja += total; cust.terakhirOrder = order.waktu; cust.nama = d.namaPemesan; }
      else { db.pelanggan.push({ noWa: d.noWa, nama: d.namaPemesan, kunjungan: 1, totalBelanja: total, terakhirOrder: order.waktu }); }
      saveDemoDb(db);
      return { success: true, data: order };
    }
    if (action === 'orderStatus' || action === 'nota') {
      const found = db.pesanan.find((p) => p.idOrder === payload.id);
      if (!found) return { success: false, message: 'Pesanan tidak ditemukan.' };
      return { success: true, data: Object.assign({}, found, { verified: true, toko: db.toko }) };
    }
    if (action === 'getDashboardData') {
      return {
        success: true,
        data: {
          pesanan: db.pesanan,
          settings: {
            Nama_Toko: db.toko.nama, Tagline: db.toko.tagline, Alamat_Singkat: db.toko.alamat,
            String_QRIS_Statis: db.toko.qrisStatis, Info_Rekening: db.toko.rekening, Mode_WA: db.toko.modeWa
          },
          secretsStatus: {
            FONNTE_TOKEN: { ada: false, samar: '' },
            GEMINI_API_KEY: { ada: false, samar: '' },
            GROQ_API_KEY: { ada: false, samar: '' }
          }
        }
      };
    }
    if (action === 'confirmPayment') {
      const p = db.pesanan.find((x) => x.idOrder === payload.idOrder);
      if (p) { p.statusBayar = 'Lunas'; saveDemoDb(db); }
      return { success: true, message: 'Pembayaran Lunas (Mode Demo)!', data: { waAutoQueued: false } };
    }
    if (action === 'updateOrderStatus') {
      const p = db.pesanan.find((x) => x.idOrder === payload.idOrder);
      if (p) { p.statusPesanan = payload.statusPesanan; saveDemoDb(db); }
      return { success: true, message: 'Status diperbarui.' };
    }
    if (action === 'markWaSent') {
      const p = db.pesanan.find((x) => x.idOrder === payload.idOrder);
      if (p) { p.statusNotaWa = 'Terkirim'; saveDemoDb(db); }
      return { success: true };
    }
    if (action === 'saveProduct') {
      const d = payload.data;
      if (d.id) {
        const idx = db.produk.findIndex((x) => x.id === d.id);
        if (idx !== -1) db.produk[idx] = Object.assign(db.produk[idx], d);
      } else {
        db.produk.push(Object.assign({ id: 'PRD-' + Date.now().toString().slice(-4), foto: './images/order/image_1.png' }, d));
      }
      saveDemoDb(db);
      return { success: true, message: 'Menu disimpan (Mode Demo).' };
    }
    if (action === 'toggleProductStock') {
      const p = db.produk.find((x) => x.id === payload.idProduk);
      if (p) { p.stok = payload.statusStok; saveDemoDb(db); }
      return { success: true };
    }
    if (action === 'deleteProduct') {
      db.produk = db.produk.filter((x) => x.id !== payload.idProduk);
      saveDemoDb(db);
      return { success: true };
    }
    if (action === 'getCustomers') return { success: true, data: db.pelanggan };
    if (action === 'deleteCustomer') {
      db.pelanggan = db.pelanggan.filter((c) => c.noWa !== payload.noWa);
      db.pesanan = db.pesanan.map((o) => o.noWa === payload.noWa ? Object.assign({}, o, { noWa: 'DIHAPUS-PDP' }) : o);
      saveDemoDb(db);
      return { success: true, message: 'Data pelanggan dihapus & dianonimkan (UU PDP).' };
    }
    if (action === 'purgeOldCustomers') {
      const days = Math.max(1, Number(payload.days) || 30);
      const cutoff = Date.now() - days * 86400000;
      const before = db.pelanggan.length;
      db.pelanggan = db.pelanggan.filter((c) => new Date(c.terakhirOrder).getTime() >= cutoff);
      saveDemoDb(db);
      return { success: true, message: `${before - db.pelanggan.length} data lama dihapus (Retensi PDP).` };
    }
    if (action === 'saveSettings') {
      const d = payload.data;
      db.toko.nama = d.Nama_Toko ?? db.toko.nama;
      db.toko.tagline = d.Tagline ?? db.toko.tagline;
      db.toko.alamat = d.Alamat_Singkat ?? db.toko.alamat;
      db.toko.qrisStatis = d.String_QRIS_Statis ?? db.toko.qrisStatis;
      db.toko.rekening = d.Info_Rekening ?? db.toko.rekening;
      db.toko.modeWa = d.Mode_WA ?? db.toko.modeWa;
      saveDemoDb(db);
      return { success: true, message: 'Pengaturan disimpan (Mode Demo).' };
    }
    if (action === 'askAI') {
      return {
        success: true,
        data: {
          answer: '*(Mode Demo)* Hubungkan URL GAS & isi API Key Gemini/Groq di Pengaturan Booth untuk analisa AI real-time dari Google Sheets Anda. Saat ini tercatat ' + db.pesanan.length + ' pesanan di antrian.'
        }
      };
    }
    if (action === 'ttsAntrian') {
      return { success: false, fallback: true };
    }
    return { success: true, message: 'OK (Demo)' };
  }

  async function get(action, params = {}) {
    if (!isConfigured()) return demoCall(action, params);
    const qs = new URLSearchParams(Object.assign({ action }, params)).toString();
    const key = 'GET:' + qs;
    if (inFlight.has(key)) return inFlight.get(key);

    const promise = fetch(getGasUrl() + '?' + qs)
      .then((r) => r.json())
      .finally(() => inFlight.delete(key));

    inFlight.set(key, promise);
    return promise;
  }

  async function post(action, payload = {}) {
    if (!isConfigured()) return demoCall(action, payload);
    const body = Object.assign({ action }, payload);
    const res = await fetch(getGasUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    });
    return res.json();
  }

  return { get, post, isConfigured, getGasUrl };
})();

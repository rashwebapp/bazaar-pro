/**
 * Bazaar Pro (PWA Edition) — Unified 1-Hub SPA Controller (Fluid Merah-Putih)
 */
window.App = (function () {
  const state = {
    view: 'order',
    role: (() => {
      const today = new Date().toLocaleDateString('en-CA');
      if (localStorage.getItem('bp_login_date') !== today) {
        localStorage.removeItem('bp_role');
        localStorage.removeItem('bp_token');
        localStorage.removeItem('bp_login_date');
        return 'pembeli';
      }
      return localStorage.getItem('bp_role') || 'pembeli';
    })(),
    token: (() => {
      const today = new Date().toLocaleDateString('en-CA');
      return localStorage.getItem('bp_login_date') === today ? (localStorage.getItem('bp_token') || '') : '';
    })(),
    toko: {
      nama: 'SEGAR JAYA',
      tagline: 'Pilih menu favorit, masukkan nomor WhatsApp, dan bayar praktis via QRIS Dinamis.',
      alamat: 'Car Free Day Sudirman • Booth C-02',
      qrisStatis: '',
      rekening: 'BCA • 1234567890 a.n. Segar Jaya',
      modeWa: 'Manual_1Klik'
    },
    produk: [],
    kategoriAktif: 'semua',
    searchMenu: '',
    cart: JSON.parse(localStorage.getItem('bp_cart') || '[]'),
    activeOrder: (() => {
      const saved = JSON.parse(localStorage.getItem('bp_active_order') || 'null');
      if (saved && saved.waktu && new Date(saved.waktu).toLocaleDateString('en-CA') !== new Date().toLocaleDateString('en-CA')) {
        localStorage.removeItem('bp_active_order');
        return null;
      }
      return saved;
    })(),
    pesanan: [],
    pelanggan: [],
    settings: {},
    secretsStatus: {},
    kasirTab: 'aktif',
    autoPrint: false,
    autoPrintEnabledAt: 0,
    autoRefreshTimer: null,
    manualCart: {},
    laporanPeriod: 'semua',
    produkTab: 'semua',
    produkSearch: '',
    activeQueueCall: null,
    modalItem: null,
    modalQty: 1,
    modalVarian: 'Panas',
    drinkPrefs: {},
    checkoutReqId: null,
    isSubmittingOrder: false,
    aiMessages: [
      { role: 'ai', text: 'Halo! Saya Asisten AI Bazaar Pro. Tanyakan apa saja tentang omzet, menu terlaris, jam ramai, atau pelanggan loyal Anda.' }
    ],
    deferredPrompt: null,
    pendingNav: null,
    traffic: JSON.parse(localStorage.getItem('bp_traffic_cache_v1') || 'null')
  };

  function fmtRp(n) {
    return 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');
  }

  function calcLineTotal(it) {
    if (it && it.subtotal !== undefined) return Number(it.subtotal);
    const qty = Number(it.qty) || 0;
    const harga = Number(it.harga) || 0;
    const isKue = it && (it.id === 'PRD-015' || String(it.nama || '').toLowerCase().includes('kue'));
    if (isKue) return Math.floor(qty / 4) * 15000 + (qty % 4) * harga;
    return harga * qty;
  }

  function fmtWaktu(iso) {
    if (!iso) return '-';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) +
      ', ' + d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    document.getElementById('toast-msg').textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.add('hidden'), 3200);
  }

  // ---------------- INIT & PARALLAX ----------------
  async function init() {
    if ('speechSynthesis' in window) { try { window.speechSynthesis.getVoices(); } catch (e) {} }
    if (!window.BazaarAPI.isConfigured()) {
      document.getElementById('demo-banner').classList.remove('hidden');
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredPrompt = e;
      const btn = document.getElementById('btn-install-pwa');
      if (btn) {
        btn.classList.remove('hidden');
        btn.onclick = async () => {
          state.deferredPrompt.prompt();
          await state.deferredPrompt.userChoice;
          state.deferredPrompt = null;
          btn.classList.add('hidden');
        };
      }
    });

    window.addEventListener('scroll', () => {
      const bg = document.querySelector('.parallax-bg');
      if (bg) bg.style.transform = `translate3d(0, ${Math.min(window.scrollY * 0.25, 55)}px, 0)`;
    }, { passive: true });

    const params = new URLSearchParams(window.location.search);
    const notaId = params.get('nota');
    if (notaId) {
      await renderNotaDigital(notaId, params.get('sig') || '');
      return;
    }

    // SWR: Muat menu dari localStorage dulu (0ms instan) lalu segarkan di latar belakang
    const cachedMenu = localStorage.getItem('bp_menu_cache_v1');
    if (cachedMenu) {
      try {
        const parsed = JSON.parse(cachedMenu);
        state.produk = parsed.produk || [];
        state.toko = parsed.toko || state.toko;
        render();
      } catch (e) {}
    }
    loadMenu().then(() => render());
    setTimeout(trackDemoVisit, 400);
  }

  async function trackDemoVisit() {
    try {
      const todayKey = new Date().toLocaleDateString('en-CA');
      const sessKey = 'bp_visited_' + todayKey;
      const alreadyCounted = sessionStorage.getItem(sessKey) === '1';
      const res = await window.BazaarAPI.get('trackVisit', alreadyCounted ? { counted: '1' } : {});
      if (res && res.success && res.data) {
        sessionStorage.setItem(sessKey, '1');
        state.traffic = res.data;
        localStorage.setItem('bp_traffic_cache_v1', JSON.stringify(res.data));
        renderDemoFooter();
      }
    } catch (e) {}
  }

  function renderDemoFooter() {
    const el = document.getElementById('demo-traffic-footer');
    if (!el) return;
    const t = state.traffic;
    const statsHtml = t
      ? `<span class="inline-flex items-center gap-1 font-medium text-slate-600"><span class="material-symbols-outlined text-[14px] text-brand-red">visibility</span>${Number(t.totalVisits || 0).toLocaleString('id-ID')} pengunjung</span> <span class="text-slate-300">•</span> <span>${Number(t.todayVisits || 0).toLocaleString('id-ID')} hari ini</span>`
      : `<span>Memuat statistik demo...</span>`;
    el.innerHTML = `
      <div class="max-w-6xl mx-auto flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1">
        <span class="font-semibold text-slate-600">Demo Bazaar Pro • RASH Studio</span>
        <span class="text-slate-300">|</span>
        ${statsHtml}
        <span class="text-slate-300 hidden sm:inline">|</span>
        <a href="https://wa.me/6285174273313?text=${encodeURIComponent('Halo RASH Studio, saya tertarik pesan aplikasi Bazaar Pro untuk usaha saya!')}" target="_blank" class="text-brand-red font-semibold hover:underline">Pesan Versi Usaha Anda (WA 0851-7427-3313)</a>
      </div>
    `;
  }

  async function loadMenu() {
    try {
      const res = await window.BazaarAPI.get('menu');
      if (res.success && res.data) {
        state.produk = res.data.produk || [];
        state.toko = res.data.toko || state.toko;
        localStorage.setItem('bp_menu_cache_v1', JSON.stringify(res.data));
      }
    } catch (e) {
      if (state.produk.length === 0) showToast('Gagal memuat menu: ' + e.message);
    }
  }

  async function loadDashboard() {
    if (!state.token) return;
    const res = await window.BazaarAPI.post('getDashboardData', { token: state.token });
    if (res.success && res.data) {
      state.pesanan = res.data.pesanan || [];
      state.settings = res.data.settings || {};
      state.secretsStatus = res.data.secretsStatus || {};
      if (!state.activeQueueCall && state.pesanan.length > 0) {
        state.activeQueueCall = state.pesanan.find((p) => p.statusBayar === 'Lunas') || state.pesanan[0];
      }
    } else if (res.message && res.message.toLowerCase().includes('sesi')) {
      logout();
      showToast(res.message);
    }
  }

  // ---------------- AUTH & UNIFIED 1-HUB NAVIGATION ----------------
  function checkMidnightLogout() {
    const today = new Date().toLocaleDateString('en-CA');
    const loginDate = localStorage.getItem('bp_login_date');
    if (state.token && loginDate && loginDate !== today) {
      logout();
      showToast('Sudah berganti hari (00:00). Silakan login ulang.');
      if (state.view !== 'order' && state.view !== 'nota') {
        state.view = 'order';
        render();
      }
      return true;
    }
    return false;
  }

  function logout() {
    state.role = 'pembeli';
    state.token = '';
    localStorage.removeItem('bp_role');
    localStorage.removeItem('bp_token');
    localStorage.removeItem('bp_login_date');
  }

  function openPinModal(targetView = null) {
    state.pendingNav = targetView;
    document.getElementById('input-pin').value = '';
    document.getElementById('pin-error').classList.add('hidden');
    document.getElementById('modal-pin').classList.remove('hidden');
    setTimeout(() => document.getElementById('input-pin').focus(), 100);
  }

  function closePinModal() {
    document.getElementById('modal-pin').classList.add('hidden');
  }

  async function submitPin() {
    const pin = document.getElementById('input-pin').value.trim();
    const errEl = document.getElementById('pin-error');
    if (!pin) {
      errEl.textContent = 'Masukkan PIN terlebih dahulu.';
      errEl.classList.remove('hidden');
      return;
    }
    const res = await window.BazaarAPI.post('loginPin', { pin });
    if (res.success && res.data) {
      state.role = res.data.role;
      state.token = res.data.token;
      localStorage.setItem('bp_role', state.role);
      localStorage.setItem('bp_token', state.token);
      localStorage.setItem('bp_login_date', new Date().toLocaleDateString('en-CA'));
      closePinModal();
      showToast('Masuk sebagai ' + state.role.toUpperCase());
      navigate(state.pendingNav || 'kasir');
    } else {
      errEl.textContent = res.message || 'PIN salah.';
      errEl.classList.remove('hidden');
    }
  }

  function isBuyerOnly() {
    const p = new URLSearchParams(window.location.search);
    return p.get('mode') === 'buyer' || Boolean(p.get('nota'));
  }

  function goBuyerMenu() {
    const p = new URLSearchParams(window.location.search);
    const next = new URLSearchParams({ mode: 'buyer' });
    if (p.get('api')) next.set('api', p.get('api'));
    if (p.get('meja')) next.set('meja', p.get('meja'));
    try {
      window.history.replaceState({}, '', window.location.pathname + '?' + next.toString());
    } catch (e) {}
    state.view = 'order';
    render();
    if (state.produk.length === 0) {
      loadMenu().then(() => render());
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function navigate(view) {
    if (isBuyerOnly() && !['order', 'nota'].includes(view)) {
      showToast('Mode Pelanggan: hanya dapat mengakses Self-Order & Nota Digital.');
      return;
    }
    checkMidnightLogout();
    if (view === 'nota') {
      if (state.activeOrder) {
        await renderNotaDigital(state.activeOrder.idOrder, state.activeOrder.sig || '');
      } else {
        await renderNotaDigital('ORD-014', 'DEMO-014');
      }
      return;
    }

    const staffOnly = ['kasir', 'produk', 'pelanggan', 'laporan', 'pengaturan'];
    const adminOnly = ['pelanggan', 'laporan', 'pengaturan'];
    if (staffOnly.includes(view) && !state.token) {
      openPinModal(view);
      return;
    }
    if (adminOnly.includes(view) && state.role !== 'admin') {
      showToast('Halaman ini khusus Admin / Pemilik usaha.');
      return;
    }
    state.view = view;
    // Render instan dari memori (0ms), lalu sinkronisasi di latar belakang
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (staffOnly.includes(view)) {
      loadDashboard().then(() => {
        const manModal = document.getElementById('manual-order-modal');
        if (state.view === view && (!manModal || manModal.hidden)) render();
      });
      if (view === 'pelanggan') {
        window.BazaarAPI.post('getCustomers', { token: state.token }).then((cRes) => {
          if (cRes.success) {
            state.pelanggan = cRes.data || [];
            if (state.view === 'pelanggan') render();
          }
        });
      }
    }
  }

  function render() {
    const root = document.getElementById('app-root');
    if (state.view === 'order') renderOrderView(root);
    else if (state.view === 'kasir') renderKasirView(root);
    else if (state.view === 'produk') renderProdukView(root);
    else if (state.view === 'pelanggan') renderPelangganView(root);
    else if (state.view === 'laporan') renderLaporanView(root);
    else if (state.view === 'pengaturan') renderPengaturanView(root);
    renderDemoFooter();
  }

  // ---------------- UNIFIED 1-HUB HEADER (MENGHUBUNGKAN SEMUA 7 HALAMAN) ----------------
  function renderHubHeader() {
    const buyerMode = isBuyerOnly();
    const pages = [
      { id: 'order', icon: 'storefront', label: 'Self-Order' },
      { id: 'nota', icon: 'receipt', label: 'Nota Digital' },
      { id: 'kasir', icon: 'point_of_sale', label: 'Kasir & Antrian' },
      { id: 'produk', icon: 'inventory_2', label: 'Produk & Stok' },
      { id: 'pelanggan', icon: 'group', label: 'Pelanggan' },
      { id: 'laporan', icon: 'auto_awesome', label: 'Laporan & AI' },
      { id: 'pengaturan', icon: 'settings', label: 'Pengaturan' }
    ];

    return `
      <header class="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-xs">
        <div class="max-w-6xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <!-- Brand -->
          <div class="flex items-center gap-2.5 cursor-pointer" onclick="${buyerMode ? 'App.goBuyerMenu()' : "App.navigate('order')"}">
            <div class="w-9 h-9 rounded-xl bg-gradient-to-br from-brand-red to-light-primary text-white flex items-center justify-center shadow-sm">
              <span class="material-symbols-outlined text-[20px]">storefront</span>
            </div>
            <div>
              <div class="font-headline text-xl font-bold leading-none tracking-tight text-slate-900 uppercase">${state.toko.nama || 'BAZAAR PRO'}</div>
              <div class="font-label text-[10px] text-light-primary uppercase tracking-wider">BOOTH C-02 • ${new Date().toLocaleDateString('id-ID', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</div>
            </div>
          </div>

          <!-- 1 Hub Switcher (Khusus Mode Pelanggan hanya Self-Order & Nota Digital) -->
          ${buyerMode ? `
            <nav aria-label="Navigasi Pelanggan" class="flex items-center gap-1.5">
              <button type="button" onclick="App.goBuyerMenu()"
                class="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 ${state.view === 'order' ? 'bg-brand-red text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-red-50 hover:text-brand-red'}">
                <span class="material-symbols-outlined text-[16px]">storefront</span>
                <span>Self-Order</span>
              </button>
              ${state.activeOrder ? `
                <button type="button" onclick="App.navigate('nota')"
                  class="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 ${state.view === 'nota' ? 'bg-brand-red text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-red-50 hover:text-brand-red'}">
                  <span class="material-symbols-outlined text-[16px]">receipt</span>
                  <span>Nota Digital</span>
                </button>
              ` : ''}
            </nav>
          ` : `
            <nav aria-label="Hub Navigasi Bazaar Pro" class="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 max-w-full">
              ${pages.map((p) => {
                const active = state.view === p.id;
                const locked = ['kasir', 'produk', 'pelanggan', 'laporan', 'pengaturan'].includes(p.id) && !state.token;
                return `
                  <button type="button" onclick="App.navigate('${p.id}')"
                    class="shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 ${
                      active
                        ? 'bg-brand-red text-white shadow-sm'
                        : 'bg-slate-100/80 text-slate-700 hover:bg-red-50 hover:text-brand-red'
                    }">
                    <span class="material-symbols-outlined text-[16px]">${p.icon}</span>
                    <span>${p.label}</span>
                    ${locked ? `<span class="material-symbols-outlined text-[12px] opacity-60">lock</span>` : ''}
                  </button>
                `;
              }).join('')}
            </nav>
          `}

          <!-- Role / Auth Pill (disembunyikan penuh di mode pelanggan / nota) -->
          ${buyerMode ? '' : `
          <div class="flex items-center gap-2">
            ${state.token ? `
              <span class="hidden sm:inline-flex items-center gap-1 rounded-full bg-green-50 text-green-700 border border-green-200 px-3 py-1 text-[11px] font-bold uppercase">
                ${state.role}
              </span>
              <button type="button" onclick="App.logout(); App.navigate('order'); App.showToast('Keluar dari mode staf');" class="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition">
                Keluar
              </button>
            ` : `
              <button type="button" onclick="App.openPinModal('kasir')" class="inline-flex items-center gap-1.5 rounded-full bg-slate-900 text-white px-3.5 py-1.5 text-xs font-semibold hover:bg-slate-800 transition shadow-sm">
                <span class="material-symbols-outlined text-[15px]">key</span>
                <span>Login Staf</span>
              </button>
            `}
          </div>
          `}
        </div>
      </header>
    `;
  }

  // ---------------- 1. HALAMAN ORDER (FLUID RESPONSIVE + PARALLAX) ----------------
  function renderOrderView(root) {
    const q = state.searchMenu.toLowerCase();
    const filtered = state.produk.filter((p) => {
      const cat = (p.kategori || '').toLowerCase();
      const badge = (p.badge || '').toLowerCase();
      const matchCat =
        state.kategoriAktif === 'semua' ||
        (state.kategoriAktif === 'terlaris' && (badge.includes('terlaris') || badge.includes('favorit'))) ||
        cat === state.kategoriAktif;
      const matchSearch = !q || p.nama.toLowerCase().includes(q) || (p.deskripsi || '').toLowerCase().includes(q);
      return matchCat && matchSearch;
    });

    const cartCount = state.cart.reduce((s, c) => s + c.qty, 0);
    const cartTotal = state.cart.reduce((s, c) => s + calcLineTotal(c), 0);

    const uniqueCats = [...new Set(state.produk.map((p) => (p.kategori || 'Lainnya').trim()).filter(Boolean))];
    const pills = [
      { id: 'semua', label: 'Semua' },
      ...uniqueCats.map((c) => ({
        id: c.toLowerCase(),
        label: c,
        icon: c.toLowerCase() === 'kari' ? 'soup_kitchen' : ''
      }))
    ];

    root.innerHTML = `
      <div class="min-h-screen flex flex-col bg-slate-50 pb-24">
        ${renderHubHeader()}

        <!-- Fluid Parallax Hero Banner (Proporsional & Ringkas) -->
        <section class="parallax-hero text-white">
          <div class="parallax-bg"></div>
          <div class="relative max-w-6xl mx-auto px-4 py-5 md:py-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div class="max-w-xl">
              <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 backdrop-blur-sm text-[10px] font-mono uppercase tracking-widest mb-1.5">
                <span class="w-1.5 h-1.5 rounded-full bg-white animate-pulse"></span>
                SELF-ORDER QR • TANPA ANTRE
              </span>
              <h1 class="font-headline text-3xl md:text-4xl font-bold uppercase tracking-tight leading-none">
                MINUMAN SEGAR &amp; CAMILAN BAZAR
              </h1>
              <p class="text-xs text-red-50/90 mt-1.5 leading-relaxed">
                ${state.toko.tagline}
              </p>
            </div>

            <!-- Smooth Floating Ticket Badge -->
            <div class="shrink-0 self-start md:self-center -rotate-2 hover:rotate-0 transition-transform duration-300">
              <div class="bg-white text-slate-900 rounded-xl px-3.5 py-2 shadow-md flex items-center gap-2.5 border border-red-100">
                <div class="flex flex-col items-center border-r border-dashed border-slate-300 pr-2.5">
                  <span class="font-label text-[9px] text-slate-500 uppercase">CFD</span>
                  <span class="font-headline text-lg font-bold text-brand-red leading-none">2026</span>
                </div>
                <div>
                  <div class="font-label text-[9px] text-slate-500 uppercase">BOOTH AKTIF</div>
                  <div class="font-mono font-bold text-xs text-slate-900">C-02 • BUKA</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- Search & Category Filter Bar -->
        <div class="max-w-6xl w-full mx-auto px-4 -mt-3 relative z-10">
          <div class="bg-white rounded-xl shadow-sm border border-slate-200/80 p-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <label class="relative flex items-center flex-1">
              <span class="material-symbols-outlined text-[18px] text-slate-400 absolute left-3 pointer-events-none">search</span>
              <input id="menu-search" type="search" value="${state.searchMenu}" oninput="App.setSearchMenu(this.value)" placeholder="Cari es kelapa jeruk, boba, roti bakar..."
                class="w-full rounded-full border border-slate-200 bg-slate-50 pl-9 pr-3 py-1.5 text-xs focus:border-brand-red focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-100 transition" />
            </label>

            <nav class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              ${pills.map((p) => {
                const active = state.kategoriAktif === p.id;
                return `
                  <button type="button" onclick="App.setCategory('${p.id}')"
                    class="shrink-0 inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-all duration-200 ${
                      active
                        ? 'bg-brand-red text-white shadow-sm'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }">
                    ${p.icon ? `<span class="material-symbols-outlined text-[14px] ${active ? 'text-white' : 'text-brand-red'}">${p.icon}</span>` : ''}
                    <span>${p.label}</span>
                  </button>
                `;
              }).join('')}
            </nav>
          </div>
        </div>

        <!-- Active Order Quick Banner (Jika pelanggan sudah memesan) -->
        ${state.activeOrder ? `
          <div class="max-w-6xl w-full mx-auto px-4 mt-4">
            <div class="bg-red-50 border border-red-200 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-3">
                <span class="font-mono font-bold text-lg bg-brand-red text-white px-3 py-1 rounded-xl">${state.activeOrder.nomorAntrian}</span>
                <div>
                  <div class="text-xs font-bold text-slate-900">Pesanan Aktif • ${state.activeOrder.statusBayar === 'Lunas' ? 'LUNAS ✅' : 'Menunggu Pembayaran'}</div>
                  <div class="text-[11px] text-slate-600">Status: <strong>${state.activeOrder.statusPesanan}</strong> • Total ${fmtRp(state.activeOrder.total)}</div>
                </div>
              </div>
              <button type="button" onclick="App.navigate('nota')" class="rounded-full bg-brand-red text-white px-4 py-1.5 text-xs font-bold hover:bg-light-primary transition shadow-sm">
                Lihat Nota &amp; Status &rarr;
              </button>
            </div>
          </div>
        ` : ''}

        <!-- Menu Catalog Grid (Dipisah per Kelompok: Minuman & Makanan/Camilan) -->
        <main class="max-w-6xl w-full mx-auto px-4 pt-4 flex-1 page-enter">
          ${(() => {
            const renderCard = (p, idx) => {
              const habis = p.stok === 'Habis';
              const hasVar = Number(p.hargaDingin) > 0;
              const pref = state.drinkPrefs[p.id] || 'Panas';
              const activePrice = hasVar && pref === 'Dingin' ? p.hargaDingin : p.harga;
              const imgSrc = p.foto || `./images/order/image_${(idx % 6) + 1}.png`;
              const activeVarian = hasVar ? pref : '';
              const activeVarCart = state.cart.find((c) => c.id === p.id && (c.varian || '') === activeVarian);
              const inCartQty = activeVarCart ? activeVarCart.qty : 0;

              return `
                <article onclick="App.openItemModal('${p.id}')" class="menu-card flex flex-col justify-between overflow-hidden cursor-pointer ${habis ? 'opacity-55' : ''}">
                  <div class="relative aspect-[4/3] bg-slate-100 overflow-hidden">
                    <img src="${imgSrc}" alt="${p.nama}" class="w-full h-full object-cover" />
                    ${p.badge ? `<span class="absolute top-2 left-2 rounded-full bg-brand-red text-white px-2 py-0.5 font-label text-[9px] uppercase shadow-sm">${p.badge}</span>` : ''}
                    ${habis ? `<span class="absolute inset-0 bg-slate-900/50 flex items-center justify-center font-label text-[11px] text-white uppercase">HABIS</span>` : ''}
                  </div>
                  <div class="p-2.5 flex flex-col gap-1.5 flex-1 justify-between">
                    <div>
                      <h3 class="font-title font-bold text-xs md:text-sm text-slate-900 leading-snug line-clamp-1">${p.nama}</h3>
                      <p class="text-[11px] text-slate-500 mt-0.5 line-clamp-1">${p.deskripsi || ''}</p>
                      ${hasVar && !habis ? `
                        <div class="flex gap-1 mt-1.5" onclick="event.stopPropagation()">
                          <button type="button" onclick="App.setDrinkPref('${p.id}', 'Panas')" class="flex-1 py-0.5 rounded-full text-[10px] font-bold border transition ${pref === 'Panas' ? 'bg-brand-red text-white border-brand-red' : 'bg-slate-50 text-slate-600 border-slate-200'}">Panas</button>
                          <button type="button" onclick="App.setDrinkPref('${p.id}', 'Dingin')" class="flex-1 py-0.5 rounded-full text-[10px] font-bold border transition ${pref === 'Dingin' ? 'bg-brand-red text-white border-brand-red' : 'bg-slate-50 text-slate-600 border-slate-200'}">Dingin</button>
                        </div>
                      ` : ''}
                    </div>
                    <div class="flex items-center justify-between pt-2 border-t border-slate-100 gap-1">
                      <span class="font-mono-num font-bold text-xs md:text-sm text-brand-red">${fmtRp(activePrice)}</span>
                      ${habis ? '' : (inCartQty > 0 ? `
                        <div class="inline-flex items-center gap-1 rounded-full bg-red-50 border border-red-200 px-1 py-0.5 shadow-xs" onclick="event.stopPropagation()">
                          <button type="button" onclick="App.stepCartQty('${p.id}', -1)" aria-label="Kurangi ${p.nama}"
                            class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-white text-brand-red border border-red-200 hover:bg-red-100 active:scale-90 transition-all">
                            <span class="material-symbols-outlined text-[14px]">remove</span>
                          </button>
                          <span class="font-mono text-[11px] font-bold text-slate-900 min-w-[16px] text-center tabular-nums">${inCartQty}</span>
                          <button type="button" onclick="App.stepCartQty('${p.id}', 1)" aria-label="Tambah ${p.nama}"
                            class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-brand-red text-white hover:bg-light-primary active:scale-90 transition-all">
                            <span class="material-symbols-outlined text-[14px]">add</span>
                          </button>
                        </div>
                      ` : `
                        <button type="button" onclick="event.stopPropagation(); App.addToCart('${p.id}')" aria-label="Tambah ${p.nama}"
                          class="inline-flex items-center justify-center w-7 h-7 rounded-full bg-brand-red text-white hover:bg-light-primary active:scale-90 transition-all shadow-sm">
                          <span class="material-symbols-outlined text-[16px]">add</span>
                        </button>
                      `)}
                    </div>
                  </div>
                </article>
              `;
            };

            if (filtered.length === 0) {
              return `<div class="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">Menu tidak ditemukan.</div>`;
            }

            const renderGroup = (title, icon, items) => {
              if (items.length === 0) return '';
              return `
                <section class="mb-6">
                  <div class="flex items-center justify-between mb-3 pb-1.5 border-b border-slate-200">
                    <div class="flex items-center gap-2">
                      <span class="material-symbols-outlined text-[20px] text-brand-red">${icon}</span>
                      <h2 class="font-headline text-xl md:text-2xl font-bold text-slate-900 uppercase">${title}</h2>
                    </div>
                    <span class="font-label text-[11px] text-slate-500 uppercase">${items.length} MENU</span>
                  </div>
                  <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                    ${items.map((p, idx) => renderCard(p, idx)).join('')}
                  </div>
                </section>
              `;
            };

            const groupOrder = [...new Set(filtered.map((p) => (p.kategori || 'Lainnya').trim()))];
            return groupOrder.map((cat) => {
              const items = filtered.filter((p) => (p.kategori || 'Lainnya').trim().toLowerCase() === cat.toLowerCase());
              const low = cat.toLowerCase();
              const icon = low === 'kari' ? 'soup_kitchen' : low === 'minuman' ? 'local_cafe' : 'restaurant';
              const title = low === 'kari' ? 'MENU KARI' : low === 'manis' ? 'MENU MANIS &amp; SPESIAL' : `MENU ${cat.toUpperCase()}`;
              return renderGroup(title, icon, items);
            }).join('');
          })()}
        </main>

        <!-- Sticky Bottom Floating Cart Pill -->
        ${cartCount > 0 ? `
          <div class="fixed bottom-4 left-1/2 -translate-x-1/2 w-full max-w-sm z-30 px-4">
            <button type="button" onclick="App.openCheckoutModal()" class="w-full rounded-full bg-brand-red text-white px-4 py-2.5 shadow-xl flex items-center justify-between hover:bg-light-primary active:scale-95 transition-all cart-bounce">
              <div class="flex items-center gap-2.5">
                <span class="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center">
                  <span class="material-symbols-outlined text-[16px]">shopping_bag</span>
                </span>
                <span class="font-semibold text-xs tabular-nums">${cartCount} Item • ${fmtRp(cartTotal)}</span>
              </div>
              <div class="flex items-center gap-1 text-xs font-bold">
                <span>Checkout</span>
                <span class="material-symbols-outlined text-[16px]">arrow_forward</span>
              </div>
            </button>
          </div>
        ` : ''}

        <!-- Item Detail Modal -->
        <div id="item-modal" hidden class="fixed inset-0 z-40 flex items-end md:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 md:p-4">
          <div id="item-modal-content" class="w-full max-w-md bg-white rounded-t-3xl md:rounded-2xl p-5 shadow-2xl flex flex-col gap-4 animate-slide-up"></div>
        </div>

        <!-- Checkout Modal -->
        <div id="checkout-modal" hidden class="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 md:p-4">
          <div class="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white rounded-t-3xl md:rounded-2xl p-5 shadow-2xl flex flex-col gap-4 animate-slide-up">
            <div class="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span class="font-label text-[11px] text-brand-red uppercase">BOOTH C-02 • ${state.toko.nama}</span>
                <h2 class="font-headline text-2xl font-bold text-slate-900 uppercase">RINCIAN PESANAN</h2>
              </div>
              <button type="button" onclick="App.closeCheckoutModal()" class="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center hover:bg-slate-200 transition">
                <span class="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <div id="checkout-body"></div>
          </div>
        </div>
      </div>
    `;
  }

  function setCategory(cat) { state.kategoriAktif = cat; render(); }
  function setSearchMenu(val) {
    state.searchMenu = val;
    render();
    const el = document.getElementById('menu-search');
    if (el) {
      el.focus();
      try { el.setSelectionRange(val.length, val.length); } catch (e) {}
    }
  }

  function setDrinkPref(id, varian) {
    state.drinkPrefs[id] = varian;
    render();
  }

  function openItemModal(id) {
    const p = state.produk.find((x) => x.id === id);
    if (!p || p.stok === 'Habis') return;
    state.modalItem = p;
    state.modalQty = 1;
    state.modalVarian = Number(p.hargaDingin) > 0 ? (state.drinkPrefs[p.id] || 'Panas') : '';
    const hasVar = Number(p.hargaDingin) > 0;
    const activePrice = hasVar && state.modalVarian === 'Dingin' ? p.hargaDingin : p.harga;
    const modal = document.getElementById('item-modal');
    const box = document.getElementById('item-modal-content');
    const imgSrc = p.foto || './images/order/image_1.png';
    box.innerHTML = `
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-center gap-3">
          <img src="${imgSrc}" alt="${p.nama}" class="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0" />
          <div>
            <h3 class="font-title font-bold text-base text-slate-900">${p.nama}</h3>
            <p id="modal-item-price" class="font-mono-num font-bold text-sm text-brand-red">${fmtRp(activePrice)}</p>
          </div>
        </div>
        <button type="button" onclick="document.getElementById('item-modal').hidden = true" class="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center">
          <span class="material-symbols-outlined text-[18px]">close</span>
        </button>
      </div>
      <p class="text-xs text-slate-500">${p.deskripsi || ''}</p>
      ${hasVar ? `
        <div class="flex flex-col gap-1.5">
          <span class="text-xs font-semibold text-slate-700">Pilih Varian</span>
          <div class="grid grid-cols-2 gap-2">
            <button type="button" id="var-panas" onclick="App.setModalVarian('Panas')" class="py-2 rounded-xl border text-xs font-bold transition ${state.modalVarian === 'Panas' ? 'bg-brand-red text-white border-brand-red' : 'bg-slate-50 text-slate-700 border-slate-200'}">Panas (${fmtRp(p.harga)})</button>
            <button type="button" id="var-dingin" onclick="App.setModalVarian('Dingin')" class="py-2 rounded-xl border text-xs font-bold transition ${state.modalVarian === 'Dingin' ? 'bg-brand-red text-white border-brand-red' : 'bg-slate-50 text-slate-700 border-slate-200'}">Dingin (${fmtRp(p.hargaDingin)})</button>
          </div>
        </div>
      ` : ''}
      <label class="flex flex-col gap-1">
        <span class="text-xs font-semibold text-slate-700">Catatan Singkat (Opsional)</span>
        <input id="modal-item-note" type="text" placeholder="Contoh: Es sedikit, gula normal" class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-brand-red focus:outline-none" />
      </label>
      <div class="flex items-center justify-between gap-4 pt-2 border-t border-slate-100">
        <div class="flex items-center gap-2">
          <button type="button" onclick="App.stepModalQty(-1)" class="w-9 h-9 rounded-full border border-slate-200 flex items-center justify-center hover:bg-slate-50"><span class="material-symbols-outlined text-[18px]">remove</span></button>
          <span id="modal-qty-val" class="font-mono font-bold text-sm w-6 text-center">1</span>
          <button type="button" onclick="App.stepModalQty(1)" class="w-9 h-9 rounded-full bg-brand-red text-white flex items-center justify-center"><span class="material-symbols-outlined text-[18px]">add</span></button>
        </div>
        <button type="button" onclick="App.confirmModalAdd()" class="flex-1 rounded-full bg-brand-red text-white py-2.5 text-sm font-bold hover:bg-light-primary transition">
          Tambah ke Keranjang
        </button>
      </div>
    `;
    modal.hidden = false;
  }

  function setModalVarian(v) {
    if (!state.modalItem) return;
    state.modalVarian = v;
    const price = v === 'Dingin' ? state.modalItem.hargaDingin : state.modalItem.harga;
    document.getElementById('modal-item-price').textContent = fmtRp(price);
    const bp = document.getElementById('var-panas');
    const bd = document.getElementById('var-dingin');
    if (bp && bd) {
      bp.className = `py-2 rounded-xl border text-xs font-bold transition ${v === 'Panas' ? 'bg-brand-red text-white border-brand-red' : 'bg-slate-50 text-slate-700 border-slate-200'}`;
      bd.className = `py-2 rounded-xl border text-xs font-bold transition ${v === 'Dingin' ? 'bg-brand-red text-white border-brand-red' : 'bg-slate-50 text-slate-700 border-slate-200'}`;
    }
  }

  function stepModalQty(delta) {
    state.modalQty = Math.max(1, state.modalQty + delta);
    document.getElementById('modal-qty-val').textContent = state.modalQty;
  }

  function confirmModalAdd() {
    if (!state.modalItem) return;
    addToCart(state.modalItem.id, state.modalQty, state.modalVarian);
    document.getElementById('item-modal').hidden = true;
    const label = state.modalVarian ? `${state.modalItem.nama} (${state.modalVarian})` : state.modalItem.nama;
    showToast(`${state.modalQty}x ${label} ditambahkan.`);
  }

  function addToCart(id, qty = 1, varianOverride = null) {
    const prod = state.produk.find((p) => p.id === id);
    if (!prod || prod.stok === 'Habis') return;
    const hasVar = Number(prod.hargaDingin) > 0;
    const varian = hasVar ? (varianOverride || state.drinkPrefs[id] || 'Panas') : '';
    const harga = varian === 'Dingin' ? prod.hargaDingin : prod.harga;
    const displayName = varian ? `${prod.nama} (${varian})` : prod.nama;

    const exist = state.cart.find((c) => c.id === id && (c.varian || '') === varian);
    if (exist) exist.qty += qty;
    else state.cart.push({ id: prod.id, nama: displayName, varian, harga, qty, foto: prod.foto || '' });
    localStorage.setItem('bp_cart', JSON.stringify(state.cart));
    render();
  }

  function stepCartQty(id, delta, varianOverride = null) {
    const prod = state.produk.find((p) => p.id === id);
    if (!prod) return;
    const hasVar = Number(prod.hargaDingin) > 0;
    const varian = hasVar ? (varianOverride || state.drinkPrefs[id] || 'Panas') : '';
    const idx = state.cart.findIndex((c) => c.id === id && (c.varian || '') === varian);
    if (idx === -1) {
      if (delta > 0) addToCart(id, delta, varian);
      return;
    }
    state.cart[idx].qty += delta;
    if (state.cart[idx].qty <= 0) state.cart.splice(idx, 1);
    localStorage.setItem('bp_cart', JSON.stringify(state.cart));
    render();
  }

  function renderCheckoutItemsHtml() {
    const total = state.cart.reduce((s, c) => s + calcLineTotal(c), 0);
    return {
      itemsHtml: state.cart.map((c, i) => `
        <div class="flex items-center justify-between gap-2 text-xs">
          <div class="flex items-center gap-2 min-w-0 flex-1">
            <div class="inline-flex items-center gap-1 rounded-full bg-slate-100 px-1 py-0.5 shrink-0">
              <button type="button" onclick="App.stepCheckoutItem(${i}, -1)" class="w-5 h-5 rounded-full bg-white text-slate-700 border border-slate-200 flex items-center justify-center font-bold hover:bg-red-50 hover:text-brand-red">−</button>
              <span class="font-mono font-bold min-w-[16px] text-center tabular-nums">${c.qty}</span>
              <button type="button" onclick="App.stepCheckoutItem(${i}, 1)" class="w-5 h-5 rounded-full bg-brand-red text-white flex items-center justify-center font-bold hover:bg-light-primary">+</button>
            </div>
            <span class="truncate font-medium text-slate-800">${c.nama}</span>
          </div>
          <span class="font-mono-num font-semibold shrink-0">${fmtRp(calcLineTotal(c))}</span>
        </div>
      `).join(''),
      total
    };
  }

  function stepCheckoutItem(index, delta) {
    if (!state.cart[index]) return;
    state.cart[index].qty += delta;
    if (state.cart[index].qty <= 0) state.cart.splice(index, 1);
    localStorage.setItem('bp_cart', JSON.stringify(state.cart));
    render();
    if (state.cart.length === 0) {
      closeCheckoutModal();
      showToast('Keranjang dikosongkan.');
      return;
    }
    const itemsEl = document.getElementById('checkout-items-list');
    const totalEl = document.getElementById('checkout-total-val');
    if (itemsEl && totalEl) {
      const { itemsHtml, total } = renderCheckoutItemsHtml();
      itemsEl.innerHTML = itemsHtml;
      totalEl.textContent = fmtRp(total);
    }
  }

  function openCheckoutModal() {
    state.checkoutReqId = 'REQ-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
    state.isSubmittingOrder = false;
    const { itemsHtml, total } = renderCheckoutItemsHtml();
    const body = document.getElementById('checkout-body');
    body.innerHTML = `
      <div id="checkout-items-list" class="flex flex-col gap-2 border-b border-dashed border-slate-200 pb-3">
        ${itemsHtml}
      </div>
      <div class="flex items-center justify-between py-2">
        <span class="font-bold text-sm">Total Bayar</span>
        <span id="checkout-total-val" class="font-headline text-2xl font-bold text-brand-red">${fmtRp(total)}</span>
      </div>
      <div class="flex flex-col gap-3">
        <label class="flex flex-col gap-1">
          <span class="text-xs font-semibold">Nama Pemesan *</span>
          <input id="co-nama" type="text" placeholder="Contoh: Rina Kusuma" class="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-brand-red focus:outline-none" />
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-xs font-semibold">No. WhatsApp (Opsional — untuk kirim nota WA)</span>
          <input id="co-wa" type="tel" inputmode="tel" placeholder="081234567890 (boleh dikosongkan)" class="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-mono focus:border-brand-red focus:outline-none" />
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-xs font-semibold">Catatan (Opsional)</span>
          <input id="co-catatan" type="text" placeholder="Mis. Es sedikit" class="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-brand-red focus:outline-none" />
        </label>
        <div class="grid grid-cols-2 gap-2">
          <label class="border-2 border-sky-200 bg-sky-50/50 rounded-xl p-2.5 flex items-center gap-2 cursor-pointer text-xs font-bold text-sky-900">
            <input type="radio" name="co-tipe" value="Makan di Tempat" checked class="text-sky-600 focus:ring-sky-600" />
            <span>🍽 Makan di Tempat</span>
          </label>
          <label class="border-2 border-amber-200 bg-amber-50/50 rounded-xl p-2.5 flex items-center gap-2 cursor-pointer text-xs font-bold text-amber-900">
            <input type="radio" name="co-tipe" value="Bungkus" class="text-amber-600 focus:ring-amber-600" />
            <span>🛍 Bungkus / Take Away</span>
          </label>
        </div>
        <div class="grid grid-cols-3 gap-2 pt-1">
          <label class="border border-slate-200 rounded-xl p-2 flex items-center gap-1.5 cursor-pointer text-xs font-semibold">
            <input type="radio" name="co-metode" value="QRIS" checked class="text-brand-red focus:ring-brand-red" /> QRIS
          </label>
          <label class="border border-slate-200 rounded-xl p-2 flex items-center gap-1.5 cursor-pointer text-xs font-semibold">
            <input type="radio" name="co-metode" value="Transfer" class="text-brand-red focus:ring-brand-red" /> Transfer
          </label>
          <label class="border border-slate-200 rounded-xl p-2 flex items-center gap-1.5 cursor-pointer text-xs font-semibold">
            <input type="radio" name="co-metode" value="Cash" class="text-brand-red focus:ring-brand-red" /> Cash
          </label>
        </div>
        <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5">
          <label class="flex items-start gap-2 cursor-pointer text-[11px] text-slate-700 leading-snug">
            <input id="co-pdp-consent" type="checkbox" class="mt-0.5 rounded border-slate-300 text-brand-red focus:ring-brand-red" />
            <span>
              <strong>Persetujuan PDP:</strong> Saya setuju data pesanan (dan No. WA jika diisi) digunakan oleh <strong>${state.toko.nama}</strong> hanya untuk pemrosesan pesanan, nota digital, &amp; panggilan antrean.
              <button type="button" onclick="document.getElementById('co-pdp-detail').classList.toggle('hidden')" class="text-brand-red font-bold underline ml-1">Kebijakan PDP</button>
            </span>
          </label>
          <div id="co-pdp-detail" class="hidden text-[10px] text-slate-600 bg-white border border-slate-200 rounded-lg p-2.5 space-y-1">
            <div><strong>Perlindungan Data Pribadi (UU No. 27/2022):</strong></div>
            <div>• Nomor WhatsApp bersifat <strong>opsional</strong> (tidak wajib diisi).</div>
            <div>• Data tidak dibagikan ke pihak ketiga &amp; hanya dipakai untuk transaksi ini.</div>
            <div>• Anda berhak meminta penghapusan data kapan saja melalui kasir/WA toko.</div>
          </div>
        </div>
      </div>
      <button id="btn-submit-order" type="button" onclick="App.submitOrder()" class="w-full mt-4 rounded-full bg-brand-red text-white py-3 text-sm font-bold hover:bg-light-primary transition shadow-md">
        Bayar &amp; Dapatkan Nomor Antrian
      </button>
    `;
    document.getElementById('checkout-modal').hidden = false;
  }

  function closeCheckoutModal() {
    document.getElementById('checkout-modal').hidden = true;
  }

  function downloadQrisImage(antrian) {
    const canvas = document.querySelector('#qris-box canvas');
    const img = document.querySelector('#qris-box img');
    const dataUrl = canvas ? canvas.toDataURL('image/png') : (img ? img.src : '');
    if (!dataUrl) return showToast('Gambar QRIS belum siap.');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `QRIS-BazaarPro-${antrian || 'Order'}.png`;
    a.click();
    showToast('Gambar QRIS diunduh! Silakan upload di aplikasi e-wallet/m-banking Anda.');
  }

  async function submitOrder() {
    if (state.isSubmittingOrder) return;
    const nama = document.getElementById('co-nama').value.trim();
    const wa = document.getElementById('co-wa').value.trim();
    const catatan = document.getElementById('co-catatan').value.trim();
    const pdpConsent = Boolean(document.getElementById('co-pdp-consent')?.checked);
    const tipePesanan = document.querySelector('input[name="co-tipe"]:checked')?.value || 'Makan di Tempat';
    const metode = document.querySelector('input[name="co-metode"]:checked').value;

    if (!nama) return showToast('Nama pemesan wajib diisi.');
    if (wa && !/^(08|628)\d{7,13}$/.test(wa.replace(/[^\d]/g, ''))) {
      return showToast('Format nomor WhatsApp tidak valid (08... / 628..., atau kosongkan).');
    }
    if (!pdpConsent) {
      return showToast('Mohon centang Persetujuan PDP terlebih dahulu.');
    }

    state.isSubmittingOrder = true;
    const btn = document.getElementById('btn-submit-order');
    btn.disabled = true;
    btn.textContent = 'Mengirim pesanan...';

    try {
      const res = await window.BazaarAPI.post('createOrder', {
        data: { requestId: state.checkoutReqId, namaPemesan: nama, noWa: wa, pdpConsent: true, catatan, tipePesanan, metodeBayar: metode, items: state.cart }
      });
      if (!res.success) {
        state.isSubmittingOrder = false;
        btn.disabled = false;
        btn.textContent = 'Bayar & Dapatkan Nomor Antrian';
        return showToast(res.message || 'Gagal membuat pesanan.');
      }

      const order = res.data;
    state.activeOrder = order;
    localStorage.setItem('bp_active_order', JSON.stringify(order));
    state.cart = [];
    localStorage.removeItem('bp_cart');

    const dynQris = window.QRISHelper.toDynamic(state.toko.qrisStatis, order.total);
    const body = document.getElementById('checkout-body');
    body.innerHTML = `
      <div class="text-center py-2">
        <span class="inline-block px-3 py-0.5 rounded-full bg-red-50 text-brand-red font-label text-[10px] uppercase font-bold mb-1">LANGKAH 1: SELESAIKAN PEMBAYARAN</span>
        <div class="font-headline text-4xl font-bold text-brand-red tabular-nums my-1">ANTRIAN ${order.nomorAntrian}</div>
        <p class="text-xs text-slate-600 mb-3">Total Bayar: <strong class="font-mono text-slate-900 text-sm">${fmtRp(order.total)}</strong></p>
        ${order.metode === 'QRIS' ? `
          <div class="inline-block border border-slate-200 bg-slate-50 p-4 rounded-2xl w-full max-w-[260px]">
            <div class="font-label text-[11px] text-brand-red uppercase font-bold mb-2">SCAN BARCODE QRIS DINAMIS</div>
            <div id="qris-box" class="bg-white p-2.5 rounded-xl flex justify-center min-h-[200px] items-center"></div>
            <button type="button" onclick="App.downloadQrisImage('${order.nomorAntrian}')" class="mt-2.5 w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-slate-900 text-white py-2 text-xs font-bold hover:bg-slate-800 transition">
              <span class="material-symbols-outlined text-[16px]">download</span>
              <span>Unduh Gambar QRIS</span>
            </button>
            ${!state.toko.qrisStatis ? `<div class="mt-2 text-[11px] text-slate-600">Alternatif Transfer:<br/><strong class="font-mono">${state.toko.rekening || 'Hubungi Kasir'}</strong></div>` : ''}
          </div>
        ` : order.metode === 'Cash' ? `
          <div class="border border-slate-200 bg-amber-50 p-4 text-left rounded-2xl">
            <div class="font-label text-[11px] text-amber-800 uppercase font-bold">BAYAR CASH / TUNAI DI KASIR</div>
            <div class="text-xs text-slate-700 mt-1">Sebutkan nomor antrian <strong>${order.nomorAntrian}</strong> dan bayar tunai sebesar <strong>${fmtRp(order.total)}</strong> langsung ke kasir.</div>
          </div>
        ` : `
          <div class="border border-slate-200 bg-slate-50 p-4 text-left rounded-2xl">
            <div class="font-label text-[11px] text-brand-red uppercase font-bold">TRANSFER BANK KE:</div>
            <div class="font-mono text-sm font-bold text-slate-900 mt-1">${state.toko.rekening || 'Hubungi Kasir'}</div>
            <div class="text-[11px] text-slate-500 mt-1">Tunjukkan bukti transfer ke kasir untuk konfirmasi lunas.</div>
          </div>
        `}
        <div class="flex flex-col gap-2 mt-4">
          <button type="button" onclick="App.closeCheckoutModal(); App.navigate('nota');" class="w-full rounded-full bg-brand-red text-white py-3 text-sm font-bold hover:bg-light-primary transition shadow-md">
            Sudah Bayar — Lihat Nota Digital &amp; Status
          </button>
          ${order.metode !== 'Cash' ? `
            <a href="https://wa.me/6281364106313?text=${encodeURIComponent(`Halo kasir, saya sudah bayar pesanan ${order.nomorAntrian} (${fmtRp(order.total)} - ${order.metode}) atas nama ${nama}. Ini bukti bayarnya:`)}" target="_blank" class="w-full inline-flex items-center justify-center gap-1.5 rounded-full border border-green-600 text-green-700 py-2.5 text-xs font-bold hover:bg-green-50 transition">
              <span class="material-symbols-outlined text-[16px]">chat</span>
              <span>Kirim Bukti Bayar ke WA Kasir</span>
            </a>
          ` : ''}
          <button type="button" onclick="App.closeCheckoutModal(); App.render();" class="w-full rounded-full border border-slate-200 py-2.5 text-xs font-semibold text-slate-600">
            Kembali ke Menu
          </button>
        </div>
      </div>
    `;
    document.getElementById('checkout-modal').hidden = false;
    if (order.metode === 'QRIS') {
      window.QRISHelper.renderQR(document.getElementById('qris-box'), dynQris || state.toko.qrisStatis, 195);
    }
    state.isSubmittingOrder = false;
    } catch (err) {
      state.isSubmittingOrder = false;
      btn.disabled = false;
      btn.textContent = 'Bayar & Dapatkan Nomor Antrian';
      showToast('Gagal terhubung: ' + err.message);
    }
  }

  // ---------------- 2. NOTA DIGITAL (KHUSUS STATUS PESANAN & NOTA PELANGGAN) ----------------
  async function renderNotaDigital(idOrder, sig) {
    state.view = 'nota';
    const root = document.getElementById('app-root');
    const buyerLocked = isBuyerOnly();
    const isStaffHub = !buyerLocked && Boolean(state.token);
    const notaHeader = (storeName = state.toko.nama || 'BAZAAR PRO') => `
      <header class="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 py-3">
        <div class="max-w-md mx-auto flex items-center justify-between gap-2">
          ${isStaffHub ? `
            <button type="button" onclick="App.navigate('kasir')" class="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100">
              <span class="material-symbols-outlined text-[16px]">arrow_back</span>
              <span>Kasir</span>
            </button>
          ` : `
            <button type="button" onclick="App.goBuyerMenu()" class="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100">
              <span class="material-symbols-outlined text-[16px]">storefront</span>
              <span>Menu</span>
            </button>
          `}
          <span class="font-headline text-lg font-bold text-slate-900 uppercase tracking-tight">STATUS PESANAN</span>
          <span class="rounded-full bg-red-50 text-brand-red px-3 py-1 font-label text-[10px] font-bold uppercase">${storeName}</span>
        </div>
      </header>
    `;

    root.innerHTML = `<div class="min-h-screen bg-slate-50">${notaHeader()}<div class="max-w-md mx-auto p-8 text-center text-sm text-slate-500">Memuat Status &amp; Nota Digital...</div></div>`;
    const res = await window.BazaarAPI.get('nota', { id: idOrder, sig });
    if (!res.success || !res.data) {
      root.innerHTML = `<div class="min-h-screen bg-slate-50">${notaHeader()}<div class="max-w-md mx-auto p-8 text-center text-brand-red font-semibold">${res.message || 'Nota tidak ditemukan.'}</div></div>`;
      return;
    }
    const o = res.data;
    const lunas = o.statusBayar === 'Lunas';
    const siap = o.statusPesanan === 'Siap' || o.statusPesanan === 'Selesai';
    const totalQty = (o.items || []).reduce((s, it) => s + (Number(it.qty) || 1), 0);
    window.__ACTIVE_NOTA = o;

    root.innerHTML = `
      <div class="min-h-screen flex flex-col bg-slate-50 pb-16">
        ${notaHeader(o.toko.nama)}
        <main class="max-w-md w-full mx-auto px-4 py-6 flex flex-col gap-4 page-enter">
          <section class="bg-gradient-to-br from-brand-red to-light-primary text-white rounded-2xl p-6 shadow-lg flex flex-col gap-4">
            <div class="flex items-center justify-between gap-2">
              <span class="font-label text-xs uppercase opacity-90">NOMOR ANTRIAN ANDA</span>
              <span class="inline-flex items-center gap-1 rounded-full bg-white text-green-700 px-3 py-0.5 font-label text-[11px] uppercase font-bold">
                <span class="material-symbols-outlined text-[14px]">verified</span>
                ${lunas ? 'LUNAS' : 'MENUNGGU'} • ${o.metode}
              </span>
            </div>

            <div class="flex items-center justify-between gap-2 border-y border-white/20 py-3">
              <span class="font-headline text-4xl font-bold tabular-nums">${o.nomorAntrian}</span>
              <div class="text-right">
                <span class="block font-headline text-2xl font-bold uppercase">${siap ? 'SIAP DIAMBIL' : 'SEDANG DISIAPKAN'}</span>
                <span class="text-xs opacity-90">${siap ? 'Silakan menuju ke kasir' : 'Estimasi 3 menit lagi'}</span>
              </div>
            </div>

            <div class="grid grid-cols-3 gap-1.5">
              <div class="flex flex-col gap-1"><div class="h-1.5 rounded-full bg-white"></div><span class="font-label text-[10px] uppercase text-center">Diterima</span></div>
              <div class="flex flex-col gap-1"><div class="h-1.5 rounded-full ${lunas ? 'bg-white' : 'bg-white/30'}"></div><span class="font-label text-[10px] uppercase text-center">Disiapkan</span></div>
              <div class="flex flex-col gap-1"><div class="h-1.5 rounded-full ${siap ? 'bg-white' : 'bg-white/30'}"></div><span class="font-label text-[10px] uppercase text-center">Siap Diambil</span></div>
            </div>

            <button type="button" onclick="App.refreshNota('${o.idOrder}', '${o.sig || ''}')" class="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-white text-brand-red py-2.5 text-xs font-bold hover:bg-red-50 transition shadow-sm">
              <span class="material-symbols-outlined text-[18px]">refresh</span>
              <span>Cek Status Antrian</span>
            </button>
          </section>

          <section class="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col gap-4">
            <div class="flex items-start justify-between border-b border-dashed border-slate-200 pb-3">
              <div>
                <h1 class="font-headline text-2xl font-bold text-slate-900 uppercase">${o.toko.nama}</h1>
                <p class="text-xs text-slate-500">${o.toko.alamat || ''}</p>
              </div>
              <div class="text-right">
                <span class="block font-mono text-sm font-bold text-brand-red">#${o.idOrder}</span>
                <span class="font-label text-[11px] text-slate-500">${fmtWaktu(o.waktu)}</span>
              </div>
            </div>

            <div class="flex items-center justify-between rounded-xl bg-slate-50 border border-slate-100 px-3 py-2">
              <div>
                <span class="block font-label text-[10px] text-slate-500 uppercase">PEMESAN</span>
                <span class="font-bold text-sm text-slate-900">${o.namaPemesan}</span>
              </div>
              <div class="text-right">
                <span class="inline-block rounded-full px-2.5 py-0.5 font-label text-[10px] uppercase font-bold ${o.tipePesanan === 'Bungkus' ? 'bg-amber-500 text-white' : 'bg-sky-600 text-white'}">${o.tipePesanan === 'Bungkus' ? '🛍 Bungkus' : '🍽 Makan di Tempat'}</span>
                <span class="block font-mono text-[11px] text-slate-600 mt-0.5">${o.noWa}</span>
              </div>
            </div>

            <div class="flex flex-col gap-2.5 border-b border-dashed border-slate-200 pb-4">
              ${(o.items || []).map((it, i) => `
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2.5">
                    <img src="${it.foto || `./images/order/image_${(i % 6) + 1}.png`}" alt="${it.nama}" class="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0" />
                    <div>
                      <p class="text-sm font-semibold text-slate-900">${it.qty}x ${it.nama}</p>
                      <p class="text-xs text-slate-500">${fmtRp(it.harga)} / porsi</p>
                    </div>
                  </div>
                  <span class="font-mono text-sm font-semibold">${fmtRp(calcLineTotal(it))}</span>
                </div>
              `).join('')}
            </div>

            <div class="flex items-center justify-between">
              <span class="font-bold text-sm">Total Bayar (${totalQty} Item)</span>
              <span class="font-headline text-2xl font-bold text-brand-red">${fmtRp(o.total)}</span>
            </div>

            <div class="flex flex-col items-center gap-2 pt-2 text-center">
              <div id="nota-qr-box" class="p-2.5 rounded-xl border border-slate-200 bg-white"></div>
              <p class="text-xs text-slate-500">Tunjukkan nota &amp; QR ini ke kasir saat nomor <span class="font-mono font-bold text-slate-900">${o.nomorAntrian}</span> dipanggil.</p>
            </div>
          </section>

          <div class="flex items-center gap-2">
            <button type="button" onclick="PrinterHelper.openWhatsAppNota(window.__ACTIVE_NOTA, window.__ACTIVE_NOTA.toko)" class="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-brand-red text-white py-3 text-xs font-bold hover:bg-light-primary transition shadow-md">
              <span class="material-symbols-outlined text-[18px]">share</span>
              <span>Bagikan Nota WA</span>
            </button>
            <button type="button" onclick="PrinterHelper.printBrowserThermal(window.__ACTIVE_NOTA, window.__ACTIVE_NOTA.toko)" class="inline-flex items-center justify-center gap-1.5 rounded-full bg-white border border-slate-200 px-5 py-3 text-xs font-bold text-slate-700 hover:bg-slate-50">
              <span class="material-symbols-outlined text-[18px]">print</span>
              <span>PDF</span>
            </button>
          </div>
        </main>
      </div>
    `;
    window.QRISHelper.renderQR(document.getElementById('nota-qr-box'), window.PrinterHelper.getNotaLink(o), 112);
    renderDemoFooter();
  }

  function refreshNota(idOrder, sig) {
    return renderNotaDigital(idOrder, sig);
  }

  // ---------------- 3. KASIR & ANTRIAN (RESET HARIAN OTOMATIS + 1 LAYAR SEMUA AKTIF) ----------------
  function renderKasirView(root) {
    const todayKey = new Date().toLocaleDateString('en-CA');
    const pesananHariIni = state.pesanan.filter((p) => {
      if (!p.waktu) return false;
      return new Date(p.waktu).toLocaleDateString('en-CA') === todayKey;
    });

    const menunggu = pesananHariIni.filter((p) => p.statusBayar === 'Menunggu');
    const diproses = pesananHariIni.filter((p) => p.statusBayar === 'Lunas' && p.statusPesanan === 'Diproses');
    const siap = pesananHariIni.filter((p) => p.statusPesanan === 'Siap');
    const selesai = pesananHariIni.filter((p) => p.statusPesanan === 'Selesai');
    const aktif = pesananHariIni.filter((p) => p.statusPesanan !== 'Selesai' && p.statusPesanan !== 'Batal');
    const list = { aktif, menunggu, diproses, siap, selesai }[state.kasirTab] || aktif;
    const lunasAll = pesananHariIni.filter((p) => p.statusBayar === 'Lunas');
    const omzet = lunasAll.reduce((s, p) => s + (Number(p.total) || 0), 0);
    const activeQ = state.activeQueueCall && new Date(state.activeQueueCall.waktu || 0).toLocaleDateString('en-CA') === todayKey
      ? state.activeQueueCall
      : (pesananHariIni[0] || { nomorAntrian: 'A-000', namaPemesan: 'SIAP MELAYANI', items: [], metode: '-', statusBayar: '-' });

    const tabs = [
      { id: 'aktif', icon: 'bolt', label: 'Semua Aktif', count: aktif.length },
      { id: 'menunggu', icon: 'schedule', label: 'Menunggu', count: menunggu.length },
      { id: 'diproses', icon: 'skillet', label: 'Diproses', count: diproses.length },
      { id: 'siap', icon: 'check_circle', label: 'Siap', count: siap.length },
      { id: 'selesai', icon: 'task_alt', label: 'Selesai', count: selesai.length }
    ];

    root.innerHTML = `
      <div class="min-h-screen flex flex-col bg-slate-50">
        ${renderHubHeader()}
        <main class="max-w-6xl w-full mx-auto px-4 py-6 pb-20 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start flex-1 page-enter">
          <div class="lg:col-span-8 flex flex-col gap-4">
            <section class="flex flex-wrap items-center justify-between gap-2 bg-white rounded-2xl border border-slate-200 p-2.5 shadow-xs">
              <div class="flex flex-wrap items-center gap-1.5">
                ${tabs.map((t) => {
                  const act = state.kasirTab === t.id;
                  return `
                    <button type="button" onclick="App.setKasirTab('${t.id}')" class="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${act ? 'bg-brand-red text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">
                      <span class="material-symbols-outlined text-[16px]">${t.icon}</span>
                      <span>${t.label}</span>
                      <span class="font-mono rounded-full px-2 py-0.5 text-[10px] ${act ? 'bg-white text-brand-red' : 'bg-white text-slate-700'}">${t.count}</span>
                    </button>
                  `;
                }).join('')}
              </div>
              <div class="flex items-center gap-1.5">
                <button type="button" onclick="App.toggleAutoPrint()" class="inline-flex items-center gap-1 rounded-full px-3 py-2 text-xs font-bold border transition ${state.autoPrint ? 'bg-green-700 text-white border-green-700' : 'bg-slate-100 text-slate-600 border-slate-200'}">
                  <span class="material-symbols-outlined text-[15px]">print</span>
                  <span>Auto-Print: ${state.autoPrint ? 'ON' : 'OFF'}</span>
                </button>
                <button type="button" onclick="App.openManualOrderModal()" class="inline-flex items-center gap-1 rounded-full bg-red-50 text-brand-red border border-red-200 px-3.5 py-2 text-xs font-bold hover:bg-brand-red hover:text-white transition">
                  <span class="material-symbols-outlined text-[16px]">add_circle</span>
                  <span>Pesanan Tambahan</span>
                </button>
              </div>
            </section>

            <section class="grid grid-cols-1 md:grid-cols-2 gap-4">
              ${list.length === 0 ? `<div class="md:col-span-2 bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">Belum ada pesanan pada tab ini.</div>` : list.map((o) => {
                const isBungkus = o.tipePesanan === 'Bungkus';
                const cardStyle = isBungkus ? 'bg-amber-50/70 border-2 border-amber-400' : 'bg-white border-2 border-sky-300';
                const tipeBadge = isBungkus
                  ? '<span class="rounded-full px-2.5 py-0.5 font-label text-[10px] uppercase font-bold bg-amber-500 text-white">🛍 BUNGKUS</span>'
                  : '<span class="rounded-full px-2.5 py-0.5 font-label text-[10px] uppercase font-bold bg-sky-600 text-white">🍽 MAKAN</span>';
                return `
                <article class="${cardStyle} rounded-2xl p-4 shadow-xs hover:shadow-md transition flex flex-col justify-between gap-3">
                  <div>
                    <div class="flex items-start justify-between gap-2 border-b border-dashed border-slate-300/80 pb-2">
                      <div>
                        <span class="font-mono font-bold text-sm text-brand-red bg-white px-2 py-0.5 rounded-lg border border-red-200">${o.nomorAntrian}</span>
                        <span class="ml-1.5 font-bold text-sm text-slate-900">${o.namaPemesan}</span>
                      </div>
                      <div class="flex flex-wrap items-center justify-end gap-1">
                        ${tipeBadge}
                        <span class="rounded-full px-2 py-0.5 font-label text-[10px] uppercase font-bold ${o.statusBayar === 'Lunas' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}">${o.statusBayar}</span>
                        <span class="rounded-full px-2 py-0.5 font-label text-[10px] uppercase font-bold ${o.statusPesanan === 'Siap' ? 'bg-red-100 text-brand-red' : o.statusPesanan === 'Selesai' ? 'bg-slate-100 text-slate-600' : 'bg-blue-50 text-blue-700'}">${o.statusPesanan}</span>
                      </div>
                    </div>
                    <div class="font-mono text-[11px] text-slate-600 mt-1">${fmtWaktu(o.waktu)} • ${o.noWa} • ${o.metode}</div>
                    <div class="mt-2.5 space-y-1 text-xs">
                      ${(o.items || []).map((it) => `<div class="flex justify-between"><span>${it.qty}x ${it.nama}</span><span class="font-mono">${fmtRp(calcLineTotal(it))}</span></div>`).join('')}
                    </div>
                  </div>
                  <div>
                    <div class="flex justify-between font-bold text-sm border-t border-slate-200/80 pt-2 mb-3">
                      <span>Total</span>
                      <span class="font-mono text-brand-red">${fmtRp(o.total)}</span>
                    </div>
                    <div class="flex flex-wrap gap-1.5">
                      ${o.statusBayar !== 'Lunas' ? `<button type="button" onclick="App.confirmPay('${o.idOrder}')" class="rounded-full bg-green-700 text-white px-3 py-1 text-[11px] font-bold hover:bg-green-800 transition">✓ Lunas</button>` : ''}
                      ${o.statusPesanan === 'Diproses' ? `<button type="button" onclick="App.siapDanPanggil('${o.idOrder}', '${o.nomorAntrian}', '${o.namaPemesan.replace(/'/g, '')}')" class="rounded-full bg-brand-red text-white px-3 py-1 text-[11px] font-bold">Siap &amp; Panggil</button>` : o.statusPesanan === 'Siap' ? `<button type="button" onclick="App.setOrderStatus('${o.idOrder}', 'Selesai')" class="rounded-full bg-slate-900 text-white px-3 py-1 text-[11px] font-bold">✓ Selesai</button>` : ''}
                      <button type="button" onclick="App.callQueue('${o.nomorAntrian}', '${o.namaPemesan.replace(/'/g, '')}')" class="rounded-full border border-brand-red bg-white text-brand-red px-3 py-1 text-[11px] font-bold hover:bg-red-50">Panggil</button>
                      <button type="button" onclick="App.printOrder('${o.idOrder}', 'browser')" class="rounded-full border border-slate-300 bg-white px-3 py-1 text-[11px] font-semibold hover:bg-slate-50">Struk</button>
                      <button type="button" onclick="App.sendWaNota('${o.idOrder}')" class="rounded-full border border-green-600 bg-white text-green-700 px-3 py-1 text-[11px] font-bold hover:bg-green-50">${o.statusNotaWa === 'Terkirim' ? '✓ WA' : 'WA Nota'}</button>
                    </div>
                  </div>
                </article>
              `; }).join('')}
            </section>
          </div>

          <aside class="lg:col-span-4 flex flex-col gap-4 lg:sticky lg:top-20">
            <section class="bg-gradient-to-br from-brand-red to-light-primary text-white rounded-2xl p-6 shadow-lg flex flex-col gap-4">
              <div class="flex items-center justify-between">
                <span class="inline-flex items-center gap-1 rounded-full bg-black/20 px-3 py-1 font-label text-[11px] uppercase">
                  <span class="material-symbols-outlined text-[14px]">volume_up</span> ANTRIAN AKTIF
                </span>
                <span class="font-label text-[11px] uppercase opacity-90 border border-dashed border-white/50 px-2 py-0.5 rounded">BOOTH C-02</span>
              </div>
              <div class="flex items-baseline justify-between border-y border-white/20 py-4">
                <div>
                  <span class="block font-label text-[11px] uppercase opacity-80">NOMOR DIPANGGIL</span>
                  <span class="block font-headline text-5xl font-bold tabular-nums">${activeQ.nomorAntrian}</span>
                </div>
                <div class="text-right">
                  <h1 class="font-headline text-2xl font-bold uppercase">${activeQ.namaPemesan}</h1>
                  <span class="text-xs opacity-90">${(activeQ.items || []).length} Item • ${activeQ.statusBayar}</span>
                </div>
              </div>
              <button type="button" onclick="App.callQueue('${activeQ.nomorAntrian}', '${String(activeQ.namaPemesan).replace(/'/g, '')}')" class="w-full inline-flex items-center justify-center gap-2 rounded-full bg-white text-brand-red py-3 text-sm font-bold hover:bg-red-50 transition shadow-sm">
                <span class="material-symbols-outlined text-[18px]">campaign</span>
                <span>Panggil Ulang Suara</span>
              </button>
            </section>

            <section class="grid grid-cols-2 gap-3">
              <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
                <span class="font-label text-[11px] text-slate-500 uppercase">OMZET SHIFT</span>
                <div class="font-headline text-2xl font-bold text-brand-red mt-1">${fmtRp(omzet)}</div>
                <span class="text-xs text-green-700 font-semibold">${lunasAll.length} order lunas</span>
              </div>
              <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
                <span class="font-label text-[11px] text-slate-500 uppercase">TRANSAKSI HARI INI</span>
                <div class="font-headline text-2xl font-bold text-slate-900 mt-1">${pesananHariIni.length} Order</div>
                <span class="text-xs text-slate-500">Reset otomatis tiap hari</span>
              </div>
            </section>
          </aside>
        </main>

        <!-- Modal Pesanan Tambahan / Input Kasir Langsung -->
        <div id="manual-order-modal" hidden class="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 md:p-4">
          <div class="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white rounded-t-3xl md:rounded-2xl p-5 shadow-2xl flex flex-col gap-4 animate-slide-up">
            <div class="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span class="font-label text-[11px] text-brand-red uppercase">INPUT LANGSUNG KASIR</span>
                <h2 class="font-headline text-2xl font-bold text-slate-900 uppercase">PESANAN TAMBAHAN / WALK-IN</h2>
              </div>
              <button type="button" onclick="document.getElementById('manual-order-modal').hidden = true" class="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center">
                <span class="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <div id="manual-order-body"></div>
          </div>
        </div>
      </div>
    `;
    startKasirAutoPoll();
  }

  function toggleAutoPrint() {
    state.autoPrint = !state.autoPrint;
    if (state.autoPrint) {
      state.autoPrintEnabledAt = Date.now();
      // Tandai seluruh order saat ini agar tidak ikut tercetak saat Auto-Print baru diaktifkan
      const printed = JSON.parse(localStorage.getItem('bp_printed_ids') || '[]');
      state.pesanan.forEach((p) => { if (!printed.includes(p.idOrder)) printed.push(p.idOrder); });
      localStorage.setItem('bp_printed_ids', JSON.stringify(printed.slice(-300)));
      showToast('Auto-Print Kasir AKTIF untuk pesanan baru di sesi ini.');
    } else {
      state.autoPrintEnabledAt = 0;
      showToast('Auto-Print Kasir dimatikan.');
    }
    render();
  }

  function startKasirAutoPoll() {
    if (state.autoRefreshTimer) clearInterval(state.autoRefreshTimer);
    if (state.view !== 'kasir') return;
    state.autoRefreshTimer = setInterval(async () => {
      if (checkMidnightLogout()) {
        clearInterval(state.autoRefreshTimer);
        return;
      }
      if (state.view !== 'kasir' || !state.token) {
        clearInterval(state.autoRefreshTimer);
        return;
      }
      // Jangan me-refresh DOM saat kasir sedang mengisi Pesanan Tambahan
      const manModal = document.getElementById('manual-order-modal');
      if (manModal && !manModal.hidden) return;

      await loadDashboard();
      const manModalAfter = document.getElementById('manual-order-modal');
      if (manModalAfter && !manModalAfter.hidden) return;

      if (state.autoPrint && state.pesanan.length > 0) {
        const printed = JSON.parse(localStorage.getItem('bp_printed_ids') || '[]');
        const newOrders = state.pesanan.filter((p) => {
          if (printed.includes(p.idOrder)) return false;
          if (String(p.idOrder).startsWith('ORD-DEMO-')) return false;
          if (p.statusPesanan === 'Selesai' || p.statusPesanan === 'Batal') return false;
          const orderMs = p.waktu ? new Date(p.waktu).getTime() : 0;
          return !state.autoPrintEnabledAt || orderMs >= (state.autoPrintEnabledAt - 15000);
        });
        if (newOrders.length > 0) {
          newOrders.forEach((o) => printed.push(o.idOrder));
          localStorage.setItem('bp_printed_ids', JSON.stringify(printed.slice(-300)));
          showToast(`Pesanan baru ${newOrders[0].nomorAntrian} masuk! Mencetak struk...`);
          window.PrinterHelper.printBrowserThermal(newOrders[0], state.toko);
        }
      }
      if (state.view === 'kasir') renderKasirView(document.getElementById('app-root'));
    }, 10000);
  }

  function openManualOrderModal() {
    state.manualCart = {};
    state.manualCashReceived = 0;
    state.manualDraft = null;
    renderManualOrderModalBody();
    document.getElementById('manual-order-modal').hidden = false;
  }

  function getManualTotal() {
    return state.produk.reduce((s, p) => {
      const q = state.manualCart[p.id] || 0;
      return s + (q > 0 ? calcLineTotal({ id: p.id, nama: p.nama, harga: p.harga, qty: q }) : 0);
    }, 0);
  }

  function stepManualQty(id, delta) {
    const cur = state.manualCart[id] || 0;
    const next = Math.max(0, cur + delta);
    if (next === 0) delete state.manualCart[id];
    else state.manualCart[id] = next;

    // Update hanya angka qty & total di tempat agar posisi scroll TIDAK melompat ke atas
    const qtyEl = document.getElementById('man-qty-' + id);
    if (qtyEl) qtyEl.textContent = next;
    const totEl = document.getElementById('man-total-display');
    if (totEl) totEl.textContent = fmtRp(getManualTotal());
    updateManualCashCalc();
  }

  function setManualCashPreset(amount) {
    const total = getManualTotal();
    const val = amount === 'pas' ? total : Number(amount) || 0;
    state.manualCashReceived = val;
    const inp = document.getElementById('man-cash-input');
    if (inp) inp.value = val > 0 ? val : '';
    updateManualCashCalc();
  }

  function toggleManualCashBox() {
    const metode = document.querySelector('input[name="man-metode"]:checked')?.value;
    const box = document.getElementById('man-cash-box');
    const qrisInfo = document.getElementById('man-qris-info');
    const tfInfo = document.getElementById('man-transfer-info');
    const btn = document.getElementById('btn-submit-manual');
    if (box) box.hidden = metode !== 'Cash';
    if (qrisInfo) qrisInfo.hidden = metode !== 'QRIS';
    if (tfInfo) tfInfo.hidden = metode !== 'Transfer';
    if (btn) btn.textContent = metode === 'QRIS' ? 'Tampilkan QRIS Dinamis' : 'Simpan Lunas & Cetak';
    updateManualCashCalc();
  }

  function updateManualCashCalc() {
    const total = getManualTotal();
    const inp = document.getElementById('man-cash-input');
    const paid = inp ? (Number(inp.value) || 0) : (state.manualCashReceived || 0);
    state.manualCashReceived = paid;
    const out = document.getElementById('man-kembalian-text');
    if (!out) return;
    if (paid <= 0) {
      out.textContent = 'Pilih pecahan atau isi nominal uang diterima';
      out.className = 'text-xs text-slate-500 font-medium';
    } else if (paid >= total) {
      out.textContent = 'Kembalian: ' + fmtRp(paid - total);
      out.className = 'text-sm font-bold text-green-700 font-mono';
    } else {
      out.textContent = 'Kurang: ' + fmtRp(total - paid);
      out.className = 'text-sm font-bold text-brand-red font-mono';
    }
  }

  function renderManualOrderModalBody() {
    const body = document.getElementById('manual-order-body');
    if (!body) return;
    const total = getManualTotal();
    body.innerHTML = `
      <div id="manual-menu-list" class="max-h-52 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl px-3">
        ${state.produk.filter((p) => p.stok !== 'Habis').map((p) => `
          <div class="py-2 flex items-center justify-between gap-2 text-xs">
            <div>
              <div class="font-bold text-slate-900">${p.nama}</div>
              <div class="font-mono text-brand-red">${fmtRp(p.harga)}</div>
            </div>
            <div class="flex items-center gap-2">
              <button type="button" onclick="App.stepManualQty('${p.id}', -1)" class="w-7 h-7 rounded-full border border-slate-200 font-bold hover:bg-slate-50">-</button>
              <span id="man-qty-${p.id}" class="font-mono font-bold w-5 text-center">${state.manualCart[p.id] || 0}</span>
              <button type="button" onclick="App.stepManualQty('${p.id}', 1)" class="w-7 h-7 rounded-full bg-brand-red text-white font-bold hover:bg-light-primary">+</button>
            </div>
          </div>
        `).join('')}
      </div>
      <div class="grid grid-cols-2 gap-2 mt-3">
        <input id="man-nama" type="text" value="Pelanggan Kasir" placeholder="Nama / No. Meja" class="rounded-xl border border-slate-200 px-3 py-2 text-xs" />
        <input id="man-wa" type="tel" placeholder="No. WA (opsional)" class="rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono" />
      </div>
      <div class="grid grid-cols-2 gap-2 mt-2">
        <label class="border-2 border-sky-200 bg-sky-50/50 rounded-xl p-2 flex items-center gap-1.5 text-xs font-bold text-sky-900 cursor-pointer"><input type="radio" name="man-tipe" value="Makan di Tempat" checked /> 🍽 Makan di Tempat</label>
        <label class="border-2 border-amber-200 bg-amber-50/50 rounded-xl p-2 flex items-center gap-1.5 text-xs font-bold text-amber-900 cursor-pointer"><input type="radio" name="man-tipe" value="Bungkus" /> 🛍 Bungkus</label>
      </div>
      <div class="grid grid-cols-3 gap-2 mt-2">
        <label class="border border-slate-200 rounded-xl p-2 flex items-center gap-1.5 text-xs font-semibold cursor-pointer"><input type="radio" name="man-metode" value="Cash" checked onchange="App.toggleManualCashBox()" /> Cash</label>
        <label class="border border-slate-200 rounded-xl p-2 flex items-center gap-1.5 text-xs font-semibold cursor-pointer"><input type="radio" name="man-metode" value="QRIS" onchange="App.toggleManualCashBox()" /> QRIS</label>
        <label class="border border-slate-200 rounded-xl p-2 flex items-center gap-1.5 text-xs font-semibold cursor-pointer"><input type="radio" name="man-metode" value="Transfer" onchange="App.toggleManualCashBox()" /> Transfer</label>
      </div>

      <!-- Kalkulator Cash & Pecahan Cepat -->
      <div id="man-cash-box" class="mt-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] font-bold text-slate-700 uppercase">Uang Diterima (Cash)</span>
          <div class="flex flex-wrap gap-1">
            <button type="button" onclick="App.setManualCashPreset('pas')" class="px-2.5 py-1 rounded-full bg-white border border-slate-300 text-[11px] font-bold hover:border-brand-red">Uang Pas</button>
            <button type="button" onclick="App.setManualCashPreset(20000)" class="px-2.5 py-1 rounded-full bg-white border border-slate-300 text-[11px] font-bold hover:border-brand-red">20rb</button>
            <button type="button" onclick="App.setManualCashPreset(50000)" class="px-2.5 py-1 rounded-full bg-white border border-slate-300 text-[11px] font-bold hover:border-brand-red">50rb</button>
            <button type="button" onclick="App.setManualCashPreset(100000)" class="px-2.5 py-1 rounded-full bg-white border border-slate-300 text-[11px] font-bold hover:border-brand-red">100rb</button>
          </div>
        </div>
        <input id="man-cash-input" type="number" inputmode="numeric" placeholder="Atau ketik nominal uang diterima..." oninput="App.updateManualCashCalc()" class="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-mono" />
        <div id="man-kembalian-text" class="text-xs text-slate-500 font-medium">Pilih pecahan atau isi nominal uang diterima</div>
      </div>

      <div id="man-qris-info" hidden class="mt-2.5 bg-red-50 border border-red-200 rounded-xl p-3 text-xs text-brand-red font-medium">
        Barcode <strong>QRIS Dinamis</strong> sesuai nominal total akan langsung ditampilkan di layar agar pelanggan bisa scan di kasir.
      </div>

      <div id="man-transfer-info" hidden class="mt-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-700">
        Transfer ke: <strong class="font-mono text-slate-900">${state.settings?.Info_Rekening || state.toko?.rekening || 'Hubungi Kasir'}</strong>
      </div>

      <label class="mt-2.5 flex items-center gap-2 bg-green-50 border border-green-200 rounded-xl px-3 py-2 text-xs font-semibold text-green-900 cursor-pointer">
        <input id="man-direct-done" type="checkbox" checked class="rounded text-green-700 focus:ring-green-700" />
        <span>Langsung Selesai (Ambil langsung — tidak masuk daftar antrian)</span>
      </label>

      <div class="flex items-center justify-between mt-3 pt-3 border-t border-slate-100">
        <div>
          <span class="text-[11px] text-slate-500 block">Total Tambahan</span>
          <span id="man-total-display" class="font-headline text-2xl font-bold text-brand-red">${fmtRp(total)}</span>
        </div>
        <button id="btn-submit-manual" type="button" onclick="App.submitManualOrder()" class="rounded-full bg-brand-red text-white px-5 py-2.5 text-xs font-bold hover:bg-light-primary transition shadow-md">
          Simpan Lunas &amp; Cetak
        </button>
      </div>
    `;
  }

  function backToManualForm() {
    const d = state.manualDraft || {};
    renderManualOrderModalBody();
    if (d.nama && document.getElementById('man-nama')) document.getElementById('man-nama').value = d.nama;
    if (d.wa && document.getElementById('man-wa')) document.getElementById('man-wa').value = d.wa;
    if (d.tipePesanan) {
      const r = document.querySelector(`input[name="man-tipe"][value="${d.tipePesanan}"]`);
      if (r) r.checked = true;
    }
    const q = document.querySelector('input[name="man-metode"][value="QRIS"]');
    if (q) q.checked = true;
    if (document.getElementById('man-direct-done')) document.getElementById('man-direct-done').checked = Boolean(d.isCompleted);
    toggleManualCashBox();
  }

  function showManualQrisStep(draft) {
    state.manualDraft = draft;
    const qrisRaw = state.settings?.String_QRIS_Statis || state.toko?.qrisStatis || '';
    const rekening = state.settings?.Info_Rekening || state.toko?.rekening || 'Hubungi Kasir';
    const dynQris = window.QRISHelper.toDynamic(qrisRaw, draft.total);
    const body = document.getElementById('manual-order-body');
    if (!body) return;

    body.innerHTML = `
      <div class="text-center space-y-3 py-1">
        <span class="inline-block px-3 py-0.5 rounded-full bg-red-50 text-brand-red font-label text-[10px] uppercase font-bold">PEMBAYARAN QRIS DINAMIS</span>
        <div>
          <div class="text-xs text-slate-600">${draft.nama} • <strong>${draft.tipePesanan}</strong></div>
          <div class="font-headline text-3xl font-bold text-brand-red tabular-nums mt-0.5">${fmtRp(draft.total)}</div>
        </div>
        ${qrisRaw ? `
          <div class="inline-block border border-slate-200 bg-slate-50 p-3.5 rounded-2xl w-full max-w-[260px]">
            <div class="font-label text-[11px] text-brand-red uppercase font-bold mb-2">SCAN BARCODE QRIS DI KASIR</div>
            <div id="man-qris-box" class="bg-white p-2.5 rounded-xl flex justify-center min-h-[205px] items-center"></div>
          </div>
        ` : `
          <div class="border border-amber-300 bg-amber-50 rounded-2xl p-4 text-left text-xs text-amber-900 space-y-1">
            <div class="font-bold">String QRIS Statis belum diatur di Pengaturan Booth.</div>
            <div>Silakan arahkan transfer ke: <strong class="font-mono">${rekening}</strong></div>
          </div>
        `}
        <div class="flex flex-col gap-2 pt-2">
          <button id="btn-confirm-manual-qris" type="button" onclick="App.confirmManualQrisOrder(true)" class="w-full rounded-full bg-green-700 text-white py-3 text-xs font-bold hover:bg-green-800 transition shadow-md">
            ✓ QRIS Sudah Masuk — Simpan Lunas
          </button>
          <button type="button" onclick="App.confirmManualQrisOrder(false)" class="w-full rounded-full border border-amber-400 bg-amber-50 text-amber-900 py-2.5 text-xs font-bold hover:bg-amber-100 transition">
            Simpan Sebagai Menunggu Bayar
          </button>
          <button type="button" onclick="App.backToManualForm()" class="w-full rounded-full border border-slate-200 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition">
            ← Kembali Ubah Pesanan
          </button>
        </div>
      </div>
    `;
    if (qrisRaw) {
      window.QRISHelper.renderQR(document.getElementById('man-qris-box'), dynQris || qrisRaw, 190);
    }
  }

  async function confirmManualQrisOrder(isPaid) {
    if (!state.manualDraft) return;
    await persistManualOrder(Object.assign({}, state.manualDraft, { metode: 'QRIS', isPaid: Boolean(isPaid) }));
  }

  async function persistManualOrder({ nama, wa, tipePesanan, metode, isCompleted, isPaid, items }) {
    if (state.isSubmittingManual) return;
    state.isSubmittingManual = true;
    const btn = document.getElementById('btn-submit-manual') || document.getElementById('btn-confirm-manual-qris');
    const prevText = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }

    try {
      const res = await window.BazaarAPI.post('createOrder', {
        data: {
          requestId: 'MAN-' + Date.now(),
          namaPemesan: nama,
          noWa: wa,
          metodeBayar: metode,
          tipePesanan,
          isPaid,
          isCompleted,
          isManualKasir: true,
          items
        }
      });
      if (!res.success) return showToast(res.message || 'Gagal menyimpan pesanan tambahan.');
      state.manualDraft = null;
      document.getElementById('manual-order-modal').hidden = true;
      showToast(
        !isPaid
          ? `Pesanan ${res.data.nomorAntrian} disimpan (Menunggu Bayar QRIS).`
          : (isCompleted ? `Penjualan ${res.data.nomorAntrian} tersimpan (Selesai)!` : `Pesanan ${res.data.nomorAntrian} masuk antrian!`)
      );
      await loadDashboard();
      render();
      const saved = state.pesanan.find((p) => p.idOrder === res.data.idOrder);
      if (saved && isPaid && !isCompleted) window.PrinterHelper.printBrowserThermal(saved, state.toko);
    } finally {
      state.isSubmittingManual = false;
      if (btn) { btn.disabled = false; btn.textContent = prevText || 'Simpan Lunas & Cetak'; }
    }
  }

  async function submitManualOrder() {
    if (state.isSubmittingManual) return;
    const items = Object.keys(state.manualCart).map((id) => {
      const p = state.produk.find((x) => x.id === id);
      return { id: p.id, nama: p.nama, harga: p.harga, qty: state.manualCart[id] };
    });
    if (items.length === 0) return showToast('Pilih minimal 1 menu.');
    const nama = document.getElementById('man-nama').value.trim() || 'Pelanggan Kasir';
    const wa = document.getElementById('man-wa').value.trim();
    const tipePesanan = document.querySelector('input[name="man-tipe"]:checked')?.value || 'Makan di Tempat';
    const metode = document.querySelector('input[name="man-metode"]:checked').value;
    const isCompleted = Boolean(document.getElementById('man-direct-done')?.checked);
    const total = getManualTotal();

    if (metode === 'QRIS') {
      showManualQrisStep({ nama, wa, tipePesanan, isCompleted, items, total });
      return;
    }
    await persistManualOrder({ nama, wa, tipePesanan, metode, isCompleted, isPaid: true, items });
  }

  function setKasirTab(t) { state.kasirTab = t; render(); }

  async function confirmPay(idOrder) {
    // Optimistic UI: langsung update layar 0ms
    const target = state.pesanan.find((p) => p.idOrder === idOrder);
    if (target) target.statusBayar = 'Lunas';
    render();
    showToast('Pembayaran Lunas!');

    const appUrl = window.location.origin + window.location.pathname;
    window.BazaarAPI.post('confirmPayment', { token: state.token, idOrder, appUrl })
      .then((res) => {
        if (!res.success) { showToast(res.message || 'Gagal sinkron lunas.'); loadDashboard().then(render); }
      });
  }

  async function setOrderStatus(idOrder, statusPesanan) {
    // Optimistic UI: langsung update layar 0ms
    const target = state.pesanan.find((p) => p.idOrder === idOrder);
    if (target) target.statusPesanan = statusPesanan;
    render();
    showToast('Status: ' + statusPesanan);

    window.BazaarAPI.post('updateOrderStatus', { token: state.token, idOrder, statusPesanan })
      .then((res) => {
        if (!res.success) { showToast(res.message || 'Gagal update status.'); loadDashboard().then(render); }
      });
  }

  async function siapDanPanggil(idOrder, antrian, nama) {
    await setOrderStatus(idOrder, 'Siap');
    callQueue(antrian, nama);
  }

  function playQueueChime_() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const playTone = (freq, start, dur) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.22, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + dur);
      };
      playTone(659.25, now, 0.24); // Ding (E5)
      playTone(523.25, now + 0.16, 0.34); // Dong (C5)
      setTimeout(() => { try { ctx.close(); } catch (e) {} }, 700);
    } catch (e) {}
  }

  function formatAntrianSpeech_(antrian) {
    const m = String(antrian || '').match(/^([A-Za-z]+)-?0*(\d+)$/);
    if (m) return `${m[1].toUpperCase()}, ${Number(m[2])}`;
    return String(antrian || '').replace('-', ' ');
  }

  const ttsAudioCache = new Map();
  let activeTtsAudio = null;

  function pcmBase64ToWavUrl_(b64, mimeType) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const mt = String(mimeType || '').toLowerCase();
    if (!mt.includes('l16') && !mt.includes('pcm')) {
      return URL.createObjectURL(new Blob([bytes], { type: mimeType || 'audio/wav' }));
    }
    const rateMatch = mt.match(/rate=(\d+)/);
    const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
    const wav = new ArrayBuffer(44 + bytes.length);
    const dv = new DataView(wav);
    const wrStr = (off, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); };
    wrStr(0, 'RIFF');
    dv.setUint32(4, 36 + bytes.length, true);
    wrStr(8, 'WAVE');
    wrStr(12, 'fmt ');
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true); // PCM
    dv.setUint16(22, 1, true); // Mono
    dv.setUint32(24, sampleRate, true);
    dv.setUint32(28, sampleRate * 2, true);
    dv.setUint16(32, 2, true);
    dv.setUint16(34, 16, true);
    wrStr(36, 'data');
    dv.setUint32(40, bytes.length, true);
    new Uint8Array(wav, 44).set(bytes);
    return URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
  }

  function playAudioUrl_(url) {
    if (activeTtsAudio) {
      try { activeTtsAudio.pause(); activeTtsAudio.currentTime = 0; } catch (e) {}
    }
    const a = new Audio(url);
    activeTtsAudio = a;
    return a.play();
  }

  function pickIndoFemaleVoice_() {
    const voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
    if (!voices || voices.length === 0) return null;
    const indo = voices.filter((v) => /id[-_]?id|^id$/i.test(v.lang) || /indones/i.test(v.name));
    const google = indo.find((v) => /google/i.test(v.name));
    if (google) return google;
    const femaleHint = /(gadis|damayanti|female|wanita|perempuan|siti|maya|ayu|sari|nadia)/i;
    const maleHint = /(ardi|male|pria|laki)/i;
    return indo.find((v) => femaleHint.test(v.name)) || indo.find((v) => !maleHint.test(v.name)) || indo[0] || null;
  }

  function speakNaturalFallback_(antrian, nama) {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const spokenQueue = formatAntrianSpeech_(antrian);
    const cleanName = String(nama || 'Pelanggan').trim() || 'Pelanggan';
    const voice = pickIndoFemaleVoice_();
    const phrases = [
      { text: `Nomor antrean ${spokenQueue}.`, pause: 160 },
      { text: `atas nama ${cleanName}.`, pause: 220 },
      { text: 'Pesanan sudah siap, silakan menuju ke kasir. Terima kasih!', pause: 0 }
    ];
    let idx = 0;
    const nextPhrase = () => {
      if (idx >= phrases.length) return;
      const item = phrases[idx++];
      const u = new SpeechSynthesisUtterance(item.text);
      u.lang = 'id-ID';
      u.rate = 0.98;
      u.pitch = 1.0; // Pitch 1.0 agar tidak terdengar metalik/robotik
      u.volume = 1.0;
      if (voice) u.voice = voice;
      u.onend = () => {
        if (idx < phrases.length) setTimeout(nextPhrase, item.pause);
      };
      try { window.speechSynthesis.speak(u); } catch (e) {}
    };
    nextPhrase();
  }

  async function callQueue(antrian, nama) {
    const found = state.pesanan.find((p) => p.nomorAntrian === antrian);
    if (found) state.activeQueueCall = found;
    playQueueChime_();
    showToast('Memanggil antrian ' + antrian);
    render();

    const cleanName = String(nama || 'Pelanggan').trim() || 'Pelanggan';
    const key = `${antrian}|${cleanName}`;
    if (ttsAudioCache.has(key)) {
      setTimeout(() => {
        playAudioUrl_(ttsAudioCache.get(key)).catch(() => speakNaturalFallback_(antrian, cleanName));
      }, 280);
      return;
    }

    if (state.token && window.BazaarAPI.isConfigured()) {
      try {
        const timeout = new Promise((res) => setTimeout(() => res({ success: false, timeout: true }), 4200));
        const res = await Promise.race([
          window.BazaarAPI.post('ttsAntrian', { token: state.token, antrian, nama: cleanName }),
          timeout
        ]);
        if (res && res.success && res.data && res.data.audioBase64) {
          const wavUrl = pcmBase64ToWavUrl_(res.data.audioBase64, res.data.mimeType);
          ttsAudioCache.set(key, wavUrl);
          await playAudioUrl_(wavUrl);
          return;
        }
      } catch (e) {}
    }

    setTimeout(() => speakNaturalFallback_(antrian, cleanName), 280);
  }

  function printOrder(idOrder, mode) {
    const o = state.pesanan.find((p) => p.idOrder === idOrder);
    if (!o) return;
    if (mode === 'rawbt') window.PrinterHelper.printRawBT(o, state.toko);
    else window.PrinterHelper.printBrowserThermal(o, state.toko);
  }

  async function sendWaNota(idOrder) {
    const o = state.pesanan.find((p) => p.idOrder === idOrder);
    if (!o) return;
    window.PrinterHelper.openWhatsAppNota(o, state.toko);
    await window.BazaarAPI.post('markWaSent', { token: state.token, idOrder });
    await loadDashboard();
    render();
  }

  // ---------------- 4. PRODUK & STOK (TERPISAH PER KATEGORI) ----------------
  function renderProdukView(root) {
    const isAdmin = state.role === 'admin';
    const habisCount = state.produk.filter((p) => p.stok === 'Habis').length;
    const uniqueCats = [...new Set(state.produk.map((p) => (p.kategori || 'Lainnya').trim()).filter(Boolean))];
    const tabs = [
      { id: 'semua', label: 'Semua' },
      ...uniqueCats.map((c) => ({ id: c, label: c })),
      { id: 'habis', label: 'Stok Habis' }
    ];

    const q = (state.produkSearch || '').toLowerCase();
    const filtered = state.produk.filter((p) => {
      const matchTab =
        state.produkTab === 'semua' ||
        (state.produkTab === 'habis' ? p.stok === 'Habis' : (p.kategori || '') === state.produkTab);
      const matchQ = !q || p.nama.toLowerCase().includes(q);
      return matchTab && matchQ;
    });

    const renderProdCard = (p, idx) => `
      <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex items-center justify-between gap-3 hover:shadow-md transition">
        <div class="flex items-center gap-3">
          <img src="${p.foto || `./images/order/image_${(idx % 6) + 1}.png`}" alt="${p.nama}" class="w-16 h-16 rounded-xl object-cover border border-slate-100 shrink-0" />
          <div>
            <span class="font-label text-[10px] text-slate-400 uppercase">${p.kategori}</span>
            <h3 class="font-bold text-sm text-slate-900">${p.nama}</h3>
            <span class="font-mono text-xs font-bold text-brand-red">${fmtRp(p.harga)}</span>
          </div>
        </div>
        <div class="flex flex-col items-end gap-1.5">
          <button type="button" onclick="App.toggleStock('${p.id}', '${p.stok === 'Habis' ? 'Tersedia' : 'Habis'}')" class="rounded-full px-3 py-1 font-label text-[10px] font-bold uppercase ${p.stok === 'Habis' ? 'bg-red-100 text-brand-red' : 'bg-green-100 text-green-800'}">${p.stok}</button>
          ${isAdmin ? `
            <div class="flex items-center gap-2 text-[11px]">
              <button type="button" onclick="App.editProduct('${p.id}')" class="text-slate-600 font-semibold hover:text-brand-red">Edit</button>
              <button type="button" onclick="App.deleteProduct('${p.id}')" class="text-slate-400 hover:text-brand-red">Hapus</button>
            </div>
          ` : ''}
        </div>
      </div>
    `;

    const renderGroup = (title, icon, items) => {
      if (items.length === 0) return '';
      return `
        <section class="flex flex-col gap-3">
          <div class="flex items-center justify-between pb-1.5 border-b border-slate-200">
            <div class="flex items-center gap-2">
              <span class="material-symbols-outlined text-[20px] text-brand-red">${icon}</span>
              <h2 class="font-headline text-xl font-bold text-slate-900 uppercase">${title}</h2>
            </div>
            <span class="font-label text-[11px] text-slate-500 uppercase">${items.length} MENU</span>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            ${items.map((p, idx) => renderProdCard(p, idx)).join('')}
          </div>
        </section>
      `;
    };

    root.innerHTML = `
      <div class="min-h-screen flex flex-col bg-slate-50">
        ${renderHubHeader()}
        <main class="max-w-6xl w-full mx-auto px-4 py-6 pb-20 flex flex-col gap-6 flex-1 page-enter">
          <section class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 class="font-headline text-3xl font-bold text-slate-900 uppercase">KELOLA PRODUK &amp; STOK</h1>
              <p class="text-xs text-slate-500">Atur daftar menu berdasarkan kategori Makanan, Camilan, dan Minuman secara real-time.</p>
            </div>
            ${isAdmin ? `
              <button type="button" onclick="App.openNewProductForm()" class="inline-flex items-center gap-1.5 rounded-full bg-brand-red text-white px-5 py-2.5 text-xs font-bold hover:bg-light-primary transition shadow-sm">
                <span class="material-symbols-outlined text-[18px]">add</span>
                <span>Tambah Menu Baru</span>
              </button>
            ` : ''}
          </section>

          ${isAdmin ? `
            <section id="prod-form-card" hidden class="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div class="flex items-center justify-between mb-3">
                <div id="prod-form-title" class="font-headline text-xl font-bold uppercase">TAMBAH MENU BARU</div>
                <button type="button" onclick="document.getElementById('prod-form-card').hidden = true" class="text-xs text-slate-500 hover:text-slate-800">Tutup</button>
              </div>
              <input id="prd-id" type="hidden" />
              <div class="grid grid-cols-1 sm:grid-cols-6 gap-3">
                <input id="prd-nama" type="text" placeholder="Nama Menu" class="rounded-xl border border-slate-200 px-3 py-2 text-xs sm:col-span-2" />
                <div class="relative">
                  <input id="prd-kat" list="prd-kat-list" type="text" placeholder="Kategori (pilih / ketik baru)" class="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
                  <datalist id="prd-kat-list">
                    ${uniqueCats.map((c) => `<option value="${c}"></option>`).join('')}
                    <option value="Snack"></option>
                    <option value="Paket Hemat"></option>
                  </datalist>
                </div>
                <input id="prd-harga" type="number" placeholder="Harga (Rp)" class="rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono" />
                <input id="prd-harga-dingin" type="number" placeholder="Harga Dingin (opsional)" class="rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono" />
                <button type="button" onclick="App.saveProduct()" class="rounded-full bg-brand-red text-white text-xs font-bold py-2 hover:bg-light-primary">Simpan Menu</button>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                <input id="prd-desc" type="text" placeholder="Deskripsi singkat menu (opsional)" class="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
                <input id="prd-foto" type="url" placeholder="URL Foto Menu (opsional, kosongkan jika pakai default)" class="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono" />
              </div>
            </section>
          ` : ''}

          <section class="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs"><span class="font-label text-[11px] text-slate-500 uppercase">TOTAL MENU</span><div class="font-headline text-2xl font-bold mt-1">${state.produk.length} Menu</div></div>
            <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs"><span class="font-label text-[11px] text-slate-500 uppercase">TERSEDIA</span><div class="font-headline text-2xl font-bold text-green-700 mt-1">${state.produk.length - habisCount} Menu</div></div>
            <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs"><span class="font-label text-[11px] text-slate-500 uppercase">STOK HABIS</span><div class="font-headline text-2xl font-bold text-brand-red mt-1">${habisCount} Menu</div></div>
          </section>

          <!-- Filter Kategori & Pencarian -->
          <section class="bg-white rounded-2xl border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              ${tabs.map((t) => `
                <button type="button" onclick="App.setProdukTab('${t.id}')" class="shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${state.produkTab === t.id ? 'bg-brand-red text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">
                  ${t.label}
                </button>
              `).join('')}
            </div>
            <input type="search" value="${state.produkSearch}" oninput="App.setProdukSearch(this.value)" placeholder="Cari nama menu..." class="rounded-full border border-slate-200 bg-slate-50 px-4 py-1.5 text-xs focus:border-brand-red focus:bg-white focus:outline-none sm:w-56" />
          </section>

          ${filtered.length === 0 ? `<div class="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-500">Tidak ada menu pada kategori ini.</div>` :
            [...new Set(filtered.map((p) => (p.kategori || 'Lainnya').trim()))].map((cat) => {
              const items = filtered.filter((p) => (p.kategori || 'Lainnya').trim().toLowerCase() === cat.toLowerCase());
              const low = cat.toLowerCase();
              const icon = low === 'kari' ? 'soup_kitchen' : low === 'minuman' ? 'local_cafe' : 'restaurant';
              const title = low === 'kari' ? 'MENU KARI' : low === 'manis' ? 'MENU MANIS &amp; SPESIAL' : `MENU ${cat.toUpperCase()}`;
              return renderGroup(title, icon, items);
            }).join('')
          }
        </main>
      </div>
    `;
  }

  function setProdukTab(tab) { state.produkTab = tab; render(); }
  function setProdukSearch(val) { state.produkSearch = val; render(); }

  function openNewProductForm() {
    const card = document.getElementById('prod-form-card');
    card.hidden = false;
    document.getElementById('prod-form-title').textContent = 'TAMBAH MENU BARU';
    document.getElementById('prd-id').value = '';
    document.getElementById('prd-nama').value = '';
    document.getElementById('prd-kat').value = 'Kari';
    document.getElementById('prd-harga').value = '';
    document.getElementById('prd-harga-dingin').value = '';
    document.getElementById('prd-desc').value = '';
    document.getElementById('prd-foto').value = '';
  }

  function editProduct(id) {
    const p = state.produk.find((x) => x.id === id);
    if (!p) return;
    const card = document.getElementById('prod-form-card');
    card.hidden = false;
    document.getElementById('prod-form-title').textContent = 'EDIT MENU: ' + p.nama;
    document.getElementById('prd-id').value = p.id;
    document.getElementById('prd-nama').value = p.nama;
    document.getElementById('prd-kat').value = p.kategori || 'Kari';
    document.getElementById('prd-harga').value = p.harga;
    document.getElementById('prd-harga-dingin').value = p.hargaDingin || '';
    document.getElementById('prd-desc').value = p.deskripsi || '';
    document.getElementById('prd-foto').value = p.foto || '';
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function saveProduct() {
    const id = document.getElementById('prd-id').value.trim();
    const nama = document.getElementById('prd-nama').value.trim();
    const kategori = document.getElementById('prd-kat').value.trim() || 'Makanan';
    const harga = Number(document.getElementById('prd-harga').value) || 0;
    const hargaDingin = Number(document.getElementById('prd-harga-dingin').value) || 0;
    const deskripsi = document.getElementById('prd-desc').value.trim();
    const foto = document.getElementById('prd-foto').value.trim();
    const res = await window.BazaarAPI.post('saveProduct', { token: state.token, data: { id, nama, kategori, harga, hargaDingin, deskripsi, foto, stok: 'Tersedia' } });
    showToast(res.message || 'Disimpan');
    await loadMenu();
    render();
  }

  async function toggleStock(idProduk, statusStok) {
    // Optimistic UI 0ms
    const p = state.produk.find((x) => x.id === idProduk);
    if (p) p.stok = statusStok;
    render();
    showToast('Stok diubah ke ' + statusStok);
    window.BazaarAPI.post('toggleProductStock', { token: state.token, idProduk, statusStok })
      .then(() => loadMenu());
  }

  async function deleteProduct(idProduk) {
    if (!confirm('Hapus menu ini?')) return;
    await window.BazaarAPI.post('deleteProduct', { token: state.token, idProduk });
    await loadMenu();
    render();
  }

  // ---------------- 5. PELANGGAN ----------------
  function renderPelangganView(root) {
    const repeatCount = state.pelanggan.filter((c) => c.kunjungan >= 2).length;
    root.innerHTML = `
      <div class="min-h-screen flex flex-col bg-slate-50">
        ${renderHubHeader()}
        <main class="max-w-6xl w-full mx-auto px-4 py-6 pb-20 flex flex-col gap-6 flex-1 page-enter">
          <section class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 class="font-headline text-3xl font-bold text-slate-900 uppercase">DATABASE PELANGGAN</h1>
              <p class="text-xs text-slate-500">Kontak pelanggan dari self-order &amp; kasir manual untuk follow-up nota dan promo WhatsApp.</p>
            </div>
            <button type="button" onclick="App.exportCustomersCsv()" class="inline-flex items-center gap-1.5 rounded-full bg-brand-red text-white px-5 py-2.5 text-xs font-bold hover:bg-light-primary transition shadow-sm">
              <span class="material-symbols-outlined text-[18px]">download</span>
              <span>Unduh CSV Pelanggan</span>
            </button>
          </section>

          <section class="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs"><span class="font-label text-[11px] text-slate-500 uppercase">TOTAL PELANGGAN</span><div class="font-headline text-2xl font-bold mt-1">${state.pelanggan.length} Pelanggan</div></div>
            <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs"><span class="font-label text-[11px] text-slate-500 uppercase">REPEAT ORDER</span><div class="font-headline text-2xl font-bold text-brand-red mt-1">${repeatCount} Pelanggan</div></div>
            <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs"><span class="font-label text-[11px] text-slate-500 uppercase">KEPATUHAN UU PDP</span><div class="font-headline text-2xl font-bold text-green-700 mt-1">Persetujuan Aktif</div></div>
          </section>

          <section class="bg-white rounded-2xl border border-sky-200 bg-sky-50/40 p-4 flex flex-wrap items-center justify-between gap-3">
            <div class="space-y-0.5">
              <div class="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <span class="material-symbols-outlined text-[18px] text-sky-700">verified_user</span>
                <span>Manajemen Perlindungan Data Pribadi (UU PDP)</span>
              </div>
              <p class="text-[11px] text-slate-600">
                No. WhatsApp di Self-Order bersifat <strong>opsional</strong> + wajib centang persetujuan PDP. Anda dapat menghapus/menganonimkan data pelanggan kapan saja.
              </p>
            </div>
            <button type="button" onclick="App.purgeOldCustomers(30)" class="inline-flex items-center gap-1.5 rounded-full bg-slate-900 text-white px-4 py-2 text-xs font-bold hover:bg-slate-800 transition">
              <span class="material-symbols-outlined text-[16px]">auto_delete</span>
              <span>Bersihkan Data &gt; 30 Hari</span>
            </button>
          </section>

          <section class="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-x-auto">
            <table class="w-full text-left border-collapse text-xs">
              <thead>
                <tr class="border-b border-slate-200 bg-slate-50 text-slate-500 font-label uppercase">
                  <th class="p-4">Pelanggan</th>
                  <th class="p-4">No. WhatsApp</th>
                  <th class="p-4">Persetujuan PDP</th>
                  <th class="p-4">Total Order</th>
                  <th class="p-4">Total Belanja</th>
                  <th class="p-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${state.pelanggan.map((c) => `
                  <tr class="hover:bg-slate-50/70 transition">
                    <td class="p-4 font-bold text-sm text-slate-900">${c.nama}</td>
                    <td class="p-4 font-mono">${c.noWa || '-'}</td>
                    <td class="p-4"><span class="rounded-full bg-green-50 text-green-700 px-2.5 py-0.5 text-[10px] font-bold">✓ Setuju</span></td>
                    <td class="p-4 font-mono">${c.kunjungan}x</td>
                    <td class="p-4 font-mono font-bold text-brand-red">${fmtRp(c.totalBelanja)}</td>
                    <td class="p-4 text-right space-x-1.5">
                      ${c.noWa ? `<a href="https://wa.me/${c.noWa.replace(/^0/, '62')}" target="_blank" class="inline-flex items-center rounded-full bg-green-100 text-green-800 px-3 py-1 font-bold text-[11px] hover:bg-green-200 transition">Chat WA</a>` : ''}
                      <button type="button" onclick="App.deleteCustomer('${c.noWa}')" class="inline-flex items-center rounded-full bg-red-50 text-brand-red px-3 py-1 font-bold text-[11px] hover:bg-red-100 transition">Hapus PDP</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </section>
        </main>
      </div>
    `;
  }

  async function deleteCustomer(noWa) {
    if (!noWa) return;
    if (!confirm(`Hapus & anonimkan data pribadi pelanggan (${noWa}) sesuai hak penghapusan UU PDP?`)) return;
    const res = await window.BazaarAPI.post('deleteCustomer', { token: state.token, noWa });
    showToast(res.message || 'Data pelanggan dihapus.');
    await loadCustomers();
    render();
  }

  async function purgeOldCustomers(days) {
    if (!confirm(`Hapus data pelanggan yang terakhir memesan lebih dari ${days} hari lalu (Retensi PDP)?`)) return;
    const res = await window.BazaarAPI.post('purgeOldCustomers', { token: state.token, days });
    showToast(res.message || 'Pembersihan data selesai.');
    await loadCustomers();
    render();
  }

  function exportCustomersCsv() {
    const header = 'Nama,No_WA,Kunjungan,Total_Belanja,Terakhir_Order\n';
    const rows = state.pelanggan.map((c) => `"${c.nama}","${c.noWa}",${c.kunjungan},${c.totalBelanja},"${c.terakhirOrder}"`).join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'pelanggan-bazaar-pro.csv';
    a.click();
  }

  // ---------------- 6. LAPORAN & TANYA AI (DENGAN DATA PENJUALAN HARIAN) ----------------
  function renderLaporanView(root) {
    const allLunas = state.pesanan.filter((p) => p.statusBayar === 'Lunas');
    const now = new Date();
    const todayKey = now.toLocaleDateString('en-CA'); // YYYY-MM-DD lokal
    const sevenDaysAgo = new Date(now.getTime() - 7 * 86400000);

    const lunasFiltered = allLunas.filter((p) => {
      const d = new Date(p.waktu);
      if (state.laporanPeriod === 'hari') return d.toLocaleDateString('en-CA') === todayKey;
      if (state.laporanPeriod === '7hari') return d >= sevenDaysAgo;
      return true;
    });

    const omzetPeriode = lunasFiltered.reduce((s, p) => s + (Number(p.total) || 0), 0);
    const omzetHariIni = allLunas
      .filter((p) => new Date(p.waktu).toLocaleDateString('en-CA') === todayKey)
      .reduce((s, p) => s + (Number(p.total) || 0), 0);

    // Agregasi Rekap Penjualan Harian
    const dailyMap = {};
    allLunas.forEach((p) => {
      const d = new Date(p.waktu);
      const key = isNaN(d.getTime()) ? 'Lainnya' : d.toLocaleDateString('en-CA');
      const label = isNaN(d.getTime()) ? 'Lainnya' : d.toLocaleDateString('id-ID', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
      if (!dailyMap[key]) dailyMap[key] = { key, label, count: 0, cash: 0, qris: 0, transfer: 0, total: 0 };
      const tot = Number(p.total) || 0;
      dailyMap[key].count++;
      dailyMap[key].total += tot;
      if (p.metode === 'Transfer') dailyMap[key].transfer += tot;
      else if (p.metode === 'Cash') dailyMap[key].cash += tot;
      else dailyMap[key].qris += tot;
    });
    const dailyRows = Object.values(dailyMap).sort((a, b) => b.key.localeCompare(a.key));
    window.__DAILY_SALES_ROWS = dailyRows;

    const periods = [
      { id: 'hari', label: 'Hari Ini' },
      { id: '7hari', label: '7 Hari' },
      { id: 'semua', label: 'Semua' }
    ];

    root.innerHTML = `
      <div class="min-h-screen flex flex-col bg-slate-50">
        ${renderHubHeader()}
        <main class="max-w-6xl w-full mx-auto px-4 py-6 pb-20 flex flex-col gap-6 flex-1 page-enter">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 class="font-headline text-3xl font-bold text-slate-900 uppercase">LAPORAN PENJUALAN &amp; TANYA AI</h1>
              <p class="text-xs text-slate-500">Pantau penjualan harian, menu terlaris, dan tanyakan insight penjualan ke asisten AI.</p>
            </div>
            <div class="flex items-center gap-1.5 bg-white rounded-full border border-slate-200 p-1 shadow-2xs">
              ${periods.map((pr) => `
                <button type="button" onclick="App.setLaporanPeriod('${pr.id}')" class="rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${state.laporanPeriod === pr.id ? 'bg-brand-red text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'}">
                  ${pr.label}
                </button>
              `).join('')}
            </div>
          </div>

          <section class="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs"><span class="font-label text-[11px] text-slate-500 uppercase">OMZET HARI INI</span><div class="font-headline text-2xl font-bold text-brand-red mt-1">${fmtRp(omzetHariIni)}</div></div>
            <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs"><span class="font-label text-[11px] text-slate-500 uppercase">OMZET (${periods.find((x) => x.id === state.laporanPeriod).label})</span><div class="font-headline text-2xl font-bold text-slate-900 mt-1">${fmtRp(omzetPeriode)}</div></div>
            <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs"><span class="font-label text-[11px] text-slate-500 uppercase">TRANSAKSI LUNAS</span><div class="font-headline text-2xl font-bold mt-1">${lunasFiltered.length} Order</div></div>
            <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs"><span class="font-label text-[11px] text-slate-500 uppercase">HARI AKTIF</span><div class="font-headline text-2xl font-bold text-green-700 mt-1">${dailyRows.length} Hari</div></div>
          </section>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div class="lg:col-span-7 flex flex-col gap-6">
              <!-- Tabel Rekap Penjualan Harian -->
              <section class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
                <div class="flex items-center justify-between mb-4">
                  <div>
                    <h2 class="font-headline text-xl font-bold uppercase">REKAP PENJUALAN HARIAN</h2>
                    <p class="text-[11px] text-slate-500">Ringkasan omzet lunas per tanggal.</p>
                  </div>
                  <button type="button" onclick="App.exportDailyCsv()" class="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3.5 py-1.5 text-xs font-bold hover:bg-slate-50 transition">
                    <span class="material-symbols-outlined text-[16px]">download</span>
                    <span>CSV Harian</span>
                  </button>
                </div>
                <div class="overflow-x-auto">
                  <table class="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr class="border-b border-slate-200 text-slate-500 font-label uppercase">
                        <th class="py-2.5 pr-3">Tanggal</th>
                        <th class="py-2.5 px-2 text-center">Order</th>
                        <th class="py-2.5 px-2 text-right">Cash</th>
                        <th class="py-2.5 px-2 text-right">QRIS</th>
                        <th class="py-2.5 px-2 text-right">Transfer</th>
                        <th class="py-2.5 pl-2 text-right">Total Omzet</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
                      ${dailyRows.length === 0 ? '<tr><td colspan="6" class="py-6 text-center text-slate-400">Belum ada transaksi lunas.</td></tr>' : dailyRows.map((r) => `
                        <tr class="hover:bg-slate-50/70">
                          <td class="py-2.5 pr-3 font-semibold text-slate-900">${r.label}</td>
                          <td class="py-2.5 px-2 text-center font-mono">${r.count}</td>
                          <td class="py-2.5 px-2 text-right font-mono">${fmtRp(r.cash)}</td>
                          <td class="py-2.5 px-2 text-right font-mono">${fmtRp(r.qris)}</td>
                          <td class="py-2.5 px-2 text-right font-mono">${fmtRp(r.transfer)}</td>
                          <td class="py-2.5 pl-2 text-right font-mono font-bold text-brand-red">${fmtRp(r.total)}</td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              </section>

              <!-- Grafik Menu Terlaris -->
              <section class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
                <h2 class="font-headline text-xl font-bold uppercase mb-4">GRAFIK MENU TERLARIS</h2>
                <canvas id="chart-menu" height="160"></canvas>
              </section>
            </div>

            <aside class="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col gap-4 lg:sticky lg:top-20">
              <div class="flex items-center justify-between border-b border-slate-100 pb-3">
                <div class="flex items-center gap-2.5">
                  <span class="w-9 h-9 rounded-full bg-brand-red text-white flex items-center justify-center"><span class="material-symbols-outlined text-[20px]">auto_awesome</span></span>
                  <div>
                    <h2 class="font-headline text-xl font-bold uppercase leading-none">TANYA AI BISNIS</h2>
                    <span class="text-[11px] text-slate-500">Asisten analitik omzet &amp; stok</span>
                  </div>
                </div>
                <span class="rounded-full bg-green-100 text-green-800 px-2.5 py-0.5 font-label text-[10px] font-bold uppercase">AKTIF</span>
              </div>

              <div class="flex flex-wrap gap-1.5">
                <button type="button" onclick="App.quickAskAI('Menu apa yang paling laris hari ini?')" class="rounded-full bg-red-50 text-brand-red px-3 py-1 text-[11px] font-semibold hover:bg-brand-red hover:text-white transition">Menu paling laris?</button>
                <button type="button" onclick="App.quickAskAI('Pelanggan mana yang paling sering datang lagi?')" class="rounded-full bg-red-50 text-brand-red px-3 py-1 text-[11px] font-semibold hover:bg-brand-red hover:text-white transition">Pelanggan loyal?</button>
                <button type="button" onclick="App.quickAskAI('Saran stok untuk CFD minggu depan?')" class="rounded-full bg-red-50 text-brand-red px-3 py-1 text-[11px] font-semibold hover:bg-brand-red hover:text-white transition">Saran stok?</button>
              </div>

              <div id="ai-chat-feed" class="flex flex-col gap-2.5 bg-slate-50 rounded-xl border border-slate-100 p-3.5 max-h-64 overflow-y-auto text-xs">
                ${state.aiMessages.map((m) => `
                  <div class="${m.role === 'user' ? 'self-end bg-brand-red text-white' : 'self-start bg-white border border-slate-200 text-slate-800'} max-w-[90%] rounded-xl px-3.5 py-2.5 whitespace-pre-wrap shadow-2xs">${m.text}</div>
                `).join('')}
              </div>

              <div class="flex items-center gap-2">
                <input id="ai-input" type="text" placeholder="Tanyakan sesuatu tentang penjualan..." class="flex-1 rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-xs focus:border-brand-red focus:bg-white focus:outline-none" />
                <button type="button" onclick="App.sendAskAI()" class="w-10 h-10 rounded-full bg-brand-red text-white flex items-center justify-center hover:bg-light-primary transition shadow-sm">
                  <span class="material-symbols-outlined text-[18px]">send</span>
                </button>
              </div>
            </aside>
          </div>
        </main>
      </div>
    `;
    drawCharts(lunasFiltered);
  }

  function setLaporanPeriod(p) { state.laporanPeriod = p; render(); }

  function exportDailyCsv() {
    const rows = window.__DAILY_SALES_ROWS || [];
    const header = 'Tanggal,Jumlah_Order,Omzet_QRIS,Omzet_Transfer,Total_Omzet\n';
    const body = rows.map((r) => `"${r.label}",${r.count},${r.qris},${r.transfer},${r.total}`).join('\n');
    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'rekap-penjualan-harian-bazaar-pro.csv';
    a.click();
  }

  function drawCharts(lunasList) {
    if (typeof window.Chart !== 'function') return;
    const menuCounts = {};
    lunasList.forEach((o) => (o.items || []).forEach((it) => { menuCounts[it.nama] = (menuCounts[it.nama] || 0) + (Number(it.qty) || 1); }));
    const ctx = document.getElementById('chart-menu');
    if (ctx) {
      new window.Chart(ctx, {
        type: 'bar',
        data: { labels: Object.keys(menuCounts), datasets: [{ label: 'Porsi Terjual', data: Object.values(menuCounts), backgroundColor: '#D92632', borderRadius: 8 }] },
        options: { plugins: { legend: { display: false } } }
      });
    }
  }

  function quickAskAI(q) { document.getElementById('ai-input').value = q; sendAskAI(); }

  async function sendAskAI() {
    const inp = document.getElementById('ai-input');
    const q = inp.value.trim();
    if (!q) return;
    inp.value = '';
    state.aiMessages.push({ role: 'user', text: q });
    state.aiMessages.push({ role: 'ai', text: 'Sedang menganalisa data...' });
    render();
    const res = await window.BazaarAPI.post('askAI', { token: state.token, question: q });
    state.aiMessages[state.aiMessages.length - 1] = { role: 'ai', text: res.success && res.data ? res.data.answer : (res.message || 'Gagal menghubungi AI.') };
    render();
  }

  // ---------------- 7. PENGATURAN BOOTH ----------------
  function renderPengaturanView(root) {
    const s = state.settings || {};
    const sec = state.secretsStatus || {};
    root.innerHTML = `
      <div class="min-h-screen flex flex-col bg-slate-50">
        ${renderHubHeader()}
        <main class="max-w-6xl w-full mx-auto px-4 py-6 pb-20 flex flex-col gap-6 flex-1 page-enter">
          <section class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 class="font-headline text-3xl font-bold text-slate-900 uppercase">PENGATURAN BOOTH</h1>
              <p class="text-xs text-slate-500">Kelola identitas booth, QRIS dinamis, integrasi WhatsApp, dan kunci rahasia API.</p>
            </div>
            <button type="button" onclick="App.saveSettings()" class="inline-flex items-center gap-1.5 rounded-full bg-brand-red text-white px-5 py-2.5 text-xs font-bold hover:bg-light-primary transition shadow-sm">
              <span class="material-symbols-outlined text-[18px]">save</span>
              <span>Simpan Perubahan</span>
            </button>
          </section>

          <!-- Kontrol Reset Database Demo (Khusus Admin Demo) -->
          <section class="bg-amber-50/80 rounded-2xl border border-amber-300 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div class="font-headline text-lg font-bold text-amber-950 uppercase">MODE DEMO &amp; RESET DATABASE</div>
              <p class="text-xs text-amber-900/80">Bersihkan pesanan uji coba, data pelanggan demo, dan pulihkan menu awal dengan 1 klik.</p>
            </div>
            <button type="button" onclick="App.resetDemoDatabase()" class="inline-flex items-center gap-1.5 rounded-full bg-slate-900 text-white px-4 py-2 text-xs font-bold hover:bg-brand-red transition shadow-xs">
              <span class="material-symbols-outlined text-[16px]">restart_alt</span>
              <span>Reset Database Demo Sekarang</span>
            </button>
          </section>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col gap-4">
              <div class="flex items-center gap-2 border-b border-slate-100 pb-3">
                <span class="material-symbols-outlined text-[20px] text-brand-red">storefront</span>
                <h2 class="font-headline text-xl font-bold uppercase">PROFIL &amp; PEMBAYARAN BOOTH</h2>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label class="flex flex-col gap-1"><span class="text-xs font-semibold">Nama Usaha</span><input id="set-nama" value="${s.Nama_Toko || ''}" class="rounded-xl border border-slate-200 px-3 py-2 text-xs" /></label>
                <label class="flex flex-col gap-1"><span class="text-xs font-semibold">Lokasi Event</span><input id="set-alamat" value="${s.Alamat_Singkat || ''}" class="rounded-xl border border-slate-200 px-3 py-2 text-xs" /></label>
              </div>
              <label class="flex flex-col gap-1"><span class="text-xs font-semibold">Tagline</span><input id="set-tagline" value="${s.Tagline || ''}" class="rounded-xl border border-slate-200 px-3 py-2 text-xs" /></label>
              <label class="flex flex-col gap-1"><span class="text-xs font-semibold">Rekening Transfer Bank</span><input id="set-rek" value="${s.Info_Rekening || ''}" class="rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono" /></label>
              <label class="flex flex-col gap-1"><span class="text-xs font-semibold">String QRIS Statis Toko</span><textarea id="set-qris" rows="2" class="rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono">${s.String_QRIS_Statis || ''}</textarea></label>
            </div>

            <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col gap-4">
              <div class="flex items-center gap-2 border-b border-slate-100 pb-3">
                <span class="material-symbols-outlined text-[20px] text-brand-red">chat</span>
                <h2 class="font-headline text-xl font-bold uppercase">WHATSAPP &amp; KUNCI RAHASIA</h2>
              </div>
              <label class="flex flex-col gap-1">
                <span class="text-xs font-semibold">Mode Kirim Nota WA</span>
                <select id="set-mode-wa" class="rounded-xl border border-slate-200 px-3 py-2 text-xs">
                  <option value="Manual_1Klik" ${s.Mode_WA !== 'Otomatis_API' ? 'selected' : ''}>Mode Bawaan: Gratis 1-Klik WA</option>
                  <option value="Otomatis_API" ${s.Mode_WA === 'Otomatis_API' ? 'selected' : ''}>Mode Pro: Otomatis via Fonnte API</option>
                </select>
              </label>
              <label class="flex flex-col gap-1">
                <span class="text-xs font-semibold">Gemini API Key ${sec.GEMINI_API_KEY?.ada ? `<span class="font-mono text-green-700">(${sec.GEMINI_API_KEY.samar})</span>` : ''}</span>
                <input id="sec-gemini" type="password" autocomplete="off" placeholder="AIza..." class="rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono" />
              </label>
              <label class="flex flex-col gap-1">
                <span class="text-xs font-semibold">Fonnte Token (Opsional Pro) ${sec.FONNTE_TOKEN?.ada ? `<span class="font-mono text-green-700">(${sec.FONNTE_TOKEN.samar})</span>` : ''}</span>
                <input id="sec-fonnte" type="password" autocomplete="off" placeholder="Token Fonnte..." class="rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono" />
              </label>
              <button type="button" onclick="App.saveSecrets()" class="rounded-full bg-red-50 text-brand-red border border-red-200 py-2.5 text-xs font-bold hover:bg-brand-red hover:text-white transition">
                Simpan Kunci Rahasia ke Script Properties
              </button>
            </div>
          </div>

          <!-- Kartu QR Pemesanan Pelanggan (Siap Cetak) -->
          <section class="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
            <div class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 mb-5">
              <div class="flex items-center gap-2.5">
                <span class="w-9 h-9 rounded-full bg-red-50 text-brand-red flex items-center justify-center">
                  <span class="material-symbols-outlined text-[20px]">qr_code_2</span>
                </span>
                <div>
                  <h2 class="font-headline text-xl font-bold uppercase">QR PEMESANAN PELANGGAN (SIAP CETAK)</h2>
                  <p class="text-xs text-slate-500">Pelanggan yang scan QR ini hanya melihat halaman Self-Order, dan pesanan langsung masuk ke Kasir.</p>
                </div>
              </div>
              <div class="flex flex-wrap gap-2">
                <button type="button" onclick="App.copyBuyerLink()" class="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold hover:bg-slate-50 transition">
                  <span class="material-symbols-outlined text-[16px]">content_copy</span>
                  <span>Salin Link</span>
                </button>
                <button type="button" onclick="App.printOrderQrPoster()" class="inline-flex items-center gap-1.5 rounded-full bg-brand-red text-white px-4 py-2 text-xs font-bold hover:bg-light-primary transition shadow-sm">
                  <span class="material-symbols-outlined text-[16px]">print</span>
                  <span>Cetak Poster QR</span>
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div class="md:col-span-5 flex justify-center">
                <div class="border-2 border-brand-red rounded-2xl p-5 bg-white text-center shadow-sm max-w-[260px] w-full">
                  <div class="font-label text-[10px] text-brand-red uppercase tracking-widest font-bold">SCAN UNTUK PESAN MANDIRI</div>
                  <div class="font-headline text-2xl font-bold text-slate-900 uppercase mt-0.5">${s.Nama_Toko || 'SEGAR JAYA'}</div>
                  <div id="order-qr-preview" class="my-3 flex justify-center bg-white p-2 border border-slate-100 rounded-xl"></div>
                  <div class="text-[11px] font-mono text-slate-500">${s.Alamat_Singkat || 'Booth C-02'}</div>
                </div>
              </div>
              <div class="md:col-span-7 flex flex-col gap-3 text-xs text-slate-600">
                <label class="flex flex-col gap-1">
                  <span class="font-semibold text-slate-800">Label Meja / Titik QR (Opsional)</span>
                  <input id="qr-meja-label" type="text" placeholder="Contoh: Meja 01 atau Booth Depan" oninput="App.refreshOrderQr()" class="rounded-xl border border-slate-200 px-3 py-2 text-xs" />
                </label>
                <div class="rounded-xl bg-slate-50 border border-slate-100 p-3.5 space-y-1.5">
                  <div class="font-bold text-slate-800">Link Tujuan QR:</div>
                  <div id="order-qr-url-text" class="font-mono text-[11px] text-brand-red break-all"></div>
                </div>
                <div class="rounded-xl bg-green-50 border border-green-200 p-3 text-green-900 text-[11px]">
                  <strong>Proteksi Anti-Double Aktif:</strong> Sistem otomatis mengunci tombol saat submit &amp; menolak pesanan duplikat (Idempotency Key + deteksi pesanan identik 60 detik).
                </div>
              </div>
            </div>
          </section>
        </main>
      </div>
    `;
    setTimeout(refreshOrderQr, 50);
  }

  function getBuyerQrUrl() {
    const base = window.location.origin + window.location.pathname;
    const api = new URLSearchParams(window.location.search).get('api');
    const meja = (document.getElementById('qr-meja-label')?.value || '').trim();
    const params = new URLSearchParams({ mode: 'buyer' });
    if (api) params.set('api', api);
    if (meja) params.set('meja', meja);
    return base + '?' + params.toString();
  }

  function refreshOrderQr() {
    const box = document.getElementById('order-qr-preview');
    const urlText = document.getElementById('order-qr-url-text');
    if (!box || !urlText) return;
    const url = getBuyerQrUrl();
    urlText.textContent = url;
    window.QRISHelper.renderQR(box, url, 175);
  }

  function copyBuyerLink() {
    const url = getBuyerQrUrl();
    navigator.clipboard?.writeText(url);
    showToast('Link Self-Order disalin!');
  }

  function printOrderQrPoster() {
    const nama = state.settings?.Nama_Toko || state.toko.nama || 'SEGAR JAYA';
    const alamat = state.settings?.Alamat_Singkat || state.toko.alamat || 'Booth C-02';
    const meja = (document.getElementById('qr-meja-label')?.value || '').trim();
    const qrCanvas = document.querySelector('#order-qr-preview canvas');
    const qrImg = document.querySelector('#order-qr-preview img');
    const imgData = qrCanvas ? qrCanvas.toDataURL('image/png') : (qrImg ? qrImg.src : '');

    const win = window.open('', '_blank', 'width=580,height=820');
    win.document.write(`
      <!DOCTYPE html><html><head><title>Poster QR ${nama}</title>
      <link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700&family=Plus+Jakarta+Sans:wght@500;700;800&display=swap" rel="stylesheet" />
      <style>
        @page { size: A5 portrait; margin: 8mm; }
        * { box-sizing: border-box; }
        body { font-family: 'Plus Jakarta Sans', sans-serif; display:flex; justify-content:center; align-items:center; min-height:100vh; margin:0; background:#F8FAFC; }
        .poster {
          width: 400px; background:#fff; border: 5px solid #D92632; border-radius: 28px;
          overflow: hidden; box-shadow: 0 12px 30px rgba(0,0,0,0.08); text-align:center;
        }
        .hero {
          background: linear-gradient(135deg, #B4001E 0%, #D92632 100%);
          color:#fff; padding: 24px 20px 36px; position: relative;
        }
        .pill {
          display:inline-block; background:#fff; color:#B4001E; font-weight:800;
          font-size:10px; letter-spacing:1.5px; padding:5px 14px; border-radius:999px; text-transform:uppercase;
        }
        .hero h1 { font-family:'Barlow Condensed', sans-serif; margin: 10px 0 4px; font-size: 38px; line-height:1; text-transform:uppercase; letter-spacing:0.5px; }
        .hero .sub { font-size:12px; opacity:0.9; }
        .card {
          background:#fff; margin: -20px 22px 0; border-radius: 22px; padding: 18px 16px;
          border: 1px solid #E2E8F0; box-shadow: 0 8px 20px rgba(15,23,42,0.06); position: relative;
        }
        .cta {
          background:#D92632; color:#fff; font-weight:800; font-size:14px; letter-spacing:0.5px;
          padding: 10px 16px; border-radius:999px; display:block; margin-bottom: 14px; text-transform:uppercase;
        }
        .qr { padding: 10px; border: 2px dashed #CBD5E1; border-radius: 16px; display:inline-block; background:#fff; }
        .qr img { width: 210px; height: 210px; display:block; }
        .meja { margin-top: 10px; background:#FEF2F2; color:#B4001E; border:1px solid #FECACA; display:inline-block; padding:4px 14px; border-radius:999px; font-weight:700; font-size:12px; }
        .steps { display:grid; grid-template-columns: repeat(3, 1fr); gap:8px; padding: 16px 22px 10px; }
        .step { background:#FFF1F2; border:1px solid #FECDD3; border-radius:12px; padding:8px 4px; }
        .step b { display:block; font-size:11px; color:#B4001E; }
        .step span { font-size:10px; color:#475569; }
        .foot { padding: 6px 20px 18px; font-size:11px; color:#64748B; }
        @media print { body { background:#fff; } .poster { box-shadow:none; } }
      </style></head><body>
        <div class="poster">
          <div class="hero">
            <span class="pill">SELF-ORDER • TANPA ANTRE</span>
            <h1>${nama}</h1>
            <div class="sub">${alamat}</div>
          </div>
          <div class="card">
            <div class="cta">SCAN DISINI UNTUK MEMESAN</div>
            <div class="qr"><img src="${imgData}" /></div>
            ${meja ? `<div><span class="meja">${meja}</span></div>` : ''}
          </div>
          <div class="steps">
            <div class="step"><b>1. SCAN QR</b><span>Kamera HP</span></div>
            <div class="step"><b>2. PILIH MENU</b><span>Isi Nama &amp; WA</span></div>
            <div class="step"><b>3. BAYAR</b><span>QRIS / Transfer</span></div>
          </div>
          <div class="foot">Pesanan langsung masuk ke kasir &amp; dapat nomor antrian!</div>
        </div>
        <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 300); };<\/script>
      </body></html>
    `);
    win.document.close();
  }

  async function saveSettings() {
    const data = {
      Nama_Toko: document.getElementById('set-nama').value.trim(),
      Alamat_Singkat: document.getElementById('set-alamat').value.trim(),
      Tagline: document.getElementById('set-tagline').value.trim(),
      Info_Rekening: document.getElementById('set-rek').value.trim(),
      String_QRIS_Statis: document.getElementById('set-qris').value.trim(),
      Mode_WA: document.getElementById('set-mode-wa').value
    };
    const res = await window.BazaarAPI.post('saveSettings', { token: state.token, data });
    showToast(res.message || 'Pengaturan disimpan.');
    await loadMenu();
    await loadDashboard();
    render();
  }

  async function saveSecrets() {
    const secrets = {
      GEMINI_API_KEY: document.getElementById('sec-gemini').value.trim(),
      FONNTE_TOKEN: document.getElementById('sec-fonnte').value.trim()
    };
    const res = await window.BazaarAPI.post('saveSecrets', { token: state.token, secrets });
    showToast(res.message || 'Kunci rahasia disimpan.');
    await loadDashboard();
    render();
  }

  async function resetDemoDatabase() {
    if (!confirm('Reset seluruh pesanan & pelanggan uji coba di database demo ke kondisi awal?')) return;
    const res = await window.BazaarAPI.post('resetDemoDatabase', { token: state.token });
    showToast(res.message || 'Database demo di-reset.');
    if (res.success) {
      localStorage.removeItem('bp_menu_cache_v1');
      await loadMenu();
      await loadDashboard();
      render();
    }
  }

  document.addEventListener('DOMContentLoaded', init);

  return {
    navigate, goBuyerMenu, render, logout, showToast, openPinModal, closePinModal, submitPin,
    setCategory, setSearchMenu, setDrinkPref, openItemModal, setModalVarian, stepModalQty, confirmModalAdd, addToCart, stepCartQty,
    openCheckoutModal, closeCheckoutModal, stepCheckoutItem, downloadQrisImage, submitOrder, refreshNota,
    setKasirTab, toggleAutoPrint, openManualOrderModal, stepManualQty, setManualCashPreset, toggleManualCashBox, updateManualCashCalc, submitManualOrder, confirmManualQrisOrder, backToManualForm, confirmPay, setOrderStatus, siapDanPanggil, callQueue, printOrder, sendWaNota,
    saveProduct, openNewProductForm, editProduct, setProdukTab, setProdukSearch, toggleStock, deleteProduct, deleteCustomer, purgeOldCustomers, exportCustomersCsv,
    quickAskAI, sendAskAI, setLaporanPeriod, exportDailyCsv, saveSettings, saveSecrets, resetDemoDatabase,
    refreshOrderQr, copyBuyerLink, printOrderQrPoster
  };
})();

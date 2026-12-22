/**
 * Modul Cetak Struk Thermal (58mm/80mm), RawBT Android, Web Bluetooth ESC/POS,
 * & Nota Digital WhatsApp (gas-struk-resi-printer)
 */
window.PrinterHelper = (function () {
  function fmtRp(n) {
    return 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');
  }

  function itemSubtotal(it) {
    if (it.subtotal !== undefined) return Number(it.subtotal);
    const isKue = it.id === 'PRD-015' || (it.nama || '').toLowerCase().includes('kue');
    if (isKue) return Math.floor(it.qty / 4) * 15000 + (it.qty % 4) * Number(it.harga);
    return Number(it.harga) * Number(it.qty);
  }

  function buildReceiptText(order, toko) {
    const line = '--------------------------------';
    const itemsText = (order.items || [])
      .map((it) => `${it.nama}\n  ${it.qty} x ${fmtRp(it.harga)} = ${fmtRp(itemSubtotal(it))}`)
      .join('\n');

    const tipeLabel = order.tipePesanan === 'Bungkus' ? '*** BUNGKUS / TAKE AWAY ***' : '*** MAKAN DI TEMPAT ***';
    return [
      (toko.nama || 'BAZAAR PRO').toUpperCase(),
      toko.alamat || '',
      line,
      'ANTRIAN : ' + order.nomorAntrian,
      tipeLabel,
      'Nota    : ' + order.idOrder,
      'Pemesan : ' + order.namaPemesan,
      'Waktu   : ' + new Date(order.waktu).toLocaleString('id-ID'),
      line,
      itemsText,
      line,
      'TOTAL   : ' + fmtRp(order.total),
      'Metode  : ' + order.metode,
      'Status  : ' + (order.statusBayar === 'Lunas' ? 'LUNAS' : 'MENUNGGU BAYAR'),
      line,
      'Terima kasih atas kunjungan Anda!'
    ].join('\n');
  }

  function printBrowserThermal(order, toko) {
    const area = document.getElementById('thermal-print-area');
    if (!area) return;

    const itemsHtml = (order.items || [])
      .map(
        (it) => `
      <div class="tp-item">
        <div>${it.nama}</div>
        <div class="tp-lr"><span>${it.qty} x ${fmtRp(it.harga)}</span><span>${fmtRp(itemSubtotal(it))}</span></div>
      </div>`
      )
      .join('');

    area.innerHTML = `
      <div class="tp-center tp-bold tp-lg">${toko.nama || 'BAZAAR PRO'}</div>
      <div class="tp-center tp-sm">${toko.alamat || ''}</div>
      <div class="tp-dash"></div>
      <div class="tp-center tp-bold tp-xl">ANTRIAN: ${order.nomorAntrian}</div>
      <div class="tp-center tp-box">${order.tipePesanan === 'Bungkus' ? 'BUNGKUS / TAKE AWAY' : 'MAKAN DI TEMPAT'}</div>
      <div class="tp-dash"></div>
      <div class="tp-lr"><span>Nota</span><span>${order.idOrder}</span></div>
      <div class="tp-lr"><span>Waktu</span><span>${new Date(order.waktu).toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' })} ${new Date(order.waktu).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span></div>
      <div class="tp-lr"><span>Pemesan</span><span>${order.namaPemesan}</span></div>
      <div class="tp-dash"></div>
      ${itemsHtml}
      <div class="tp-eq"></div>
      <div class="tp-lr tp-bold"><span>TOTAL</span><span>${fmtRp(order.total)}</span></div>
      <div class="tp-lr"><span>Metode</span><span>${order.metode}</span></div>
      <div class="tp-center tp-box">${order.statusBayar === 'Lunas' ? 'LUNAS' : 'MENUNGGU'}</div>
      <div class="tp-dash"></div>
      <div class="tp-center tp-sm">Terima kasih atas kunjungan Anda!</div>
    `;

    window.print();
  }

  function printRawBT(order, toko) {
    const text = buildReceiptText(order, toko) + '\n\n\n';
    const intentUrl = 'rawbt:' + encodeURIComponent(text);
    window.location.href = intentUrl;
  }

  async function printWebBluetooth(order, toko) {
    if (!navigator.bluetooth) {
      alert('Browser ini tidak mendukung Web Bluetooth. Gunakan Chrome Android/Desktop atau dialog cetak browser.');
      return printBrowserThermal(order, toko);
    }
    try {
      const device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: ['000018f0-0000-1000-8000-00805f9b34fb']
      });
      const server = await device.gatt.connect();
      const service = await server.getPrimaryService('000018f0-0000-1000-8000-00805f9b34fb');
      const char = await service.getCharacteristic('00002af1-0000-1000-8000-00805f9b34fb');
      const escInit = new Uint8Array([0x1b, 0x40]);
      const encoder = new TextEncoder();
      const textBytes = encoder.encode(buildReceiptText(order, toko) + '\n\n\n\x1d\x56\x00');
      await char.writeValue(escInit);
      // Kirim per chunk 100 byte agar aman untuk MTU BLE
      for (let i = 0; i < textBytes.length; i += 100) {
        await char.writeValue(textBytes.slice(i, i + 100));
      }
      alert('Struk berhasil dikirim ke printer Bluetooth!');
    } catch (err) {
      console.warn('Bluetooth print fallback:', err);
      printBrowserThermal(order, toko);
    }
  }

  function getNotaLink(order) {
    const base = window.location.origin + window.location.pathname;
    const api = new URLSearchParams(window.location.search).get('api');
    const apiPart = api ? '&api=' + encodeURIComponent(api) : '';
    return `${base}?nota=${encodeURIComponent(order.idOrder)}&sig=${encodeURIComponent(order.sig || '')}&mode=buyer${apiPart}`;
  }

  function openWhatsAppNota(order, toko) {
    let hp = String(order.noWa || '').replace(/[^\d]/g, '');
    if (hp.startsWith('0')) hp = '62' + hp.slice(1);
    const linkNota = getNotaLink(order);
    const itemsStr = (order.items || [])
      .map((it) => `• ${it.nama} (${it.qty}x) — ${fmtRp(itemSubtotal(it))}`)
      .join('\n');

    const msg = [
      `*NOTA DIGITAL - ${toko.nama || 'Bazaar Pro'}*`,
      `Halo *${order.namaPemesan}*, terima kasih sudah memesan!`,
      `Nomor Antrian: *${order.nomorAntrian}*`,
      `Status: *${order.statusBayar === 'Lunas' ? 'LUNAS ✅' : 'Menunggu Pembayaran'}*`,
      '',
      itemsStr,
      `Total: *${fmtRp(order.total)}*`,
      '',
      'Lihat / Unduh Nota Digital resmi Anda:',
      linkNota
    ].join('\n');

    window.open(`https://wa.me/${hp}?text=${encodeURIComponent(msg)}`, '_blank');
  }

  return {
    printBrowserThermal,
    printRawBT,
    printWebBluetooth,
    openWhatsAppNota,
    getNotaLink
  };
})();

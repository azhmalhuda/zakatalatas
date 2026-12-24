/* Logika Utama — Buku Kas Beras Zakat */
(function () {
  const U = window.Utils;
  const Api = window.Api;

  const STATUS_KEMBALIAN_LABEL = {
    tidak_ada: 'Uang Pas',
    langsung_dibalikin: 'Dibalikin Langsung',
    belum_dibalikin: 'Belum Dibalikin',
    sudah_dibalikin: 'Sudah Dibalikin',
    jadi_sedekah: 'Jadi Sedekah',
  };

  const state = {
    data: null,
    derived: null,
    page: 'dashboard',
    dashMode: 'harian',
    selectedDate: U.getLocalToday(),
    tanggunganTab: 'piutang',
    txSearch: '',
    txFilter: 'semua',
    tangSearch: '',
    checkFisikStok: '',
    checkFisikUang: '',
    stokSign: 'plus',
    busy: false,
    kasirDraft: {
      tanggal: U.getLocalToday(),
      nama: '',
      hp: '',
      alamat: '',
      qty: 1,
      uang: 0,
      statusKembalian: 'belum_dibalikin',
      catatan: '',
    },
  };

  const dom = {};

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    cacheDom();
    hydrateStaticIcons();
    bindGlobalEvents();

    if (!Api.isConfigured()) {
      dom.pinConfigWarning.hidden = false;
    }

    const savedPin = Api.getSavedPin();
    if (savedPin && Api.isConfigured()) {
      const cached = Api.loadCache();
      if (cached) {
        applyData(cached);
        showApp();
        syncData(true);
      } else {
        dom.pinInput.value = savedPin;
        attemptLogin(savedPin, Api.isPinRemembered());
      }
    } else {
      showPinScreen();
    }
  }

  function cacheDom() {
    dom.pinScreen = document.getElementById('pin-screen');
    dom.pinConfigWarning = document.getElementById('pin-config-warning');
    dom.pinForm = document.getElementById('pin-form');
    dom.pinInput = document.getElementById('pin-input');
    dom.pinRemember = document.getElementById('pin-remember');
    dom.pinError = document.getElementById('pin-error');
    dom.pinSubmit = document.getElementById('pin-submit');

    dom.appShell = document.getElementById('app-shell');
    dom.pageRoot = document.getElementById('page-root');
    dom.modalRoot = document.getElementById('modal-root');
    dom.toastRoot = document.getElementById('toast-root');

    dom.sidebarBiz = document.getElementById('sidebar-business-name');
    dom.topbarBiz = document.getElementById('topbar-business-name');
    dom.sidebarSync = document.getElementById('sidebar-sync-info');
    dom.topbarSync = document.getElementById('topbar-sync-info');
    dom.sideBadge = document.getElementById('sidebar-badge-tanggungan');
    dom.bnavBadge = document.getElementById('bnav-badge-tanggungan');
  }

  function hydrateStaticIcons() {
    document.querySelectorAll('[data-icon]').forEach(function (el) {
      el.innerHTML = U.icon(el.getAttribute('data-icon'), 18);
    });
  }

  function bindGlobalEvents() {
    dom.pinForm.addEventListener('submit', function (e) {
      e.preventDefault();
      attemptLogin(dom.pinInput.value.trim(), dom.pinRemember.checked);
    });

    document.querySelectorAll('[data-page]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        navigate(btn.getAttribute('data-page'));
      });
    });

    ['btn-sync-side', 'btn-sync-top'].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', function () { syncData(false); });
    });

    ['btn-lock-side', 'btn-lock-top'].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', lockApp);
    });

    // Delegasi klik aksi global
    dom.appShell.addEventListener('click', handleAppClick);
    dom.modalRoot.addEventListener('click', function (e) {
      if (e.target.closest('[data-close-modal]') || e.target.classList.contains('modal-backdrop')) {
        closeModal();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!dom.modalRoot.hidden) closeModal();
        const ac = document.getElementById('k-ac-list');
        if (ac) ac.hidden = true;
      }
    });
  }

  /* ==================== AUTENTIKASI & SINKRONISASI ==================== */

  function showPinScreen(errorMsg) {
    dom.appShell.hidden = true;
    dom.pinScreen.hidden = false;
    closeModal();
    if (errorMsg) {
      dom.pinError.textContent = errorMsg;
      dom.pinError.hidden = false;
    } else {
      dom.pinError.hidden = true;
    }
    dom.pinConfigWarning.hidden = Api.isConfigured();
    setTimeout(function () { dom.pinInput.focus(); }, 60);
  }

  function showApp() {
    dom.pinScreen.hidden = true;
    dom.appShell.hidden = false;
    updateChrome();
    renderPage();
  }

  async function attemptLogin(pin, remember) {
    if (!pin) return;
    dom.pinError.hidden = true;
    dom.pinSubmit.disabled = true;
    dom.pinSubmit.textContent = 'Memeriksa...';

    try {
      const res = await Api.request('verifyPin', {}, pin);
      Api.savePin(pin, remember);
      applyData(res.data);
      const today = res.data.server_today || U.getLocalToday();
      state.selectedDate = today;
      state.kasirDraft.tanggal = today;
      showApp();
      toast('Berhasil terhubung ke Google Sheets.', 'ok');
    } catch (err) {
      dom.pinError.textContent = err.message || 'Gagal masuk.';
      dom.pinError.hidden = false;
      if (err.code === 'INVALID_PIN') {
        Api.clearPin();
      }
    } finally {
      dom.pinSubmit.disabled = false;
      dom.pinSubmit.textContent = 'Buka Buku Kas';
    }
  }

  async function syncData(silent) {
    if (state.busy) return;
    state.busy = true;
    updateSyncLabels('Menyinkronkan...');
    try {
      const res = await Api.request('getAll', {});
      applyData(res.data);
      updateChrome();
      if (!silent || state.page !== 'kasir') {
        renderPage();
      } else {
        updateKasirTopStrip();
      }
      if (!silent) toast('Data diperbarui dari Google Sheets.', 'ok');
    } catch (err) {
      if (err.code === 'INVALID_PIN') {
        Api.clearPin();
        showPinScreen('PIN telah berubah. Silakan masuk ulang.');
        return;
      }
      updateSyncLabels('Gagal sinkron');
      toast(err.message || 'Gagal memuat ulang data.', 'err');
    } finally {
      state.busy = false;
    }
  }

  function lockApp() {
    Api.clearPin();
    Api.clearCache();
    state.data = null;
    state.derived = null;
    dom.pinInput.value = '';
    showPinScreen();
  }

  function applyData(data) {
    state.data = data;
    state.derived = computeDerived(data);
    if (!state.selectedDate && data.server_today) {
      state.selectedDate = data.server_today;
    }
    if (!state.kasirDraft.tanggal && data.server_today) {
      state.kasirDraft.tanggal = data.server_today;
    }
  }

  function updateChrome() {
    if (!state.data) return;
    const biz = state.data.pengaturan.nama_usaha || 'Beras Zakat';
    dom.sidebarBiz.textContent = biz;
    dom.topbarBiz.textContent = biz;
    document.title = biz + ' — Buku Kas';

    const tCount =
      state.derived.piutangList.length + state.derived.kembalianPendingList.length;
    [dom.sideBadge, dom.bnavBadge].forEach(function (el) {
      el.hidden = tCount === 0;
      el.textContent = tCount;
    });

    const syncTime = state.data.synced_at ? state.data.synced_at.slice(11, 16) : '';
    updateSyncLabels(syncTime ? 'Sinkron ' + syncTime + ' WIB' : 'Tersinkron');

    document.querySelectorAll('[data-page]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-page') === state.page);
    });
  }

  function updateSyncLabels(text) {
    if (dom.sidebarSync) dom.sidebarSync.textContent = text;
    if (dom.topbarSync) dom.topbarSync.textContent = text;
  }

  function navigate(page) {
    state.page = page;
    updateChrome();
    renderPage();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  /* ==================== KALKULASI AKUNTANSI & BALANCE ==================== */

  function computeDerived(data) {
    const transaksi = data.transaksi || [];
    const pembayaran = data.pembayaran || [];
    const stok = data.stok_beras || [];
    const sedekah = data.penyaluran_sedekah || [];

    const txById = {};
    const payByTx = {};

    pembayaran.forEach(function (p) {
      if (!payByTx[p.transaksi_id]) payByTx[p.transaksi_id] = [];
      payByTx[p.transaksi_id].push(p);
    });

    const enrichedTx = transaksi.map(function (tx) {
      const pays = (payByTx[tx.id] || []).slice().sort(function (a, b) {
        return String(a.tanggal_bayar).localeCompare(String(b.tanggal_bayar));
      });
      const totalMasuk = pays.reduce(function (s, p) { return s + (Number(p.masuk_ke_tagihan) || 0); }, 0);
      const totalTagihan = Number(tx.total_tagihan) || 0;
      const totalModal = Number(tx.total_modal) || 0;
      const totalUntung = Number(tx.total_untung) || 0;
      const sisaPiutang = Math.max(0, totalTagihan - totalMasuk);

      let statusBayar = 'lunas';
      if (totalMasuk <= 0) statusBayar = 'belum_bayar';
      else if (totalMasuk < totalTagihan) statusBayar = 'kurang_bayar';

      const cappedPaid = Math.min(totalMasuk, totalTagihan);
      let modalTerbayar = 0;
      let untungTerbayar = 0;
      if (totalTagihan > 0) {
        if (cappedPaid >= totalTagihan) {
          modalTerbayar = totalModal;
          untungTerbayar = totalUntung;
        } else {
          modalTerbayar = Math.round(cappedPaid * (totalModal / totalTagihan));
          untungTerbayar = cappedPaid - modalTerbayar;
        }
      }

      const pendingChange = pays.reduce(function (s, p) {
        return p.status_kembalian === 'belum_dibalikin' ? s + (Number(p.nominal_kembalian) || 0) : s;
      }, 0);
      const sedekahFromTx = pays.reduce(function (s, p) {
        return p.status_kembalian === 'jadi_sedekah' ? s + (Number(p.nominal_kembalian) || 0) : s;
      }, 0);

      const obj = Object.assign({}, tx, {
        payments: pays,
        total_masuk: totalMasuk,
        sisa_piutang: sisaPiutang,
        status_bayar: statusBayar,
        modal_terbayar: modalTerbayar,
        untung_terbayar: untungTerbayar,
        pending_change: pendingChange,
        sedekah_total: sedekahFromTx,
      });
      txById[tx.id] = obj;
      return obj;
    });

    enrichedTx.sort(function (a, b) {
      const d = String(b.tanggal).localeCompare(String(a.tanggal));
      if (d !== 0) return d;
      return String(b.created_at || '').localeCompare(String(a.created_at || ''));
    });

    // Daftar pembeli unik untuk autocomplete (paling baru di atas)
    const seenBuyers = {};
    const buyers = [];
    enrichedTx.forEach(function (tx) {
      const key = String(tx.nama_pembeli || '').trim().toLowerCase();
      if (!key || seenBuyers[key]) return;
      seenBuyers[key] = true;
      buyers.push({
        nama: tx.nama_pembeli,
        no_hp: tx.no_hp || '',
        alamat: tx.alamat || '',
      });
    });

    const piutangList = enrichedTx.filter(function (tx) {
      return tx.sisa_piutang > 0;
    });

    const kembalianPendingList = pembayaran
      .filter(function (p) {
        return p.status_kembalian === 'belum_dibalikin' && (Number(p.nominal_kembalian) || 0) > 0;
      })
      .map(function (p) {
        const tx = txById[p.transaksi_id] || {};
        return Object.assign({}, p, {
          nama_pembeli: tx.nama_pembeli || '(Tanpa nama)',
          no_hp: tx.no_hp || '',
          alamat: tx.alamat || '',
          tx_tanggal: tx.tanggal || p.tanggal_bayar,
        });
      })
      .sort(function (a, b) {
        return String(a.tanggal_bayar).localeCompare(String(b.tanggal_bayar));
      });

    const sedekahSources = pembayaran
      .filter(function (p) {
        return p.status_kembalian === 'jadi_sedekah' && (Number(p.nominal_kembalian) || 0) > 0;
      })
      .map(function (p) {
        const tx = txById[p.transaksi_id] || {};
        return Object.assign({}, p, {
          nama_pembeli: tx.nama_pembeli || '(Tanpa nama)',
          tanggal_efektif: p.tgl_status_kembalian || p.tanggal_bayar,
        });
      })
      .sort(function (a, b) {
        return String(b.tanggal_efektif).localeCompare(String(a.tanggal_efektif));
      });

    // Akumulasi stok
    let stokAwalMasuk = 0;
    let stokKoreksi = 0;
    stok.forEach(function (s) {
      const qty = Number(s.jumlah_kantong) || 0;
      if (s.tipe === 'koreksi') stokKoreksi += qty;
      else stokAwalMasuk += qty;
    });
    const totalTerjual = enrichedTx.reduce(function (s, t) { return s + (Number(t.jumlah_kantong) || 0); }, 0);
    const sisaStok = stokAwalMasuk + stokKoreksi - totalTerjual;

    // Akumulasi keuangan global
    const totalOmzet = enrichedTx.reduce(function (s, t) { return s + t.total_tagihan; }, 0);
    const totalModal = enrichedTx.reduce(function (s, t) { return s + t.total_modal; }, 0);
    const totalUntung = enrichedTx.reduce(function (s, t) { return s + t.total_untung; }, 0);
    const totalPiutang = enrichedTx.reduce(function (s, t) { return s + t.sisa_piutang; }, 0);
    const totalTagihanTerbayar = totalOmzet - totalPiutang;
    const totalModalTerbayar = enrichedTx.reduce(function (s, t) { return s + t.modal_terbayar; }, 0);
    const totalUntungTerbayar = enrichedTx.reduce(function (s, t) { return s + t.untung_terbayar; }, 0);

    const totalKembalianPending = kembalianPendingList.reduce(function (s, p) {
      return s + (Number(p.nominal_kembalian) || 0);
    }, 0);
    const totalSedekahMasuk = sedekahSources.reduce(function (s, p) {
      return s + (Number(p.nominal_kembalian) || 0);
    }, 0);
    const totalSedekahKeluar = sedekah.reduce(function (s, x) { return s + (Number(x.nominal) || 0); }, 0);
    const saldoSedekah = totalSedekahMasuk - totalSedekahKeluar;

    const uangFisikSeharusnya =
      totalTagihanTerbayar + totalKembalianPending + saldoSedekah;

    // Rekap per tanggal
    const dayMap = {};
    function ensureDay(d) {
      if (!d) return null;
      if (!dayMap[d]) {
        dayMap[d] = {
          tanggal: d,
          kantong: 0,
          jumlah_tx: 0,
          omzet: 0,
          modal_jual: 0,
          untung_jual: 0,
          tagihan_terbayar_masuk: 0,
          modal_dari_masuk: 0,
          untung_dari_masuk: 0,
          uang_diterima: 0,
          kembalian_langsung: 0,
          kembalian_pending_baru: 0,
          kembalian_dibalikin_tgl: 0,
          sedekah_masuk: 0,
          sedekah_keluar: 0,
          piutang_baru: 0,
          kas_bersih: 0,
          akum_kantong: 0,
          akum_untung: 0,
          akum_kas: 0,
        };
      }
      return dayMap[d];
    }

    enrichedTx.forEach(function (tx) {
      const day = ensureDay(tx.tanggal);
      if (!day) return;
      day.kantong += Number(tx.jumlah_kantong) || 0;
      day.jumlah_tx += 1;
      day.omzet += tx.total_tagihan;
      day.modal_jual += tx.total_modal;
      day.untung_jual += tx.total_untung;
      day.piutang_baru += tx.sisa_piutang;
    });

    pembayaran.forEach(function (p) {
      const dPay = ensureDay(p.tanggal_bayar);
      const uang = Number(p.uang_diterima) || 0;
      const masuk = Number(p.masuk_ke_tagihan) || 0;
      const kemb = Number(p.nominal_kembalian) || 0;
      const tx = txById[p.transaksi_id];

      if (dPay) {
        dPay.uang_diterima += uang;
        dPay.tagihan_terbayar_masuk += masuk;
        if (tx && tx.total_tagihan > 0) {
          const mPart = Math.round(masuk * (tx.total_modal / tx.total_tagihan));
          dPay.modal_dari_masuk += mPart;
          dPay.untung_dari_masuk += masuk - mPart;
        }
        if (p.status_kembalian === 'langsung_dibalikin') {
          dPay.kembalian_langsung += kemb;
          dPay.kas_bersih += uang - kemb;
        } else {
          dPay.kas_bersih += uang;
        }
        if (p.status_kembalian === 'belum_dibalikin') {
          dPay.kembalian_pending_baru += kemb;
        }
      }

      if (p.status_kembalian === 'sudah_dibalikin' && p.tgl_status_kembalian) {
        const dRet = ensureDay(p.tgl_status_kembalian);
        if (dRet) {
          dRet.kembalian_dibalikin_tgl += kemb;
          dRet.kas_bersih -= kemb;
        }
      }

      if (p.status_kembalian === 'jadi_sedekah') {
        const dSed = ensureDay(p.tgl_status_kembalian || p.tanggal_bayar);
        if (dSed) dSed.sedekah_masuk += kemb;
      }
    });

    sedekah.forEach(function (sd) {
      const d = ensureDay(sd.tanggal);
      if (!d) return;
      const nom = Number(sd.nominal) || 0;
      d.sedekah_keluar += nom;
      d.kas_bersih -= nom;
    });

    const dailyAsc = Object.keys(dayMap)
      .sort(function (a, b) { return a.localeCompare(b); })
      .map(function (k) { return dayMap[k]; });

    let runKantong = 0;
    let runUntung = 0;
    let runKas = 0;
    dailyAsc.forEach(function (row) {
      runKantong += row.kantong;
      runUntung += row.untung_jual;
      runKas += row.kas_bersih;
      row.akum_kantong = runKantong;
      row.akum_untung = runUntung;
      row.akum_kas = runKas;
    });

    const dailyDesc = dailyAsc.slice().reverse();

    return {
      txById,
      enrichedTx,
      buyers,
      piutangList,
      kembalianPendingList,
      sedekahSources,
      dayMap,
      dailyDesc,
      stok: {
        awalMasuk: stokAwalMasuk,
        koreksi: stokKoreksi,
        terjual: totalTerjual,
        sisa: sisaStok,
      },
      totals: {
        omzet: totalOmzet,
        modal: totalModal,
        untung: totalUntung,
        piutang: totalPiutang,
        tagihanTerbayar: totalTagihanTerbayar,
        modalTerbayar: totalModalTerbayar,
        untungTerbayar: totalUntungTerbayar,
        kembalianPending: totalKembalianPending,
        sedekahMasuk: totalSedekahMasuk,
        sedekahKeluar: totalSedekahKeluar,
        saldoSedekah: saldoSedekah,
        uangFisikSeharusnya: uangFisikSeharusnya,
      },
    };
  }

  /* ==================== ROUTER HALAMAN ==================== */

  function renderPage() {
    if (!state.data) return;
    switch (state.page) {
      case 'dashboard': renderDashboard(); break;
      case 'kasir': renderKasir(); break;
      case 'tanggungan': renderTanggungan(); break;
      case 'sedekah': renderSedekah(); break;
      case 'stok': renderStok(); break;
      default: renderDashboard();
    }
  }

  /* -------------------- HALAMAN 1: REKAP & BALANCE -------------------- */

  function renderDashboard() {
    const d = state.derived;
    const t = d.totals;
    const today = state.data.server_today || U.getLocalToday();
    const yesterday = U.shiftDate(today, -1);
    const isHarian = state.dashMode === 'harian';
    const day = d.dayMap[state.selectedDate] || {
      tanggal: state.selectedDate,
      kantong: 0,
      jumlah_tx: 0,
      omzet: 0,
      modal_jual: 0,
      untung_jual: 0,
      tagihan_terbayar_masuk: 0,
      modal_dari_masuk: 0,
      untung_dari_masuk: 0,
      kembalian_pending_baru: 0,
      kembalian_dibalikin_tgl: 0,
      sedekah_masuk: 0,
      sedekah_keluar: 0,
      piutang_baru: 0,
      kas_bersih: 0,
    };

    const bizName = state.data.pengaturan.nama_usaha || 'Beras Zakat';
    const printSub = isHarian
      ? 'Rekap Harian: ' + U.formatDateId(state.selectedDate)
      : 'Akumulasi Keseluruhan s.d. ' + U.formatDateId(today);

    const kpiHtml = isHarian
      ? (
        '<div class="grid-4">' +
          kpiCard('accent-emerald', 'Uang Fisik Masuk Bersih', U.formatRupiah(day.kas_bersih),
            'Pelunasan ikut dihitung di tgl bayar') +
          kpiCard('accent-ok', 'Untung dari Uang Masuk', U.formatRupiah(day.untung_dari_masuk),
            'Untung jual hari ini: ' + U.formatRupiah(day.untung_jual)) +
          kpiCard('accent-amber', 'Kembalian Belum Dibalikin', U.formatRupiah(day.kembalian_pending_baru),
            'Dibalikin hari ini: ' + U.formatRupiah(day.kembalian_dibalikin_tgl)) +
          kpiCard('accent-gold', 'Kembalian Jadi Sedekah', U.formatRupiah(day.sedekah_masuk),
            'Disalurkan hari ini: ' + U.formatRupiah(day.sedekah_keluar)) +
        '</div>' +
        '<div class="grid-4 section-gap">' +
          kpiCard('', 'Beras Terjual', U.formatNumber(day.kantong) + ' kantong',
            day.jumlah_tx + ' transaksi tercatat') +
          kpiCard('', 'Omzet Penjualan', U.formatRupiah(day.omzet),
            'Modal jual: ' + U.formatRupiah(day.modal_jual)) +
          kpiCard('', 'Modal dari Uang Masuk', U.formatRupiah(day.modal_dari_masuk),
            'Masuk tagihan: ' + U.formatRupiah(day.tagihan_terbayar_masuk)) +
          kpiCard(day.piutang_baru > 0 ? 'accent-danger' : '', 'Piutang Baru Hari Ini',
            U.formatRupiah(day.piutang_baru), 'Belum dilunasi dari tgl ini') +
        '</div>'
      )
      : (
        '<div class="grid-4">' +
          kpiCard('accent-emerald', 'Uang Fisik di Laci', U.formatRupiah(t.uangFisikSeharusnya),
            'Seharusnya ada di tangan') +
          kpiCard('accent-ok', 'Untung (Sudah Masuk)', U.formatRupiah(t.untungTerbayar),
            'Total untung jual: ' + U.formatRupiah(t.untung)) +
          kpiCard('accent-amber', 'Total Kembalian Tertunda', U.formatRupiah(t.kembalianPending),
            d.kembalianPendingList.length + ' orang belum ambil') +
          kpiCard('accent-gold', 'Saldo Sedekah', U.formatRupiah(t.saldoSedekah),
            'Terkumpul ' + U.formatRupiah(t.sedekahMasuk) + ' · Keluar ' + U.formatRupiah(t.sedekahKeluar)) +
        '</div>' +
        '<div class="grid-4 section-gap">' +
          kpiCard('', 'Total Beras Terjual', U.formatNumber(d.stok.terjual) + ' kantong',
            'Sisa stok: ' + U.formatNumber(d.stok.sisa) + ' kantong') +
          kpiCard('', 'Total Omzet', U.formatRupiah(t.omzet),
            d.enrichedTx.length + ' transaksi total') +
          kpiCard('', 'Modal (Sudah Masuk)', U.formatRupiah(t.modalTerbayar),
            'Total modal jual: ' + U.formatRupiah(t.modal)) +
          kpiCard(t.piutang > 0 ? 'accent-danger' : '', 'Total Piutang',
            U.formatRupiah(t.piutang), d.piutangList.length + ' transaksi belum lunas') +
        '</div>'
      );

    // Pos pemisahan uang di laci (selalu menampilkan posisi uang riil saat ini)
    const cashSum = Math.max(1, t.uangFisikSeharusnya);
    const pModal = Math.max(0, (t.modalTerbayar / cashSum) * 100);
    const pUntung = Math.max(0, (t.untungTerbayar / cashSum) * 100);
    const pKemb = Math.max(0, (t.kembalianPending / cashSum) * 100);
    const pSed = Math.max(0, (t.saldoSedekah / cashSum) * 100);

    const dailyRowsHtml = d.dailyDesc.length === 0
      ? '<tr><td colspan="8" class="empty-state"><strong>Belum ada transaksi</strong>Mulai catat penjualan lewat menu Kasir.</td></tr>'
      : d.dailyDesc.map(function (r) {
          const activeClass = isHarian && r.tanggal === state.selectedDate ? 'row-active' : '';
          return (
            '<tr class="clickable ' + activeClass + '" data-pick-date="' + r.tanggal + '">' +
              '<td><div class="cell-main">' + U.formatDateShort(r.tanggal) + '</div><div class="cell-sub">' + r.jumlah_tx + ' transaksi</div></td>' +
              '<td class="num">' + U.formatNumber(r.kantong) + '</td>' +
              '<td class="num">' + U.formatRupiah(r.omzet) + '</td>' +
              '<td class="num">' + U.formatRupiah(r.untung_dari_masuk) + '</td>' +
              '<td class="num"><strong>' + U.formatRupiah(r.kas_bersih) + '</strong></td>' +
              '<td class="num">' + (r.sedekah_masuk || r.sedekah_keluar
                ? '<span style="color:var(--gold)">+' + U.formatRupiah(r.sedekah_masuk) + '</span>' +
                  (r.sedekah_keluar ? '<div class="cell-sub">-' + U.formatRupiah(r.sedekah_keluar) + '</div>' : '')
                : '-') + '</td>' +
              '<td class="num">' + U.formatNumber(r.akum_kantong) + '</td>' +
              '<td class="num"><strong>' + U.formatRupiah(r.akum_kas) + '</strong></td>' +
            '</tr>'
          );
        }).join('');

    dom.pageRoot.innerHTML =
      '<div class="print-only-header">' +
        '<h2>' + U.escapeHtml(bizName) + '</h2>' +
        '<p>' + U.escapeHtml(printSub) + ' · Dicetak ' + U.formatDateId(today) + '</p>' +
      '</div>' +

      '<div class="page-header no-print">' +
        '<div>' +
          '<h1 class="page-title">Rekap &amp; Balance</h1>' +
          '<p class="page-sub">Pisahkan uang modal, untung, kembalian tertunda, dan dana sedekah dengan jelas.</p>' +
        '</div>' +
        '<div class="header-tools">' +
          '<button type="button" class="btn btn-secondary" data-action="print">' + U.icon('printer', 16) + '<span>Cetak / PDF</span></button>' +
          '<button type="button" class="btn btn-primary" data-goto="kasir">+ Transaksi Baru</button>' +
        '</div>' +
      '</div>' +

      '<div class="filter-bar no-print">' +
        '<div class="seg-tabs">' +
          '<button type="button" class="seg-tab ' + (isHarian ? 'active' : '') + '" data-dash-mode="harian">Per Hari</button>' +
          '<button type="button" class="seg-tab ' + (!isHarian ? 'active' : '') + '" data-dash-mode="akumulasi">Akumulasi Total</button>' +
        '</div>' +
        (isHarian
          ? (
            '<button type="button" class="chip-btn ' + (state.selectedDate === today ? 'active' : '') + '" data-set-date="' + today + '">Hari Ini</button>' +
            '<button type="button" class="chip-btn ' + (state.selectedDate === yesterday ? 'active' : '') + '" data-set-date="' + yesterday + '">Kemarin</button>' +
            '<input id="dash-date-picker" class="input date-picker-inline" type="date" value="' + state.selectedDate + '" aria-label="Pilih tanggal" />'
          )
          : '') +
      '</div>' +

      kpiHtml +

      '<div class="card section-gap">' +
        '<div class="card-head">' +
          '<div>' +
            '<h2 class="card-title">4 Pos Uang di Laci Saat Ini (Akumulasi)</h2>' +
            '<p class="card-sub">Total uang fisik yang seharusnya kamu pegang: <strong>' + U.formatRupiah(t.uangFisikSeharusnya) + '</strong></p>' +
          '</div>' +
        '</div>' +
        '<div class="split-bar" role="img" aria-label="Proporsi pos uang">' +
          '<div class="split-seg seg-modal" style="width:' + pModal.toFixed(2) + '%"></div>' +
          '<div class="split-seg seg-untung" style="width:' + pUntung.toFixed(2) + '%"></div>' +
          '<div class="split-seg seg-kembalian" style="width:' + pKemb.toFixed(2) + '%"></div>' +
          '<div class="split-seg seg-sedekah" style="width:' + pSed.toFixed(2) + '%"></div>' +
        '</div>' +
        '<div class="legend-grid">' +
          legendItem('#4B5563', 'Modal Terkumpul', t.modalTerbayar) +
          legendItem('#1B4332', 'Untung Terkumpul', t.untungTerbayar) +
          legendItem('#C26520', 'Kembalian Tertunda', t.kembalianPending) +
          legendItem('#B8860B', 'Saldo Sedekah', t.saldoSedekah) +
        '</div>' +
      '</div>' +

      '<div class="grid-2 section-gap">' +
        '<div class="card">' +
          '<div class="card-head"><div><h2 class="card-title">Cek Balance Uang Fisik</h2><p class="card-sub">Modal restok di luar kas penjualan</p></div></div>' +
          '<div class="balance-row"><span>Tagihan Sudah Terbayar</span><strong class="num">' + U.formatRupiah(t.tagihanTerbayar) + '</strong></div>' +
          '<div class="balance-row"><span>+ Kembalian Belum Dibalikin</span><strong class="num">' + U.formatRupiah(t.kembalianPending) + '</strong></div>' +
          '<div class="balance-row"><span>+ Saldo Sedekah Belum Disalurkan</span><strong class="num">' + U.formatRupiah(t.saldoSedekah) + '</strong></div>' +
          '<div class="balance-row total"><span>Seharusnya Ada di Laci</span><strong class="num">' + U.formatRupiah(t.uangFisikSeharusnya) + '</strong></div>' +
          '<div class="balance-check-box no-print">' +
            '<label class="field-label" for="check-fisik-uang">Cocokkan uang fisik di dompet/laci</label>' +
            '<div class="input-rp-wrap"><span class="input-rp-prefix">Rp</span>' +
              '<input id="check-fisik-uang" class="input input-sm input-rp" type="text" inputmode="numeric" placeholder="Contoh: 100.000" value="' + U.escapeHtml(state.checkFisikUang) + '" />' +
            '</div>' +
            '<div id="res-fisik-uang"></div>' +
          '</div>' +
        '</div>' +

        '<div class="card">' +
          '<div class="card-head"><div><h2 class="card-title">Cek Balance Stok Beras</h2><p class="card-sub">Pastikan jumlah kantong klop</p></div></div>' +
          '<div class="balance-row"><span>Stok Awal &amp; Restok Masuk</span><strong class="num">' + U.formatNumber(d.stok.awalMasuk) + ' ktg</strong></div>' +
          '<div class="balance-row"><span>Koreksi Fisik</span><strong class="num">' + (d.stok.koreksi > 0 ? '+' : '') + U.formatNumber(d.stok.koreksi) + ' ktg</strong></div>' +
          '<div class="balance-row"><span>− Total Kantong Terjual</span><strong class="num">' + U.formatNumber(d.stok.terjual) + ' ktg</strong></div>' +
          '<div class="balance-row total"><span>Sisa Stok Seharusnya</span><strong class="num">' + U.formatNumber(d.stok.sisa) + ' ktg</strong></div>' +
          '<div class="balance-check-box no-print">' +
            '<label class="field-label" for="check-fisik-stok">Cocokkan hitungan kantong di rumah</label>' +
            '<input id="check-fisik-stok" class="input input-sm tabular" type="number" inputmode="numeric" placeholder="Contoh: 45" value="' + U.escapeHtml(state.checkFisikStok) + '" />' +
            '<div id="res-fisik-stok"></div>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="card section-gap">' +
        '<div class="card-head">' +
          '<div>' +
            '<h2 class="card-title">Rekap &amp; Akumulasi per Hari</h2>' +
            '<p class="card-sub">Klik baris tanggal untuk membuka detail hari tersebut.</p>' +
          '</div>' +
        '</div>' +
        '<div class="table-wrap">' +
          '<table class="data-table">' +
            '<thead><tr>' +
              '<th>Tanggal</th>' +
              '<th class="num">Ktg</th>' +
              '<th class="num">Omzet</th>' +
              '<th class="num">Untung Masuk</th>' +
              '<th class="num">Kas Bersih</th>' +
              '<th class="num">Sedekah</th>' +
              '<th class="num">Akum. Ktg</th>' +
              '<th class="num">Akum. Kas</th>' +
            '</tr></thead>' +
            '<tbody>' + dailyRowsHtml + '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>' +

      '<div class="card section-gap">' +
        '<div class="card-head">' +
          '<div>' +
            '<h2 class="card-title">' + (isHarian ? 'Transaksi Tanggal ' + U.formatDateId(state.selectedDate) : 'Semua Transaksi') + '</h2>' +
            '<p class="card-sub">Riwayat pembayaran, kembalian, dan tombol WhatsApp nota.</p>' +
          '</div>' +
        '</div>' +
        '<div class="search-row no-print">' +
          '<input id="tx-search" class="input input-sm" type="search" placeholder="Cari nama, no HP, atau alamat..." value="' + U.escapeHtml(state.txSearch) + '" />' +
          '<select id="tx-filter" class="select input-sm" style="width:auto;min-width:170px;">' +
            optionHtml('semua', 'Semua status', state.txFilter) +
            optionHtml('lunas', 'Lunas', state.txFilter) +
            optionHtml('kurang', 'Kurang / Belum Bayar', state.txFilter) +
            optionHtml('pending_kembali', 'Ada Kembalian Tertunda', state.txFilter) +
            optionHtml('sedekah', 'Ada Sedekah', state.txFilter) +
          '</select>' +
        '</div>' +
        '<div id="tx-list-wrap"></div>' +
      '</div>';

    // Bind kontrol dashboard tanpa re-render penuh saat mengetik
    const dp = document.getElementById('dash-date-picker');
    if (dp) {
      dp.addEventListener('change', function () {
        if (dp.value) {
          state.selectedDate = dp.value;
          renderDashboard();
        }
      });
    }

    const chkUang = document.getElementById('check-fisik-uang');
    if (chkUang) {
      U.attachRupiahInput(chkUang, function (_, formatted) {
        state.checkFisikUang = formatted;
        updateCheckFisikUang();
      });
      updateCheckFisikUang();
    }

    const chkStok = document.getElementById('check-fisik-stok');
    if (chkStok) {
      chkStok.addEventListener('input', function () {
        state.checkFisikStok = chkStok.value;
        updateCheckFisikStok();
      });
      updateCheckFisikStok();
    }

    const txSearch = document.getElementById('tx-search');
    if (txSearch) {
      txSearch.addEventListener('input', function () {
        state.txSearch = txSearch.value;
        renderDashboardTxTable();
      });
    }

    const txFilter = document.getElementById('tx-filter');
    if (txFilter) {
      txFilter.addEventListener('change', function () {
        state.txFilter = txFilter.value;
        renderDashboardTxTable();
      });
    }

    renderDashboardTxTable();
  }

  function updateCheckFisikUang() {
    const out = document.getElementById('res-fisik-uang');
    if (!out) return;
    if (!state.checkFisikUang) { out.innerHTML = ''; return; }
    const aktual = U.parseRupiah(state.checkFisikUang);
    const target = state.derived.totals.uangFisikSeharusnya;
    const diff = aktual - target;
    if (diff === 0) {
      out.innerHTML = '<div class="balance-result ok">Klop. Uang fisik pas dengan catatan.</div>';
    } else if (diff > 0) {
      out.innerHTML = '<div class="balance-result warn">Lebih ' + U.formatRupiah(diff) + ' dari catatan. Cek ada transaksi/kembalian yang belum tercatat.</div>';
    } else {
      out.innerHTML = '<div class="balance-result err">Kurang ' + U.formatRupiah(Math.abs(diff)) + ' dari catatan. Cek kembalian atau penyaluran yang belum dicatat.</div>';
    }
  }

  function updateCheckFisikStok() {
    const out = document.getElementById('res-fisik-stok');
    if (!out) return;
    if (state.checkFisikStok === '') { out.innerHTML = ''; return; }
    const aktual = parseInt(state.checkFisikStok, 10);
    if (isNaN(aktual)) { out.innerHTML = ''; return; }
    const target = state.derived.stok.sisa;
    const diff = aktual - target;
    if (diff === 0) {
      out.innerHTML = '<div class="balance-result ok">Klop. Jumlah kantong pas dengan catatan.</div>';
    } else if (diff > 0) {
      out.innerHTML = '<div class="balance-result warn">Lebih ' + diff + ' kantong dari catatan. Cek ada penjualan/restok yang belum diinput.</div>';
    } else {
      out.innerHTML = '<div class="balance-result err">Kurang ' + Math.abs(diff) + ' kantong dari catatan. Cek kantong rusak atau transaksi belum tercatat.</div>';
    }
  }

  function renderDashboardTxTable() {
    const wrap = document.getElementById('tx-list-wrap');
    if (!wrap) return;
    const isHarian = state.dashMode === 'harian';
    const q = state.txSearch.trim().toLowerCase();

    const list = state.derived.enrichedTx.filter(function (tx) {
      if (isHarian && tx.tanggal !== state.selectedDate) return false;
      if (state.txFilter === 'lunas' && tx.status_bayar !== 'lunas') return false;
      if (state.txFilter === 'kurang' && tx.status_bayar === 'lunas') return false;
      if (state.txFilter === 'pending_kembali' && tx.pending_change <= 0) return false;
      if (state.txFilter === 'sedekah' && tx.sedekah_total <= 0) return false;
      if (q) {
        const hay = [tx.nama_pembeli, tx.no_hp, tx.alamat, tx.catatan].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (list.length === 0) {
      wrap.innerHTML = '<div class="empty-state"><strong>Tidak ada transaksi yang cocok</strong>Ubah filter tanggal atau kata kunci pencarian.</div>';
      return;
    }

    const rows = list.map(function (tx) {
      const bayarBadge =
        tx.status_bayar === 'lunas'
          ? '<span class="badge badge-ok">Lunas</span>'
          : tx.status_bayar === 'kurang_bayar'
            ? '<span class="badge badge-danger">Kurang ' + U.formatRupiah(tx.sisa_piutang) + '</span>'
            : '<span class="badge badge-danger">Belum Bayar</span>';

      const kembBadges = [];
      if (tx.pending_change > 0) {
        kembBadges.push('<span class="badge badge-amber">Kembali ' + U.formatRupiah(tx.pending_change) + '</span>');
      }
      if (tx.sedekah_total > 0) {
        kembBadges.push('<span class="badge badge-gold">Sedekah ' + U.formatRupiah(tx.sedekah_total) + '</span>');
      }

      return (
        '<tr>' +
          '<td>' +
            '<div class="cell-main">' + U.escapeHtml(tx.nama_pembeli) + '</div>' +
            '<div class="cell-sub">' + U.formatDateShort(tx.tanggal) +
              (tx.alamat ? ' · ' + U.escapeHtml(tx.alamat) : '') +
              (tx.no_hp ? ' · ' + U.escapeHtml(tx.no_hp) : '') +
            '</div>' +
          '</td>' +
          '<td class="num">' + tx.jumlah_kantong + ' ktg</td>' +
          '<td class="num">' +
            '<strong>' + U.formatRupiah(tx.total_tagihan) + '</strong>' +
            '<div class="cell-sub">Masuk ' + U.formatRupiah(tx.total_masuk) + '</div>' +
          '</td>' +
          '<td>' +
            '<div style="display:flex;flex-wrap:wrap;gap:4px;">' + bayarBadge + kembBadges.join('') + '</div>' +
          '</td>' +
          '<td class="no-print">' +
            '<div class="row-actions">' +
              '<button type="button" class="btn btn-ghost btn-sm" data-open-detail="' + tx.id + '" title="Lihat detail">' + U.icon('eye', 14) + '<span>Detail</span></button>' +
              (tx.sisa_piutang > 0
                ? '<button type="button" class="btn btn-secondary btn-sm" data-open-pay="' + tx.id + '">Bayar</button>'
                : '') +
            '</div>' +
          '</td>' +
        '</tr>'
      );
    }).join('');

    wrap.innerHTML =
      '<div class="table-wrap"><table class="data-table">' +
        '<thead><tr>' +
          '<th>Pembeli</th>' +
          '<th class="num">Qty</th>' +
          '<th class="num">Tagihan</th>' +
          '<th>Status</th>' +
          '<th class="num no-print">Aksi</th>' +
        '</tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
      '</table></div>';
  }

  /* -------------------- HALAMAN 2: KASIR -------------------- */

  function renderKasir() {
    const cfg = state.data.pengaturan;
    const dr = state.kasirDraft;
    const untungPerKtg = (cfg.harga_jual_satuan || 0) - (cfg.harga_modal_satuan || 0);

    dom.pageRoot.innerHTML =
      '<div class="page-header">' +
        '<div>' +
          '<h1 class="page-title">Kasir Penjualan</h1>' +
          '<p class="page-sub">Catat pembelian cepat. Kembalian tertunda &amp; sedekah otomatis terpisah.</p>' +
        '</div>' +
      '</div>' +

      '<div id="k-price-strip" class="price-strip"></div>' +

      '<div class="kasir-grid">' +
        '<form id="kasir-form" class="card" autocomplete="off">' +
          '<div class="field-row">' +
            '<div class="field">' +
              '<label class="field-label" for="k-tanggal">Tanggal</label>' +
              '<input id="k-tanggal" class="input" type="date" value="' + U.escapeHtml(dr.tanggal) + '" required />' +
            '</div>' +
            '<div class="field autocomplete-wrap">' +
              '<label class="field-label" for="k-nama">Nama Pembeli</label>' +
              '<input id="k-nama" class="input" type="text" placeholder="Contoh: Pak Firin" value="' + U.escapeHtml(dr.nama) + '" required />' +
              '<div id="k-ac-list" class="ac-list" hidden></div>' +
            '</div>' +
          '</div>' +

          '<div class="field-row">' +
            '<div class="field">' +
              '<label class="field-label" for="k-hp">No. HP / WhatsApp <span class="field-opt">(opsional)</span></label>' +
              '<input id="k-hp" class="input" type="tel" inputmode="tel" placeholder="0812xxxx" value="' + U.escapeHtml(dr.hp) + '" />' +
            '</div>' +
            '<div class="field">' +
              '<label class="field-label" for="k-alamat">Alamat / Blok <span class="field-opt">(opsional)</span></label>' +
              '<input id="k-alamat" class="input" type="text" placeholder="RT 02 / Gang Melati" value="' + U.escapeHtml(dr.alamat) + '" />' +
            '</div>' +
          '</div>' +

          '<div class="field">' +
            '<label class="field-label" for="k-qty">Jumlah Kantong</label>' +
            '<div class="stepper">' +
              '<button type="button" class="stepper-btn" data-qty-delta="-1" aria-label="Kurang 1">−</button>' +
              '<input id="k-qty" class="input stepper-input" type="number" min="1" step="1" inputmode="numeric" value="' + dr.qty + '" required />' +
              '<button type="button" class="stepper-btn" data-qty-delta="1" aria-label="Tambah 1">+</button>' +
            '</div>' +
            '<div class="quick-chips">' +
              [1, 2, 3, 5, 10, 20].map(function (n) {
                return '<button type="button" class="quick-chip" data-qty-set="' + n + '">' + n + ' ktg</button>';
              }).join('') +
            '</div>' +
          '</div>' +

          '<div class="bill-banner">' +
            '<div><div class="bill-label">Total Tagihan</div><div id="k-bill-sub" class="cell-sub"></div></div>' +
            '<div id="k-bill-amount" class="bill-amount">Rp0</div>' +
          '</div>' +

          '<div class="field">' +
            '<label class="field-label" for="k-uang">Uang yang Diterima</label>' +
            '<div class="input-rp-wrap">' +
              '<span class="input-rp-prefix">Rp</span>' +
              '<input id="k-uang" class="input input-rp input-rp-lg" type="text" inputmode="numeric" placeholder="0" value="' + (dr.uang > 0 ? U.formatRupiahInput(dr.uang) : '') + '" />' +
            '</div>' +
            '<div class="quick-chips">' +
              '<button type="button" class="quick-chip" data-pay-set="0">Belum Bayar</button>' +
              '<button type="button" class="quick-chip" data-pay-set="pas">Uang Pas</button>' +
              '<button type="button" class="quick-chip" data-pay-set="50000">Rp50.000</button>' +
              '<button type="button" class="quick-chip" data-pay-set="100000">Rp100.000</button>' +
              '<button type="button" class="quick-chip" data-pay-add="5000">+Rp5.000</button>' +
              '<button type="button" class="quick-chip" data-pay-add="10000">+Rp10.000</button>' +
            '</div>' +
          '</div>' +

          '<div id="k-pay-feedback"></div>' +

          '<div id="k-change-panel" class="change-panel" hidden>' +
            '<div class="change-panel-head">' +
              '<span class="change-panel-title">Ada Kembalian</span>' +
              '<span id="k-change-amount" class="change-panel-amount">Rp0</span>' +
            '</div>' +
            '<div class="radio-cards">' +
              radioCard('k_status', 'langsung_dibalikin', dr.statusKembalian === 'langsung_dibalikin',
                'Langsung dibalikin', 'Uang kembalian langsung diberikan saat ini.') +
              radioCard('k_status', 'belum_dibalikin', dr.statusKembalian === 'belum_dibalikin',
                'Belum dibalikin ("nanti ya")', 'Masuk daftar Tanggungan, uang fisik tetap di laci.') +
              radioCard('k_status', 'jadi_sedekah', dr.statusKembalian === 'jadi_sedekah',
                'Dijadikan sedekah', 'Masuk pos Saldo Sedekah untuk disalurkan nanti.') +
            '</div>' +
          '</div>' +

          '<div class="field" style="margin-top:14px;">' +
            '<label class="field-label" for="k-catatan">Catatan <span class="field-opt">(opsional)</span></label>' +
            '<input id="k-catatan" class="input" type="text" placeholder="Contoh: titip tetangga / bayar besok" value="' + U.escapeHtml(dr.catatan) + '" />' +
          '</div>' +

          '<button id="k-submit" type="submit" class="btn btn-primary btn-lg btn-block">Simpan Transaksi</button>' +
          '<div class="field-help" style="text-align:center;margin-top:8px;">Harga tersimpan tetap: modal ' + U.formatRupiah(cfg.harga_modal_satuan) + ' · untung ' + U.formatRupiah(untungPerKtg) + '/ktg</div>' +
        '</form>' +

        '<div>' +
          '<div class="card receipt-card">' +
            '<div class="card-head"><h2 class="card-title">Ringkasan Masuk Laci</h2><span class="badge badge-neutral">Live</span></div>' +
            '<div id="k-live-summary"></div>' +
          '</div>' +

          '<div class="card section-gap">' +
            '<div class="card-head"><h2 class="card-title">5 Transaksi Terakhir</h2></div>' +
            '<div id="k-recent-list"></div>' +
          '</div>' +
        '</div>' +
      '</div>';

    updateKasirTopStrip();
    bindKasirForm();
    updateKasirSummary();
    renderKasirRecent();
  }

  function updateKasirTopStrip() {
    const el = document.getElementById('k-price-strip');
    if (!el || !state.data) return;
    const cfg = state.data.pengaturan;
    const margin = (cfg.harga_jual_satuan || 0) - (cfg.harga_modal_satuan || 0);
    const sisa = state.derived.stok.sisa;
    el.innerHTML =
      '<span>Harga aktif: <strong>' + U.formatRupiah(cfg.harga_jual_satuan) + '/kantong</strong> (untung ' + U.formatRupiah(margin) + ')</span>' +
      '<span>Sisa stok: <strong style="color:' + (sisa <= 5 ? 'var(--danger)' : 'inherit') + '">' + U.formatNumber(sisa) + ' kantong</strong></span>';
  }

  function bindKasirForm() {
    const form = document.getElementById('kasir-form');
    const elTanggal = document.getElementById('k-tanggal');
    const elNama = document.getElementById('k-nama');
    const elHp = document.getElementById('k-hp');
    const elAlamat = document.getElementById('k-alamat');
    const elQty = document.getElementById('k-qty');
    const elUang = document.getElementById('k-uang');
    const elCat = document.getElementById('k-catatan');
    const acList = document.getElementById('k-ac-list');

    elTanggal.addEventListener('change', function () { state.kasirDraft.tanggal = elTanggal.value; });
    elHp.addEventListener('input', function () { state.kasirDraft.hp = elHp.value; });
    elAlamat.addEventListener('input', function () { state.kasirDraft.alamat = elAlamat.value; });
    elCat.addEventListener('input', function () { state.kasirDraft.catatan = elCat.value; });

    elNama.addEventListener('input', function () {
      state.kasirDraft.nama = elNama.value;
      renderBuyerAutocomplete(elNama.value);
      updateKasirSummary();
    });
    elNama.addEventListener('focus', function () {
      if (elNama.value.trim()) renderBuyerAutocomplete(elNama.value);
    });
    document.addEventListener('click', function onDocClick(ev) {
      if (!document.getElementById('k-ac-list')) {
        document.removeEventListener('click', onDocClick);
        return;
      }
      if (!ev.target.closest('.autocomplete-wrap')) {
        acList.hidden = true;
      }
    });

    elQty.addEventListener('input', function () {
      state.kasirDraft.qty = Math.max(0, parseInt(elQty.value, 10) || 0);
      updateKasirSummary();
    });

    U.attachRupiahInput(elUang, function (num) {
      state.kasirDraft.uang = num;
      updateKasirSummary();
    });

    form.querySelectorAll('input[name="k_status"]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        if (radio.checked) {
          state.kasirDraft.statusKembalian = radio.value;
          updateKasirSummary();
        }
      });
    });

    form.addEventListener('click', function (e) {
      const qDelta = e.target.closest('[data-qty-delta]');
      if (qDelta) {
        const next = Math.max(1, (parseInt(elQty.value, 10) || 0) + parseInt(qDelta.getAttribute('data-qty-delta'), 10));
        elQty.value = next;
        state.kasirDraft.qty = next;
        updateKasirSummary();
        return;
      }
      const qSet = e.target.closest('[data-qty-set]');
      if (qSet) {
        const next = parseInt(qSet.getAttribute('data-qty-set'), 10);
        elQty.value = next;
        state.kasirDraft.qty = next;
        updateKasirSummary();
        return;
      }
      const pSet = e.target.closest('[data-pay-set]');
      if (pSet) {
        const val = pSet.getAttribute('data-pay-set');
        const tagihan = (state.kasirDraft.qty || 0) * (state.data.pengaturan.harga_jual_satuan || 0);
        const amount = val === 'pas' ? tagihan : parseInt(val, 10);
        state.kasirDraft.uang = amount;
        elUang.value = amount > 0 ? U.formatRupiahInput(amount) : '';
        updateKasirSummary();
        return;
      }
      const pAdd = e.target.closest('[data-pay-add]');
      if (pAdd) {
        const next = (state.kasirDraft.uang || 0) + parseInt(pAdd.getAttribute('data-pay-add'), 10);
        state.kasirDraft.uang = next;
        elUang.value = U.formatRupiahInput(next);
        updateKasirSummary();
        return;
      }
      const acItem = e.target.closest('[data-ac-idx]');
      if (acItem) {
        const b = state.derived.buyers[parseInt(acItem.getAttribute('data-ac-idx'), 10)];
        if (b) {
          elNama.value = b.nama;
          elHp.value = b.no_hp;
          elAlamat.value = b.alamat;
          state.kasirDraft.nama = b.nama;
          state.kasirDraft.hp = b.no_hp;
          state.kasirDraft.alamat = b.alamat;
          acList.hidden = true;
          updateKasirSummary();
        }
      }
    });

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (state.busy) return;

      const nama = elNama.value.trim();
      const qty = parseInt(elQty.value, 10) || 0;
      const uang = U.parseRupiah(elUang.value);
      const tagihan = qty * (state.data.pengaturan.harga_jual_satuan || 0);

      if (!nama) { toast('Nama pembeli wajib diisi.', 'err'); elNama.focus(); return; }
      if (qty <= 0) { toast('Jumlah kantong harus lebih dari 0.', 'err'); elQty.focus(); return; }

      const statusKemb = uang > tagihan ? state.kasirDraft.statusKembalian : 'tidak_ada';
      const btn = document.getElementById('k-submit');
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      state.busy = true;

      try {
        const res = await Api.request('createTransaksi', {
          tanggal: elTanggal.value || U.getLocalToday(),
          nama_pembeli: nama,
          no_hp: elHp.value.trim(),
          alamat: elAlamat.value.trim(),
          jumlah_kantong: qty,
          uang_diterima: uang,
          status_kembalian: statusKemb,
          catatan: elCat.value.trim(),
        });

        applyData(res.data);
        updateChrome();
        toast(res.message || 'Transaksi tersimpan.', 'ok');
        if (res.peringatan_stok) {
          toast(res.peringatan_stok, 'warn');
        }

        // Reset form untuk pembeli berikutnya (tanggal tetap)
        state.kasirDraft = {
          tanggal: elTanggal.value || U.getLocalToday(),
          nama: '',
          hp: '',
          alamat: '',
          qty: 1,
          uang: 0,
          statusKembalian: 'belum_dibalikin',
          catatan: '',
        };
        elNama.value = '';
        elHp.value = '';
        elAlamat.value = '';
        elQty.value = '1';
        elUang.value = '';
        elCat.value = '';
        const defRadio = form.querySelector('input[name="k_status"][value="belum_dibalikin"]');
        if (defRadio) defRadio.checked = true;

        updateKasirTopStrip();
        updateKasirSummary();
        renderKasirRecent();
        elNama.focus();
      } catch (err) {
        if (err.code === 'INVALID_PIN') {
          Api.clearPin();
          showPinScreen('PIN tidak valid. Silakan masuk ulang.');
          return;
        }
        toast(err.message || 'Gagal menyimpan transaksi.', 'err');
      } finally {
        state.busy = false;
        btn.disabled = false;
        btn.textContent = 'Simpan Transaksi';
      }
    });
  }

  function renderBuyerAutocomplete(query) {
    const acList = document.getElementById('k-ac-list');
    if (!acList) return;
    const q = String(query || '').trim().toLowerCase();
    if (!q) { acList.hidden = true; return; }

    const matches = [];
    state.derived.buyers.forEach(function (b, idx) {
      if (b.nama.toLowerCase().includes(q) && matches.length < 6) {
        matches.push({ b: b, idx: idx });
      }
    });
    if (matches.length === 0) { acList.hidden = true; return; }

    acList.innerHTML = matches.map(function (m) {
      const meta = [m.b.no_hp, m.b.alamat].filter(Boolean).join(' · ') || 'Pembeli sebelumnya';
      return (
        '<button type="button" class="ac-item" data-ac-idx="' + m.idx + '">' +
          '<div class="ac-name">' + U.escapeHtml(m.b.nama) + '</div>' +
          '<div class="ac-meta">' + U.escapeHtml(meta) + '</div>' +
        '</button>'
      );
    }).join('');
    acList.hidden = false;
  }

  function updateKasirSummary() {
    const cfg = state.data.pengaturan;
    const qty = Math.max(0, state.kasirDraft.qty || 0);
    const tagihan = qty * (cfg.harga_jual_satuan || 0);
    const modal = qty * (cfg.harga_modal_satuan || 0);
    const uang = state.kasirDraft.uang || 0;
    const masuk = Math.min(uang, tagihan);
    const kurang = Math.max(0, tagihan - uang);
    const kemb = Math.max(0, uang - tagihan);

    document.getElementById('k-bill-sub').textContent =
      qty + ' kantong × ' + U.formatRupiah(cfg.harga_jual_satuan);
    document.getElementById('k-bill-amount').textContent = U.formatRupiah(tagihan);

    const feedback = document.getElementById('k-pay-feedback');
    const changePanel = document.getElementById('k-change-panel');
    const changeAmount = document.getElementById('k-change-amount');

    if (kemb > 0) {
      feedback.innerHTML = '';
      changePanel.hidden = false;
      changeAmount.textContent = U.formatRupiah(kemb);
    } else {
      changePanel.hidden = true;
      if (qty === 0) {
        feedback.innerHTML = '';
      } else if (uang === 0) {
        feedback.innerHTML = '<div class="alert alert-amber">Status: <strong>Belum Bayar</strong> — tercatat sebagai piutang ' + U.formatRupiah(tagihan) + '.</div>';
      } else if (kurang > 0) {
        feedback.innerHTML = '<div class="alert alert-danger">Kurang bayar. Sisa piutang <strong>' + U.formatRupiah(kurang) + '</strong> otomatis masuk menu Tanggungan.</div>';
      } else {
        feedback.innerHTML = '<div class="alert alert-ok">Uang pas — transaksi langsung <strong>Lunas</strong>.</div>';
      }
    }

    const st = kemb > 0 ? state.kasirDraft.statusKembalian : 'tidak_ada';
    const kasMasukLaci = st === 'langsung_dibalikin' ? masuk : uang;
    const modalMasuk = tagihan > 0
      ? (masuk >= tagihan ? modal : Math.round(masuk * (modal / tagihan)))
      : 0;
    const untungMasuk = masuk - modalMasuk;
    const kembPending = st === 'belum_dibalikin' ? kemb : 0;
    const sedekah = st === 'jadi_sedekah' ? kemb : 0;

    document.getElementById('k-live-summary').innerHTML =
      summaryRow('Pembeli', U.escapeHtml(state.kasirDraft.nama || '-')) +
      summaryRow('Total Tagihan', U.formatRupiah(tagihan)) +
      summaryRow('Pos Modal (terbayar)', U.formatRupiah(modalMasuk)) +
      summaryRow('Pos Untung (terbayar)', U.formatRupiah(untungMasuk)) +
      (kembPending > 0 ? summaryRow('Pos Kembalian Tertunda', U.formatRupiah(kembPending)) : '') +
      (sedekah > 0 ? summaryRow('Pos Sedekah', U.formatRupiah(sedekah)) : '') +
      (kurang > 0 ? summaryRow('Sisa Piutang', U.formatRupiah(kurang)) : '') +
      '<div class="summary-row highlight"><span>Uang Fisik Masuk Laci</span><strong>' + U.formatRupiah(kasMasukLaci) + '</strong></div>';
  }

  function renderKasirRecent() {
    const el = document.getElementById('k-recent-list');
    if (!el) return;
    const recent = state.derived.enrichedTx.slice(0, 5);
    if (recent.length === 0) {
      el.innerHTML = '<div class="empty-state" style="padding:14px 8px;">Belum ada transaksi tersimpan.</div>';
      return;
    }
    el.innerHTML = recent.map(function (tx) {
      const badge = tx.sisa_piutang > 0
        ? '<span class="badge badge-danger">Kurang ' + U.formatRupiah(tx.sisa_piutang) + '</span>'
        : tx.pending_change > 0
          ? '<span class="badge badge-amber">Kembali ' + U.formatRupiah(tx.pending_change) + '</span>'
          : tx.sedekah_total > 0
            ? '<span class="badge badge-gold">Sedekah</span>'
            : '<span class="badge badge-ok">Lunas</span>';
      return (
        '<div class="balance-row" style="align-items:flex-start;">' +
          '<div>' +
            '<div class="cell-main">' + U.escapeHtml(tx.nama_pembeli) + ' <span class="cell-sub">(' + tx.jumlah_kantong + ' ktg)</span></div>' +
            '<div class="cell-sub">' + U.formatDateShort(tx.tanggal) + ' · ' + U.formatRupiah(tx.total_tagihan) + '</div>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:6px;">' +
            badge +
            '<button type="button" class="btn btn-ghost btn-sm" data-open-detail="' + tx.id + '" title="Detail">' + U.icon('eye', 14) + '</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  /* -------------------- HALAMAN 3: TANGGUNGAN -------------------- */

  function renderTanggungan() {
    const d = state.derived;
    const isPiutang = state.tanggunganTab === 'piutang';

    dom.pageRoot.innerHTML =
      '<div class="page-header">' +
        '<div>' +
          '<h1 class="page-title">Daftar Tanggungan</h1>' +
          '<p class="page-sub">Kelola pembayaran kurang/belum bayar dan kembalian pembeli yang tertunda.</p>' +
        '</div>' +
      '</div>' +

      '<div class="filter-bar">' +
        '<div class="seg-tabs">' +
          '<button type="button" class="seg-tab ' + (isPiutang ? 'active' : '') + '" data-tang-tab="piutang">' +
            'Belum Lunas <span class="tab-count">' + d.piutangList.length + '</span>' +
          '</button>' +
          '<button type="button" class="seg-tab ' + (!isPiutang ? 'active' : '') + '" data-tang-tab="kembalian">' +
            'Kembalian Belum Dibalikin <span class="tab-count">' + d.kembalianPendingList.length + '</span>' +
          '</button>' +
        '</div>' +
      '</div>' +

      '<div class="search-row">' +
        '<input id="tang-search" class="input" type="search" placeholder="Cari nama, no HP, atau alamat..." value="' + U.escapeHtml(state.tangSearch) + '" />' +
      '</div>' +

      '<div id="tang-list-wrap"></div>';

    const input = document.getElementById('tang-search');
    input.addEventListener('input', function () {
      state.tangSearch = input.value;
      renderTanggunganList();
    });
    renderTanggunganList();
  }

  function renderTanggunganList() {
    const wrap = document.getElementById('tang-list-wrap');
    if (!wrap) return;
    const q = state.tangSearch.trim().toLowerCase();

    if (state.tanggunganTab === 'piutang') {
      const items = state.derived.piutangList.filter(function (tx) {
        if (!q) return true;
        return [tx.nama_pembeli, tx.no_hp, tx.alamat].join(' ').toLowerCase().includes(q);
      });
      if (items.length === 0) {
        wrap.innerHTML = '<div class="card empty-state"><strong>Tidak ada piutang tertunda</strong>Semua pembelian beras saat ini sudah lunas.</div>';
        return;
      }
      wrap.innerHTML = '<div class="obligation-list">' + items.map(function (tx) {
        const waMsg =
          "Assalamu'alaikum " + tx.nama_pembeli +
          ', izin mengingatkan transaksi beras zakat tgl ' + U.formatDateId(tx.tanggal) +
          ' (' + tx.jumlah_kantong + ' kantong, total ' + U.formatRupiah(tx.total_tagihan) +
          '). Sudah masuk ' + U.formatRupiah(tx.total_masuk) +
          ', sisa tagihan ' + U.formatRupiah(tx.sisa_piutang) + '. Terima kasih.';
        const waUrl = U.buildWaLink(tx.no_hp, waMsg);
        return (
          '<div class="obligation-card">' +
            '<div class="ob-info">' +
              '<div class="ob-name">' + U.escapeHtml(tx.nama_pembeli) + '</div>' +
              '<div class="ob-meta">' + U.formatDateId(tx.tanggal) + ' · ' + tx.jumlah_kantong + ' kantong · Tagihan ' + U.formatRupiah(tx.total_tagihan) + '</div>' +
              '<div class="ob-meta">Sudah masuk: <strong>' + U.formatRupiah(tx.total_masuk) + '</strong>' +
                (tx.alamat ? ' · ' + U.escapeHtml(tx.alamat) : '') +
                (tx.no_hp ? ' · ' + U.escapeHtml(tx.no_hp) : '') +
              '</div>' +
            '</div>' +
            '<div class="ob-right">' +
              '<div class="ob-amount">' + U.formatRupiah(tx.sisa_piutang) + '</div>' +
              '<div class="ob-actions">' +
                '<button type="button" class="btn btn-primary btn-sm" data-open-pay="' + tx.id + '">Catat Pelunasan</button>' +
                (waUrl
                  ? '<a class="btn btn-wa btn-sm" href="' + waUrl + '" target="_blank" rel="noopener">' + U.icon('wa', 14) + '<span>WhatsApp</span></a>'
                  : '') +
                '<button type="button" class="btn btn-ghost btn-sm" data-open-detail="' + tx.id + '">Detail</button>' +
              '</div>' +
            '</div>' +
          '</div>'
        );
      }).join('') + '</div>';
    } else {
      const items = state.derived.kembalianPendingList.filter(function (p) {
        if (!q) return true;
        return [p.nama_pembeli, p.no_hp, p.alamat].join(' ').toLowerCase().includes(q);
      });
      if (items.length === 0) {
        wrap.innerHTML = '<div class="card empty-state"><strong>Tidak ada kembalian tertunda</strong>Semua hak kembalian pembeli sudah selesai.</div>';
        return;
      }
      wrap.innerHTML = '<div class="obligation-list">' + items.map(function (p) {
        const waMsg =
          "Assalamu'alaikum " + p.nama_pembeli +
          ', izin menginfokan kembalian pembelian beras zakat tgl ' + U.formatDateId(p.tanggal_bayar) +
          ' sebesar ' + U.formatRupiah(p.nominal_kembalian) +
          ' masih kami simpan. Silakan bisa diambil kapan saja, atau kabari jika ingin disedekahkan. Terima kasih.';
        const waUrl = U.buildWaLink(p.no_hp, waMsg);
        return (
          '<div class="obligation-card is-change">' +
            '<div class="ob-info">' +
              '<div class="ob-name">' + U.escapeHtml(p.nama_pembeli) + '</div>' +
              '<div class="ob-meta">Transaksi tgl ' + U.formatDateId(p.tanggal_bayar) + ' · Bayar ' + U.formatRupiah(p.uang_diterima) + '</div>' +
              ((p.alamat || p.no_hp)
                ? '<div class="ob-meta">' + [p.alamat, p.no_hp].filter(Boolean).map(U.escapeHtml).join(' · ') + '</div>'
                : '') +
            '</div>' +
            '<div class="ob-right">' +
              '<div class="ob-amount">' + U.formatRupiah(p.nominal_kembalian) + '</div>' +
              '<div class="ob-actions">' +
                '<button type="button" class="btn btn-primary btn-sm" data-change-id="' + p.id + '" data-change-to="sudah_dibalikin">' + U.icon('check', 14) + '<span>Sudah Dibalikin</span></button>' +
                '<button type="button" class="btn btn-gold btn-sm" data-change-id="' + p.id + '" data-change-to="jadi_sedekah">Ubah ke Sedekah</button>' +
                (waUrl
                  ? '<a class="btn btn-wa btn-sm" href="' + waUrl + '" target="_blank" rel="noopener">' + U.icon('wa', 14) + '<span>WhatsApp</span></a>'
                  : '') +
              '</div>' +
            '</div>' +
          '</div>'
        );
      }).join('') + '</div>';
    }
  }

  /* -------------------- HALAMAN 4: SEDEKAH -------------------- */

  function renderSedekah() {
    const t = state.derived.totals;
    const sources = state.derived.sedekahSources;
    const disbursements = (state.data.penyaluran_sedekah || []).slice().sort(function (a, b) {
      return String(b.tanggal).localeCompare(String(a.tanggal));
    });
    const today = state.data.server_today || U.getLocalToday();

    dom.pageRoot.innerHTML =
      '<div class="page-header">' +
        '<div>' +
          '<h1 class="page-title">Amanah Sedekah</h1>' +
          '<p class="page-sub">Catatan transparan kembalian yang disedekahkan hingga penyalurannya.</p>' +
        '</div>' +
      '</div>' +

      '<div class="grid-3">' +
        kpiCard('accent-gold', 'Total Sedekah Terkumpul', U.formatRupiah(t.sedekahMasuk), sources.length + ' kembalian pembeli') +
        kpiCard('', 'Sudah Disalurkan', U.formatRupiah(t.sedekahKeluar), disbursements.length + ' kali penyaluran') +
        kpiCard('accent-emerald', 'Sisa Saldo Sedekah', U.formatRupiah(t.saldoSedekah), 'Masih di dalam laci saat ini') +
      '</div>' +

      '<div class="grid-2 section-gap">' +
        '<form id="sedekah-form" class="card" autocomplete="off">' +
          '<div class="card-head"><div><h2 class="card-title">Catat Penyaluran Sedekah</h2><p class="card-sub">Mengurangi saldo sedekah dan uang fisik di laci.</p></div></div>' +
          '<div class="field">' +
            '<label class="field-label" for="sd-tanggal">Tanggal Penyaluran</label>' +
            '<input id="sd-tanggal" class="input" type="date" value="' + today + '" required />' +
          '</div>' +
          '<div class="field">' +
            '<label class="field-label" for="sd-nominal">Nominal Disalurkan</label>' +
            '<div class="input-rp-wrap"><span class="input-rp-prefix">Rp</span>' +
              '<input id="sd-nominal" class="input input-rp" type="text" inputmode="numeric" placeholder="0" required />' +
            '</div>' +
            (t.saldoSedekah > 0
              ? '<div class="quick-chips"><button type="button" class="quick-chip" id="sd-fill-all">Salurkan Semua (' + U.formatRupiah(t.saldoSedekah) + ')</button></div>'
              : '<div class="field-help">Saldo sedekah saat ini Rp0.</div>') +
          '</div>' +
          '<div class="field">' +
            '<label class="field-label" for="sd-penerima">Penerima / Tujuan</label>' +
            '<input id="sd-penerima" class="input" type="text" placeholder="Contoh: Kotak Amal Masjid / Anak Yatim" required />' +
          '</div>' +
          '<div class="field">' +
            '<label class="field-label" for="sd-catatan">Catatan <span class="field-opt">(opsional)</span></label>' +
            '<input id="sd-catatan" class="input" type="text" placeholder="Keterangan tambahan" />' +
          '</div>' +
          '<button id="sd-submit" type="submit" class="btn btn-primary btn-block" ' + (t.saldoSedekah <= 0 ? 'disabled' : '') + '>Simpan Penyaluran</button>' +
        '</form>' +

        '<div class="card">' +
          '<div class="card-head"><h2 class="card-title">Riwayat Penyaluran</h2></div>' +
          (disbursements.length === 0
            ? '<div class="empty-state"><strong>Belum ada penyaluran</strong>Dana sedekah yang terkumpul akan tetap tercatat di saldo.</div>'
            : '<div class="table-wrap"><table class="data-table"><thead><tr><th>Tanggal</th><th>Penerima</th><th class="num">Nominal</th></tr></thead><tbody>' +
                disbursements.map(function (r) {
                  return '<tr>' +
                    '<td>' + U.formatDateShort(r.tanggal) + '</td>' +
                    '<td><div class="cell-main">' + U.escapeHtml(r.penerima_tujuan) + '</div>' +
                      (r.catatan ? '<div class="cell-sub">' + U.escapeHtml(r.catatan) + '</div>' : '') + '</td>' +
                    '<td class="num"><strong>' + U.formatRupiah(r.nominal) + '</strong></td>' +
                  '</tr>';
                }).join('') +
              '</tbody></table></div>') +
        '</div>' +
      '</div>' +

      '<div class="card section-gap">' +
        '<div class="card-head"><div><h2 class="card-title">Sumber Dana Sedekah</h2><p class="card-sub">Daftar kembalian pembeli yang dialihkan menjadi sedekah.</p></div></div>' +
        (sources.length === 0
          ? '<div class="empty-state"><strong>Belum ada sedekah dari kembalian</strong></div>'
          : '<div class="table-wrap"><table class="data-table"><thead><tr><th>Tanggal Efektif</th><th>Pembeli</th><th>Tgl Transaksi</th><th class="num">Nominal</th></tr></thead><tbody>' +
              sources.map(function (s) {
                return '<tr>' +
                  '<td>' + U.formatDateShort(s.tanggal_efektif) + '</td>' +
                  '<td><div class="cell-main">' + U.escapeHtml(s.nama_pembeli) + '</div></td>' +
                  '<td>' + U.formatDateShort(s.tanggal_bayar) + '</td>' +
                  '<td class="num" style="color:var(--gold);"><strong>' + U.formatRupiah(s.nominal_kembalian) + '</strong></td>' +
                '</tr>';
              }).join('') +
            '</tbody></table></div>') +
      '</div>';

    const sdNom = document.getElementById('sd-nominal');
    U.attachRupiahInput(sdNom);
    const fillAll = document.getElementById('sd-fill-all');
    if (fillAll) {
      fillAll.addEventListener('click', function () {
        sdNom.value = U.formatRupiahInput(t.saldoSedekah);
      });
    }

    document.getElementById('sedekah-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      if (state.busy) return;
      const nominal = U.parseRupiah(sdNom.value);
      const penerima = document.getElementById('sd-penerima').value.trim();
      if (nominal <= 0) { toast('Nominal harus lebih dari Rp0.', 'err'); return; }
      if (nominal > t.saldoSedekah) { toast('Nominal melebihi saldo sedekah saat ini.', 'err'); return; }
      if (!penerima) { toast('Penerima/tujuan wajib diisi.', 'err'); return; }

      const btn = document.getElementById('sd-submit');
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      state.busy = true;
      try {
        const res = await Api.request('addSedekah', {
          tanggal: document.getElementById('sd-tanggal').value || today,
          nominal: nominal,
          penerima_tujuan: penerima,
          catatan: document.getElementById('sd-catatan').value.trim(),
        });
        applyData(res.data);
        updateChrome();
        toast(res.message, 'ok');
        renderSedekah();
      } catch (err) {
        if (err.code === 'INVALID_PIN') { Api.clearPin(); showPinScreen('PIN tidak valid.'); return; }
        toast(err.message || 'Gagal mencatat penyaluran.', 'err');
        btn.disabled = false;
        btn.textContent = 'Simpan Penyaluran';
      } finally {
        state.busy = false;
      }
    });
  }

  /* -------------------- HALAMAN 5: STOK & PENGATURAN -------------------- */

  function renderStok() {
    const s = state.derived.stok;
    const cfg = state.data.pengaturan;
    const today = state.data.server_today || U.getLocalToday();
    const stokHist = (state.data.stok_beras || []).slice().sort(function (a, b) {
      return String(b.tanggal).localeCompare(String(a.tanggal));
    });

    dom.pageRoot.innerHTML =
      '<div class="page-header">' +
        '<div>' +
          '<h1 class="page-title">Stok &amp; Pengaturan</h1>' +
          '<p class="page-sub">Catat stok awal, restok (modal terpisah), koreksi fisik, dan pengaturan harga.</p>' +
        '</div>' +
      '</div>' +

      '<div class="grid-3">' +
        kpiCard('', 'Total Stok Masuk', U.formatNumber(s.awalMasuk) + ' kantong', 'Koreksi fisik: ' + (s.koreksi > 0 ? '+' : '') + U.formatNumber(s.koreksi)) +
        kpiCard('', 'Total Terjual', U.formatNumber(s.terjual) + ' kantong', 'Semua transaksi tercatat') +
        kpiCard(s.sisa <= 5 ? 'accent-danger' : 'accent-emerald', 'Sisa Stok Seharusnya', U.formatNumber(s.sisa) + ' kantong', 'Cocokkan dengan fisik di rumah') +
      '</div>' +

      '<div class="grid-2 section-gap">' +
        '<form id="stok-form" class="card" autocomplete="off">' +
          '<div class="card-head"><div><h2 class="card-title">Catat Stok Beras</h2><p class="card-sub">Modal restok tidak memotong uang laci penjualan.</p></div></div>' +
          '<div class="field-row">' +
            '<div class="field">' +
              '<label class="field-label" for="st-tanggal">Tanggal</label>' +
              '<input id="st-tanggal" class="input" type="date" value="' + today + '" required />' +
            '</div>' +
            '<div class="field">' +
              '<label class="field-label" for="st-tipe">Jenis Pencatatan</label>' +
              '<select id="st-tipe" class="select">' +
                '<option value="awal">Stok Awal</option>' +
                '<option value="masuk" selected>Restok Masuk</option>' +
                '<option value="koreksi">Koreksi Fisik (+ / −)</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div class="field">' +
            '<label class="field-label" for="st-qty">Jumlah Kantong</label>' +
            '<div id="st-sign-wrap" class="sign-toggle" hidden>' +
              '<button type="button" class="chip-btn ' + (state.stokSign === 'plus' ? 'active' : '') + '" data-stok-sign="plus">Tambah (+)</button>' +
              '<button type="button" class="chip-btn ' + (state.stokSign === 'minus' ? 'active' : '') + '" data-stok-sign="minus">Kurang (−)</button>' +
            '</div>' +
            '<input id="st-qty" class="input tabular" type="number" min="1" step="1" inputmode="numeric" placeholder="Contoh: 50" required />' +
          '</div>' +
          '<div class="field">' +
            '<label class="field-label" for="st-catatan">Catatan <span class="field-opt">(opsional)</span></label>' +
            '<input id="st-catatan" class="input" type="text" placeholder="Contoh: kulakan tahap 2 / 1 kantong robek" />' +
          '</div>' +
          '<button id="st-submit" type="submit" class="btn btn-primary btn-block">Simpan Stok</button>' +
        '</form>' +

        '<form id="cfg-form" class="card" autocomplete="off">' +
          '<div class="card-head"><div><h2 class="card-title">Pengaturan Usaha &amp; Harga</h2><p class="card-sub">Perubahan harga hanya berlaku untuk transaksi baru.</p></div></div>' +
          '<div class="field">' +
            '<label class="field-label" for="set-nama">Nama Usaha</label>' +
            '<input id="set-nama" class="input" type="text" value="' + U.escapeHtml(cfg.nama_usaha) + '" required />' +
          '</div>' +
          '<div class="field-row">' +
            '<div class="field">' +
              '<label class="field-label" for="set-modal">Harga Modal / Kantong</label>' +
              '<div class="input-rp-wrap"><span class="input-rp-prefix">Rp</span>' +
                '<input id="set-modal" class="input input-rp" type="text" inputmode="numeric" value="' + U.formatRupiahInput(cfg.harga_modal_satuan) + '" required />' +
              '</div>' +
            '</div>' +
            '<div class="field">' +
              '<label class="field-label" for="set-jual">Harga Jual / Kantong</label>' +
              '<div class="input-rp-wrap"><span class="input-rp-prefix">Rp</span>' +
                '<input id="set-jual" class="input input-rp" type="text" inputmode="numeric" value="' + U.formatRupiahInput(cfg.harga_jual_satuan) + '" required />' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div id="set-margin-preview" class="margin-preview"></div>' +
          '<div class="field">' +
            '<label class="field-label" for="set-pin">Ganti PIN Baru <span class="field-opt">(kosongkan jika tidak ganti)</span></label>' +
            '<input id="set-pin" class="input" type="password" inputmode="numeric" minlength="4" placeholder="Min. 4 karakter" />' +
          '</div>' +
          '<button id="set-submit" type="submit" class="btn btn-primary btn-block">Simpan Pengaturan</button>' +
        '</form>' +
      '</div>' +

      '<div class="grid-2 section-gap">' +
        '<div class="card">' +
          '<div class="card-head"><h2 class="card-title">Riwayat Stok</h2></div>' +
          (stokHist.length === 0
            ? '<div class="empty-state"><strong>Belum ada catatan stok</strong>Tambahkan stok awal sebelum mulai jualan.</div>'
            : '<div class="table-wrap"><table class="data-table"><thead><tr><th>Tanggal</th><th>Tipe</th><th class="num">Qty</th><th>Catatan</th></tr></thead><tbody>' +
                stokHist.map(function (r) {
                  const lbl = r.tipe === 'awal' ? 'Stok Awal' : r.tipe === 'masuk' ? 'Restok' : 'Koreksi';
                  const q = Number(r.jumlah_kantong) || 0;
                  return '<tr>' +
                    '<td>' + U.formatDateShort(r.tanggal) + '</td>' +
                    '<td><span class="badge ' + (r.tipe === 'koreksi' ? 'badge-amber' : 'badge-neutral') + '">' + lbl + '</span></td>' +
                    '<td class="num"><strong>' + (q > 0 ? '+' : '') + q + '</strong></td>' +
                    '<td>' + U.escapeHtml(r.catatan || '-') + '</td>' +
                  '</tr>';
                }).join('') +
              '</tbody></table></div>') +
        '</div>' +

        '<div class="card">' +
          '<div class="card-head"><div><h2 class="card-title">Cadangan Data (CSV / Excel)</h2><p class="card-sub">Unduh arsip kapan saja, siap dibuka di Excel.</p></div></div>' +
          '<div class="export-grid">' +
            '<button type="button" class="btn btn-secondary" data-export="transaksi">' + U.icon('download', 15) + '<span>Export Transaksi</span></button>' +
            '<button type="button" class="btn btn-secondary" data-export="pembayaran">' + U.icon('download', 15) + '<span>Export Pembayaran</span></button>' +
            '<button type="button" class="btn btn-secondary" data-export="sedekah">' + U.icon('download', 15) + '<span>Export Sedekah</span></button>' +
            '<button type="button" class="btn btn-secondary" data-export="stok">' + U.icon('download', 15) + '<span>Export Stok</span></button>' +
          '</div>' +
          '<div class="alert alert-neutral" style="margin-top:14px;margin-bottom:0;">' +
            'Terakhir tersinkron: <strong>' + U.escapeHtml(state.data.synced_at || '-') + '</strong>. ' +
            'Kamu juga bisa langsung mengunduh file <code>.xlsx</code> penuh dari Google Sheets lewat <strong>File → Download</strong>.' +
          '</div>' +
        '</div>' +
      '</div>';

    // Kontrol stok koreksi +/-
    const stTipe = document.getElementById('st-tipe');
    const signWrap = document.getElementById('st-sign-wrap');
    stTipe.addEventListener('change', function () {
      signWrap.hidden = stTipe.value !== 'koreksi';
    });
    signWrap.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-stok-sign]');
      if (!btn) return;
      state.stokSign = btn.getAttribute('data-stok-sign');
      signWrap.querySelectorAll('[data-stok-sign]').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-stok-sign') === state.stokSign);
      });
    });

    document.getElementById('stok-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      if (state.busy) return;
      const tipe = stTipe.value;
      const absQty = parseInt(document.getElementById('st-qty').value, 10) || 0;
      if (absQty <= 0) { toast('Jumlah kantong harus lebih dari 0.', 'err'); return; }
      const jumlah = tipe === 'koreksi' && state.stokSign === 'minus' ? -absQty : absQty;

      const btn = document.getElementById('st-submit');
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      state.busy = true;
      try {
        const res = await Api.request('addStok', {
          tanggal: document.getElementById('st-tanggal').value || today,
          tipe: tipe,
          jumlah_kantong: jumlah,
          catatan: document.getElementById('st-catatan').value.trim(),
        });
        applyData(res.data);
        updateChrome();
        toast(res.message, 'ok');
        renderStok();
      } catch (err) {
        if (err.code === 'INVALID_PIN') { Api.clearPin(); showPinScreen('PIN tidak valid.'); return; }
        toast(err.message || 'Gagal mencatat stok.', 'err');
        btn.disabled = false;
        btn.textContent = 'Simpan Stok';
      } finally {
        state.busy = false;
      }
    });

    // Kontrol pengaturan harga
    const setModal = document.getElementById('set-modal');
    const setJual = document.getElementById('set-jual');
    function updateMargin() {
      const m = U.parseRupiah(setModal.value);
      const j = U.parseRupiah(setJual.value);
      const diff = j - m;
      document.getElementById('set-margin-preview').innerHTML =
        '<span>Untung per kantong</span><strong>' + U.formatRupiah(diff) + '</strong>';
    }
    U.attachRupiahInput(setModal, updateMargin);
    U.attachRupiahInput(setJual, updateMargin);
    updateMargin();

    document.getElementById('cfg-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      if (state.busy) return;
      const nama = document.getElementById('set-nama').value.trim();
      const modal = U.parseRupiah(setModal.value);
      const jual = U.parseRupiah(setJual.value);
      const pinBaru = document.getElementById('set-pin').value.trim();

      if (!nama) { toast('Nama usaha wajib diisi.', 'err'); return; }
      if (jual <= 0) { toast('Harga jual harus lebih dari Rp0.', 'err'); return; }
      if (pinBaru && pinBaru.length < 4) { toast('PIN baru minimal 4 karakter.', 'err'); return; }

      const btn = document.getElementById('set-submit');
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      state.busy = true;
      try {
        const res = await Api.request('updatePengaturan', {
          nama_usaha: nama,
          harga_modal_satuan: modal,
          harga_jual_satuan: jual,
          pin_baru: pinBaru,
        });
        if (pinBaru) {
          Api.savePin(pinBaru, Api.isPinRemembered());
        }
        applyData(res.data);
        updateChrome();
        toast(pinBaru ? 'Pengaturan & PIN baru berhasil disimpan.' : res.message, 'ok');
        renderStok();
      } catch (err) {
        if (err.code === 'INVALID_PIN') { Api.clearPin(); showPinScreen('PIN tidak valid.'); return; }
        toast(err.message || 'Gagal menyimpan pengaturan.', 'err');
        btn.disabled = false;
        btn.textContent = 'Simpan Pengaturan';
      } finally {
        state.busy = false;
      }
    });
  }

  /* ==================== HANDLER KLIK GLOBAL & MODAL ==================== */

  function handleAppClick(e) {
    const go = e.target.closest('[data-goto]');
    if (go) { navigate(go.getAttribute('data-goto')); return; }

    const act = e.target.closest('[data-action="print"]');
    if (act) { window.print(); return; }

    const dashMode = e.target.closest('[data-dash-mode]');
    if (dashMode) {
      state.dashMode = dashMode.getAttribute('data-dash-mode');
      renderDashboard();
      return;
    }

    const setDate = e.target.closest('[data-set-date]');
    if (setDate) {
      state.selectedDate = setDate.getAttribute('data-set-date');
      renderDashboard();
      return;
    }

    const pickDate = e.target.closest('[data-pick-date]');
    if (pickDate) {
      state.dashMode = 'harian';
      state.selectedDate = pickDate.getAttribute('data-pick-date');
      renderDashboard();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const tangTab = e.target.closest('[data-tang-tab]');
    if (tangTab) {
      state.tanggunganTab = tangTab.getAttribute('data-tang-tab');
      renderTanggungan();
      return;
    }

    const detBtn = e.target.closest('[data-open-detail]');
    if (detBtn) {
      openDetailModal(detBtn.getAttribute('data-open-detail'));
      return;
    }

    const payBtn = e.target.closest('[data-open-pay]');
    if (payBtn) {
      openPayModal(payBtn.getAttribute('data-open-pay'));
      return;
    }

    const chgBtn = e.target.closest('[data-change-id]');
    if (chgBtn) {
      openChangeStatusModal(
        chgBtn.getAttribute('data-change-id'),
        chgBtn.getAttribute('data-change-to')
      );
      return;
    }

    const expBtn = e.target.closest('[data-export]');
    if (expBtn) {
      handleExport(expBtn.getAttribute('data-export'));
    }
  }

  function openModal(html) {
    dom.modalRoot.innerHTML =
      '<div class="modal-backdrop"></div><div class="modal-box" role="dialog" aria-modal="true">' + html + '</div>';
    dom.modalRoot.hidden = false;
  }

  function closeModal() {
    dom.modalRoot.hidden = true;
    dom.modalRoot.innerHTML = '';
  }

  function openDetailModal(txId) {
    const tx = state.derived.txById[txId];
    if (!tx) return;

    const statusLine = tx.sisa_piutang > 0
      ? 'Sisa tagihan: ' + U.formatRupiah(tx.sisa_piutang)
      : 'Status: Lunas';
    const waMsg =
      "Assalamu'alaikum " + tx.nama_pembeli +
      ', terima kasih sudah membeli beras zakat (' + tx.jumlah_kantong + ' kantong) tgl ' +
      U.formatDateId(tx.tanggal) + '.\nTotal: ' + U.formatRupiah(tx.total_tagihan) +
      '\nDibayar: ' + U.formatRupiah(tx.total_masuk) + '\n' + statusLine;
    const waUrl = U.buildWaLink(tx.no_hp, waMsg);

    const payRows = tx.payments.length === 0
      ? '<div class="empty-state" style="padding:12px;">Belum ada pembayaran masuk.</div>'
      : tx.payments.map(function (p) {
          const kembText = p.nominal_kembalian > 0
            ? U.formatRupiah(p.nominal_kembalian) + ' (' + (STATUS_KEMBALIAN_LABEL[p.status_kembalian] || p.status_kembalian) + ')'
            : '-';
          const actions = p.status_kembalian === 'belum_dibalikin'
            ? '<div style="display:flex;gap:6px;margin-top:6px;">' +
                '<button type="button" class="btn btn-primary btn-sm" data-m-chg="' + p.id + '" data-m-to="sudah_dibalikin">Sudah Dibalikin</button>' +
                '<button type="button" class="btn btn-gold btn-sm" data-m-chg="' + p.id + '" data-m-to="jadi_sedekah">Ke Sedekah</button>' +
              '</div>'
            : '';
          return (
            '<div style="padding:9px 0;border-bottom:1px dashed var(--border);">' +
              '<div style="display:flex;justify-content:space-between;gap:8px;">' +
                '<strong>' + U.formatDateId(p.tanggal_bayar) + '</strong>' +
                '<strong class="num">' + U.formatRupiah(p.uang_diterima) + '</strong>' +
              '</div>' +
              '<div class="cell-sub">Masuk tagihan: ' + U.formatRupiah(p.masuk_ke_tagihan) + ' · Kembalian: ' + kembText + '</div>' +
              (p.tgl_status_kembalian ? '<div class="cell-sub">Tgl status kembalian: ' + U.formatDateId(p.tgl_status_kembalian) + '</div>' : '') +
              actions +
            '</div>'
          );
        }).join('');

    openModal(
      '<div class="modal-head">' +
        '<h3 class="modal-title">' + U.escapeHtml(tx.nama_pembeli) + '</h3>' +
        '<button type="button" class="icon-btn" data-close-modal aria-label="Tutup">' + U.icon('close', 16) + '</button>' +
      '</div>' +
      summaryRow('Tanggal Transaksi', U.formatDateId(tx.tanggal)) +
      (tx.no_hp ? summaryRow('No. HP', U.escapeHtml(tx.no_hp)) : '') +
      (tx.alamat ? summaryRow('Alamat', U.escapeHtml(tx.alamat)) : '') +
      summaryRow('Jumlah', tx.jumlah_kantong + ' kantong × ' + U.formatRupiah(tx.harga_jual_satuan)) +
      summaryRow('Total Tagihan', U.formatRupiah(tx.total_tagihan)) +
      summaryRow('Modal / Untung', U.formatRupiah(tx.total_modal) + ' / ' + U.formatRupiah(tx.total_untung)) +
      summaryRow('Sisa Piutang', U.formatRupiah(tx.sisa_piutang)) +
      (tx.catatan ? summaryRow('Catatan', U.escapeHtml(tx.catatan)) : '') +

      '<div style="margin-top:14px;"><strong style="font-size:0.86rem;">Riwayat Pembayaran</strong>' + payRows + '</div>' +

      '<div class="modal-foot" style="justify-content:space-between;flex-wrap:wrap;">' +
        '<button type="button" class="btn btn-danger-outline btn-sm" id="m-del-tx">' + U.icon('trash', 14) + '<span>Hapus</span></button>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
          (waUrl ? '<a class="btn btn-wa btn-sm" href="' + waUrl + '" target="_blank" rel="noopener">' + U.icon('wa', 14) + '<span>WA Nota</span></a>' : '') +
          (tx.sisa_piutang > 0 ? '<button type="button" class="btn btn-primary btn-sm" id="m-go-pay">Catat Pelunasan</button>' : '') +
        '</div>' +
      '</div>'
    );

    const payBtn = document.getElementById('m-go-pay');
    if (payBtn) payBtn.addEventListener('click', function () { openPayModal(tx.id); });

    document.getElementById('m-del-tx').addEventListener('click', function () {
      openDeleteConfirmModal(tx);
    });

    dom.modalRoot.querySelectorAll('[data-m-chg]').forEach(function (b) {
      b.addEventListener('click', function () {
        openChangeStatusModal(b.getAttribute('data-m-chg'), b.getAttribute('data-m-to'));
      });
    });
  }

  function openDeleteConfirmModal(tx) {
    openModal(
      '<div class="modal-head">' +
        '<h3 class="modal-title">Hapus Transaksi?</h3>' +
        '<button type="button" class="icon-btn" data-close-modal>' + U.icon('close', 16) + '</button>' +
      '</div>' +
      '<p style="margin:0 0 12px;color:var(--ink-muted);">Transaksi <strong>' + U.escapeHtml(tx.nama_pembeli) + '</strong> (' +
        tx.jumlah_kantong + ' kantong, ' + U.formatRupiah(tx.total_tagihan) + ') beserta seluruh ' +
        tx.payments.length + ' riwayat pembayarannya akan dihapus permanen dari Google Sheets.</p>' +
      '<div class="modal-foot">' +
        '<button type="button" class="btn btn-secondary" data-close-modal>Batal</button>' +
        '<button type="button" class="btn btn-danger" id="m-confirm-del">Ya, Hapus Permanen</button>' +
      '</div>'
    );

    document.getElementById('m-confirm-del').addEventListener('click', async function (e) {
      if (state.busy) return;
      state.busy = true;
      e.target.disabled = true;
      e.target.textContent = 'Menghapus...';
      try {
        const res = await Api.request('deleteTransaksi', { transaksi_id: tx.id });
        applyData(res.data);
        updateChrome();
        closeModal();
        renderPage();
        toast(res.message, 'ok');
      } catch (err) {
        if (err.code === 'INVALID_PIN') { Api.clearPin(); showPinScreen('PIN tidak valid.'); return; }
        toast(err.message || 'Gagal menghapus transaksi.', 'err');
        e.target.disabled = false;
        e.target.textContent = 'Ya, Hapus Permanen';
      } finally {
        state.busy = false;
      }
    });
  }

  function openPayModal(txId) {
    const tx = state.derived.txById[txId];
    if (!tx) return;
    const today = state.data.server_today || U.getLocalToday();
    let statusKemb = 'belum_dibalikin';

    openModal(
      '<div class="modal-head">' +
        '<h3 class="modal-title">Catat Pelunasan</h3>' +
        '<button type="button" class="icon-btn" data-close-modal>' + U.icon('close', 16) + '</button>' +
      '</div>' +
      '<div class="alert alert-neutral">' +
        '<strong>' + U.escapeHtml(tx.nama_pembeli) + '</strong> · Sisa tagihan: <strong>' + U.formatRupiah(tx.sisa_piutang) + '</strong>' +
      '</div>' +
      '<form id="pay-modal-form" autocomplete="off">' +
        '<div class="field">' +
          '<label class="field-label" for="pm-tgl">Tanggal Bayar</label>' +
          '<input id="pm-tgl" class="input" type="date" value="' + today + '" required />' +
        '</div>' +
        '<div class="field">' +
          '<label class="field-label" for="pm-uang">Uang Diterima</label>' +
          '<div class="input-rp-wrap"><span class="input-rp-prefix">Rp</span>' +
            '<input id="pm-uang" class="input input-rp input-rp-lg" type="text" inputmode="numeric" value="' + U.formatRupiahInput(tx.sisa_piutang) + '" required />' +
          '</div>' +
          '<div class="quick-chips">' +
            '<button type="button" class="quick-chip" data-pm-set="' + tx.sisa_piutang + '">Lunas Pas</button>' +
            '<button type="button" class="quick-chip" data-pm-set="20000">Rp20.000</button>' +
            '<button type="button" class="quick-chip" data-pm-set="50000">Rp50.000</button>' +
            '<button type="button" class="quick-chip" data-pm-set="100000">Rp100.000</button>' +
          '</div>' +
        '</div>' +
        '<div id="pm-feedback"></div>' +
        '<div id="pm-change-panel" class="change-panel" hidden>' +
          '<div class="change-panel-head"><span class="change-panel-title">Kembalian</span><span id="pm-change-amt" class="change-panel-amount">Rp0</span></div>' +
          '<div class="radio-cards">' +
            radioCard('pm_status', 'langsung_dibalikin', false, 'Langsung dibalikin', 'Diberikan langsung saat pelunasan.') +
            radioCard('pm_status', 'belum_dibalikin', true, 'Belum dibalikin ("nanti ya")', 'Disimpan dulu, masuk Tanggungan.') +
            radioCard('pm_status', 'jadi_sedekah', false, 'Dijadikan sedekah', 'Masuk Saldo Sedekah.') +
          '</div>' +
        '</div>' +
        '<div class="field" style="margin-top:12px;">' +
          '<label class="field-label" for="pm-cat">Catatan <span class="field-opt">(opsional)</span></label>' +
          '<input id="pm-cat" class="input" type="text" placeholder="Contoh: transfer / titip anak" />' +
        '</div>' +
        '<div class="modal-foot">' +
          '<button type="button" class="btn btn-secondary" data-close-modal>Batal</button>' +
          '<button type="submit" id="pm-submit" class="btn btn-primary">Simpan Pembayaran</button>' +
        '</div>' +
      '</form>'
    );

    const pmUang = document.getElementById('pm-uang');
    const pmFeed = document.getElementById('pm-feedback');
    const pmChg = document.getElementById('pm-change-panel');
    const pmAmt = document.getElementById('pm-change-amt');

    function refreshPm() {
      const u = U.parseRupiah(pmUang.value);
      const kemb = Math.max(0, u - tx.sisa_piutang);
      if (kemb > 0) {
        pmFeed.innerHTML = '';
        pmChg.hidden = false;
        pmAmt.textContent = U.formatRupiah(kemb);
      } else {
        pmChg.hidden = true;
        if (u > 0 && u < tx.sisa_piutang) {
          pmFeed.innerHTML = '<div class="alert alert-amber">Masih sisa piutang <strong>' + U.formatRupiah(tx.sisa_piutang - u) + '</strong>.</div>';
        } else if (u === tx.sisa_piutang) {
          pmFeed.innerHTML = '<div class="alert alert-ok">Pas — transaksi menjadi <strong>Lunas</strong>.</div>';
        } else {
          pmFeed.innerHTML = '';
        }
      }
    }

    U.attachRupiahInput(pmUang, refreshPm);
    dom.modalRoot.querySelectorAll('[data-pm-set]').forEach(function (b) {
      b.addEventListener('click', function () {
        pmUang.value = U.formatRupiahInput(b.getAttribute('data-pm-set'));
        refreshPm();
      });
    });
    dom.modalRoot.querySelectorAll('input[name="pm_status"]').forEach(function (r) {
      r.addEventListener('change', function () { if (r.checked) statusKemb = r.value; });
    });
    refreshPm();

    document.getElementById('pay-modal-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      if (state.busy) return;
      const uang = U.parseRupiah(pmUang.value);
      if (uang <= 0) { toast('Nominal harus lebih dari Rp0.', 'err'); return; }
      const btn = document.getElementById('pm-submit');
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      state.busy = true;
      try {
        const res = await Api.request('addPembayaran', {
          transaksi_id: tx.id,
          tanggal_bayar: document.getElementById('pm-tgl').value || today,
          uang_diterima: uang,
          status_kembalian: uang > tx.sisa_piutang ? statusKemb : 'tidak_ada',
          catatan: document.getElementById('pm-cat').value.trim(),
        });
        applyData(res.data);
        updateChrome();
        closeModal();
        renderPage();
        toast(res.message, 'ok');
      } catch (err) {
        if (err.code === 'INVALID_PIN') { Api.clearPin(); showPinScreen('PIN tidak valid.'); return; }
        toast(err.message || 'Gagal mencatat pembayaran.', 'err');
        btn.disabled = false;
        btn.textContent = 'Simpan Pembayaran';
      } finally {
        state.busy = false;
      }
    });
  }

  function openChangeStatusModal(pbId, statusBaru) {
    const p = state.derived.kembalianPendingList.find(function (x) { return x.id === pbId; });
    if (!p) return;
    const today = state.data.server_today || U.getLocalToday();
    const isSedekah = statusBaru === 'jadi_sedekah';

    openModal(
      '<div class="modal-head">' +
        '<h3 class="modal-title">' + (isSedekah ? 'Ubah Kembalian ke Sedekah' : 'Tandai Sudah Dibalikin') + '</h3>' +
        '<button type="button" class="icon-btn" data-close-modal>' + U.icon('close', 16) + '</button>' +
      '</div>' +
      '<div class="alert ' + (isSedekah ? 'alert-amber' : 'alert-ok') + '">' +
        '<strong>' + U.escapeHtml(p.nama_pembeli) + '</strong> · Kembalian <strong>' + U.formatRupiah(p.nominal_kembalian) + '</strong>' +
        '<div style="font-size:0.78rem;margin-top:3px;">' +
          (isSedekah
            ? 'Uang fisik di laci tetap, berpindah dari pos Kembalian Tertunda ke Saldo Sedekah.'
            : 'Uang fisik di laci akan berkurang sebesar nominal tersebut pada tanggal yang dipilih.') +
        '</div>' +
      '</div>' +
      '<form id="chg-form" autocomplete="off">' +
        '<div class="field">' +
          '<label class="field-label" for="ch-tgl">' + (isSedekah ? 'Tanggal Diubah ke Sedekah' : 'Tanggal Dikembalikan') + '</label>' +
          '<input id="ch-tgl" class="input" type="date" value="' + today + '" required />' +
        '</div>' +
        '<div class="field">' +
          '<label class="field-label" for="ch-cat">Catatan <span class="field-opt">(opsional)</span></label>' +
          '<input id="ch-cat" class="input" type="text" placeholder="Contoh: dikonfirmasi lewat WA" />' +
        '</div>' +
        '<div class="modal-foot">' +
          '<button type="button" class="btn btn-secondary" data-close-modal>Batal</button>' +
          '<button type="submit" id="ch-submit" class="btn ' + (isSedekah ? 'btn-gold' : 'btn-primary') + '">' +
            (isSedekah ? 'Pindahkan ke Sedekah' : 'Konfirmasi Dibalikin') +
          '</button>' +
        '</div>' +
      '</form>'
    );

    document.getElementById('chg-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      if (state.busy) return;
      const btn = document.getElementById('ch-submit');
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      state.busy = true;
      try {
        const res = await Api.request('updateKembalian', {
          pembayaran_id: pbId,
          status_baru: statusBaru,
          tanggal_perubahan: document.getElementById('ch-tgl').value || today,
          catatan: document.getElementById('ch-cat').value.trim(),
        });
        applyData(res.data);
        updateChrome();
        closeModal();
        renderPage();
        toast(res.message, 'ok');
      } catch (err) {
        if (err.code === 'INVALID_PIN') { Api.clearPin(); showPinScreen('PIN tidak valid.'); return; }
        toast(err.message || 'Gagal memperbarui status.', 'err');
        btn.disabled = false;
        btn.textContent = isSedekah ? 'Pindahkan ke Sedekah' : 'Konfirmasi Dibalikin';
      } finally {
        state.busy = false;
      }
    });
  }

  /* ==================== EXPORT CSV ==================== */

  function handleExport(kind) {
    const today = state.data.server_today || U.getLocalToday();
    if (kind === 'transaksi') {
      U.downloadCsv(
        'transaksi_beras_' + today + '.csv',
        ['ID', 'Tanggal', 'Nama Pembeli', 'No HP', 'Alamat', 'Kantong', 'Modal Satuan', 'Jual Satuan', 'Total Modal', 'Total Tagihan', 'Total Untung', 'Sudah Masuk', 'Sisa Piutang', 'Status', 'Catatan'],
        state.derived.enrichedTx.map(function (t) {
          return [t.id, t.tanggal, t.nama_pembeli, t.no_hp, t.alamat, t.jumlah_kantong, t.harga_modal_satuan, t.harga_jual_satuan, t.total_modal, t.total_tagihan, t.total_untung, t.total_masuk, t.sisa_piutang, t.status_bayar, t.catatan];
        })
      );
    } else if (kind === 'pembayaran') {
      U.downloadCsv(
        'pembayaran_beras_' + today + '.csv',
        ['ID', 'ID Transaksi', 'Tanggal Bayar', 'Uang Diterima', 'Masuk Tagihan', 'Kembalian', 'Status Kembalian', 'Tgl Status Kembalian', 'Catatan'],
        (state.data.pembayaran || []).map(function (p) {
          return [p.id, p.transaksi_id, p.tanggal_bayar, p.uang_diterima, p.masuk_ke_tagihan, p.nominal_kembalian, p.status_kembalian, p.tgl_status_kembalian, p.catatan];
        })
      );
    } else if (kind === 'sedekah') {
      U.downloadCsv(
        'penyaluran_sedekah_' + today + '.csv',
        ['ID', 'Tanggal', 'Nominal', 'Penerima / Tujuan', 'Catatan'],
        (state.data.penyaluran_sedekah || []).map(function (s) {
          return [s.id, s.tanggal, s.nominal, s.penerima_tujuan, s.catatan];
        })
      );
    } else if (kind === 'stok') {
      U.downloadCsv(
        'stok_beras_' + today + '.csv',
        ['ID', 'Tanggal', 'Tipe', 'Jumlah Kantong', 'Catatan'],
        (state.data.stok_beras || []).map(function (s) {
          return [s.id, s.tanggal, s.tipe, s.jumlah_kantong, s.catatan];
        })
      );
    }
    toast('File CSV berhasil diunduh.', 'ok');
  }

  /* ==================== HELPER KOMPONEN ==================== */

  function kpiCard(accentClass, label, value, foot) {
    return (
      '<div class="kpi-card ' + accentClass + '">' +
        '<div class="kpi-label">' + U.escapeHtml(label) + '</div>' +
        '<div class="kpi-value">' + U.escapeHtml(value) + '</div>' +
        '<div class="kpi-foot">' + U.escapeHtml(foot) + '</div>' +
      '</div>'
    );
  }

  function legendItem(color, label, value) {
    return (
      '<div class="legend-item">' +
        '<div class="legend-head"><span class="dot" style="background:' + color + ';"></span><span>' + U.escapeHtml(label) + '</span></div>' +
        '<div class="legend-val">' + U.formatRupiah(value) + '</div>' +
      '</div>'
    );
  }

  function summaryRow(label, value) {
    return '<div class="summary-row"><span>' + U.escapeHtml(label) + '</span><strong>' + value + '</strong></div>';
  }

  function optionHtml(val, label, current) {
    return '<option value="' + val + '"' + (val === current ? ' selected' : '') + '>' + U.escapeHtml(label) + '</option>';
  }

  function radioCard(name, value, checked, title, desc) {
    return (
      '<label class="radio-card">' +
        '<input type="radio" name="' + name + '" value="' + value + '"' + (checked ? ' checked' : '') + ' />' +
        '<div><div class="radio-title">' + U.escapeHtml(title) + '</div><div class="radio-desc">' + U.escapeHtml(desc) + '</div></div>' +
      '</label>'
    );
  }

  function toast(message, type) {
    const el = document.createElement('div');
    el.className = 'toast ' + (type || 'ok');
    el.textContent = message;
    dom.toastRoot.appendChild(el);
    setTimeout(function () {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(function () { el.remove(); }, 280);
    }, 3600);
  }
})();
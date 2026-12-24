/* Utilitas umum: ikon SVG, format Rupiah, tanggal Jakarta, sanitasi XSS, WhatsApp & CSV */
(function () {
  const MONTHS_ID = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
  ];

  const ICONS = {
    home: '<path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1z"/>',
    cashier: '<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M7 8h4M15 8h2M7 12h10M8 21h8M12 18v3"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    heart: '<path d="M12 20s-7-4.5-8.8-8.7C2 8.2 3.8 5 7 5c1.9 0 3.4 1 5 2.7C13.6 6 15.1 5 17 5c3.2 0 5 3.2 3.8 6.3C19 15.5 12 20 12 20z"/>',
    box: '<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
    refresh: '<path d="M20 11a8 8 0 1 0 2 5.3"/><path d="M20 4v7h-7"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    printer: '<path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7"/>',
    wa: '<path d="M20.5 11.8A8.5 8.5 0 0 1 8.1 19.3L3.5 20.5l1.3-4.5A8.5 8.5 0 1 1 20.5 11.8z"/><path d="M9.3 9.2c.2-.5.4-.5.7-.5h.5c.2 0 .4.1.5.4l.7 1.6c.1.2.1.4-.1.6l-.4.5c-.2.2-.2.4 0 .7.5.9 1.3 1.7 2.2 2.2.3.2.5.2.7 0l.5-.5c.2-.2.4-.2.6-.1l1.5.7c.3.1.4.3.4.5 0 .4-.2 1.1-.7 1.4-.5.3-1.2.5-2.3.1-1.3-.4-2.7-1.4-3.7-2.6-1-1.2-1.7-2.4-1.8-3.6-.1-.8.2-1.4.5-1.7z"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    download: '<path d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
    eye: '<path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
  };

  function icon(name, size) {
    const s = size || 18;
    const body = ICONS[name] || '';
    return (
      '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s +
      '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      body +
      '</svg>'
    );
  }

  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatNumber(n) {
    const num = Math.round(Number(n) || 0);
    const sign = num < 0 ? '-' : '';
    return sign + String(Math.abs(num)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function formatRupiah(n, opts) {
    const num = Math.round(Number(n) || 0);
    const sign = num < 0 ? '-' : (opts && opts.plus && num > 0 ? '+' : '');
    const sp = opts && opts.space ? ' ' : '';
    return sign + 'Rp' + sp + String(Math.abs(num)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function formatRupiahInput(raw) {
    const digits = String(raw === null || raw === undefined ? '' : raw).replace(/\D/g, '');
    if (!digits) return '';
    return digits.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function parseRupiah(raw) {
    const digits = String(raw === null || raw === undefined ? '' : raw).replace(/\D/g, '');
    return digits ? parseInt(digits, 10) : 0;
  }

  function attachRupiahInput(el, onValueChange) {
    if (!el) return;
    el.addEventListener('input', function () {
      const formatted = formatRupiahInput(el.value);
      el.value = formatted;
      if (typeof onValueChange === 'function') {
        onValueChange(parseRupiah(formatted), formatted);
      }
    });
  }

  function getLocalToday() {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
    } catch (_) {
      const d = new Date();
      return (
        d.getFullYear() + '-' +
        String(d.getMonth() + 1).padStart(2, '0') + '-' +
        String(d.getDate()).padStart(2, '0')
      );
    }
  }

  function shiftDate(dateStr, deltaDays) {
    const parts = String(dateStr || getLocalToday()).split('-').map(Number);
    const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays));
    return (
      d.getUTCFullYear() + '-' +
      String(d.getUTCMonth() + 1).padStart(2, '0') + '-' +
      String(d.getUTCDate()).padStart(2, '0')
    );
  }

  function formatDateId(dateStr) {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '-';
    const p = dateStr.split('-').map(Number);
    return p[2] + ' ' + MONTHS_ID[p[1] - 1] + ' ' + p[0];
  }

  function formatDateShort(dateStr) {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '-';
    const p = dateStr.split('-').map(Number);
    return p[2] + ' ' + MONTHS_ID[p[1] - 1];
  }

  function normalizeWaPhone(phone) {
    const digits = String(phone || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('62')) return digits;
    if (digits.startsWith('0')) return '62' + digits.slice(1);
    if (digits.startsWith('8')) return '62' + digits;
    return digits;
  }

  function buildWaLink(phone, message) {
    const wa = normalizeWaPhone(phone);
    if (!wa) return '';
    return 'https://wa.me/' + wa + '?text=' + encodeURIComponent(message || '');
  }

  function csvCell(val) {
    const s = String(val === null || val === undefined ? '' : val);
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function downloadCsv(filename, headers, rows) {
    const lines = [headers.map(csvCell).join(',')];
    rows.forEach(function (r) {
      lines.push(r.map(csvCell).join(','));
    });
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  window.Utils = {
    icon,
    escapeHtml,
    formatNumber,
    formatRupiah,
    formatRupiahInput,
    parseRupiah,
    attachRupiahInput,
    getLocalToday,
    shiftDate,
    formatDateId,
    formatDateShort,
    normalizeWaPhone,
    buildWaLink,
    downloadCsv,
  };
})();
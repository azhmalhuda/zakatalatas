/* Jembatan API ke Google Apps Script (menggunakan text/plain untuk menghindari error CORS) */
(function () {
  // === TEMPEL URL WEB APP APPS SCRIPT (/exec) MILIKMU DI SINI ===
  const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzWQjl2BFC2l0mLAL8vQGDAB9lYFMw-urmaLBukKYefIoQHSsK2IJNWhbQ40n7dMSK4Wg/exec';

  const PIN_LOCAL_KEY = 'bz_pin_saved_v1';
  const PIN_SESSION_KEY = 'bz_pin_session_v1';
  const CACHE_KEY = 'bz_data_cache_v1';

  function isConfigured() {
    return (
      APPS_SCRIPT_URL &&
      APPS_SCRIPT_URL.startsWith('[https://script.google.com/](https://script.google.com/)') &&
      APPS_SCRIPT_URL.includes('/exec')
    );
  }

  function getSavedPin() {
    return sessionStorage.getItem(PIN_SESSION_KEY) || localStorage.getItem(PIN_LOCAL_KEY) || '';
  }

  function isPinRemembered() {
    return !!localStorage.getItem(PIN_LOCAL_KEY);
  }

  function savePin(pin, remember) {
    sessionStorage.setItem(PIN_SESSION_KEY, pin);
    if (remember) {
      localStorage.setItem(PIN_LOCAL_KEY, pin);
    } else {
      localStorage.removeItem(PIN_LOCAL_KEY);
    }
  }

  function clearPin() {
    sessionStorage.removeItem(PIN_SESSION_KEY);
    localStorage.removeItem(PIN_LOCAL_KEY);
  }

  function saveCache(data) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(data));
    } catch (_) {
      // Abaikan jika penyimpanan browser penuh
    }
  }

  function loadCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function clearCache() {
    localStorage.removeItem(CACHE_KEY);
  }

  async function request(action, payload, pinOverride) {
    if (!isConfigured()) {
      const err = new Error('URL API di js/api.js belum diisi dengan URL /exec Apps Script.');
      err.code = 'NOT_CONFIGURED';
      throw err;
    }

    const pin = pinOverride !== undefined ? pinOverride : getSavedPin();
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, 25000);

    try {
      const body = Object.assign({}, payload || {}, { action: action, pin: pin });
      const res = await fetch(APPS_SCRIPT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body),
        redirect: 'follow',
        signal: controller.signal,
      });

      const rawText = await res.text();
      let json;
      try {
        json = JSON.parse(rawText);
      } catch (_) {
        throw new Error(
          'Respon server tidak berbentuk JSON. Pastikan URL di js/api.js berakhiran /exec dan deploy disetel ke "Who has access: Anyone".'
        );
      }

      if (!json.ok) {
        const err = new Error(json.error || 'Terjadi kesalahan pada server.');
        err.code = json.code || 'API_ERROR';
        throw err;
      }

      if (json.data) {
        saveCache(json.data);
      }
      return json;
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new Error('Koneksi ke Google Sheets terlalu lama. Periksa sinyal lalu coba lagi.');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  window.Api = {
    isConfigured,
    getSavedPin,
    isPinRemembered,
    savePin,
    clearPin,
    saveCache,
    loadCache,
    clearCache,
    request,
  };
})();

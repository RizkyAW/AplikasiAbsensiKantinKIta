/* ==========================================================================
   Presensi Kantin Kita — script.js (TERHUBUNG KE BACKEND API)
   Struktur: 1) Ikon  2) Konfigurasi & state  3) Helper/API  4) Komponen
             5) Layar  6) Render  7) Data loader  8) Aksi & event
   ========================================================================== */
(() => {
  'use strict';

  /* 1) IKON ---------------------------------------------------------------- */
  const svg = (body, style = '') =>
    `<svg viewBox="0 0 24 24"${style ? ` style="${style}"` : ''}>${body}</svg>`;

  const ICON = {
    home:   svg('<path d="M3 11l9-8 9 8v10H3z"/>'),
    user:   svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>'),
    back:   svg('<path d="M15 5l-7 7 7 7"/>'),
    chev:   svg('<path d="M9 5l7 7-7 7"/>', 'width:16px'),
    clock:  svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    out:    svg('<path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/>'),
    help:   svg('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 115 0c0 2-2.5 2-2.5 4M12 17h.01"/>'),
    check:  svg('<path d="M5 12l5 5 9-10"/>'),
    camera: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
    x:      svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    chart:  svg('<path d="M5 20V10M12 20V4M19 20v-7"/>'),
    download: svg('<path d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14"/>'),
    plus:   svg('<path d="M12 5v14M5 12h14"/>'),
    users:  svg('<circle cx="9" cy="8" r="3.5"/><path d="M2 21c.8-3.5 3.3-5.5 7-5.5s6.2 2 7 5.5M16 4.5a3.5 3.5 0 010 7M22 21c-.5-3-2-4.7-4.5-5.3"/>')
  };

  /* 2) KONFIGURASI & STATE -------------------------------------------------- */
  // Bisa ditimpa: window.PRESENSI_API = 'https://api-domain.com/api'
  // Saat dibuka lewat web server (nginx/Docker) pakai /api agar tidak hardcode host.
  // Kalau dibuka langsung sebagai file, pakai backend lokal di localhost:3000.
  const DEFAULT_API = /^https?:$/.test(location.protocol) ? '/api' : 'http://localhost:3000/api';
  const API = (window.PRESENSI_API || DEFAULT_API).replace(/\/$/, '');
  const ORIGIN = API.replace(/\/api$/, '') || location.origin;
  const TOKEN_KEY = 'presensi_token';

  const WORKPLACE = 'Kantin Kita';
  const MONTHS = 3; // bulan ini + 2 bulan sebelumnya

  const TABS = {
    karyawan: [
      { key: 'home',   icon: 'home', label: 'Beranda' },
      { key: 'riwayat', icon: 'clock', label: 'Riwayat' },
      { key: 'profil', icon: 'user', label: 'Profil' }
    ],
    owner: [
      { key: 'dasbor', icon: 'home',  label: 'Dasbor' },
      { key: 'rekap',  icon: 'chart', label: 'Rekap' },
      { key: 'kelola', icon: 'users', label: 'Karyawan' },
      { key: 'profil', icon: 'user',  label: 'Profil' }
    ]
  };

  const STATUS = {
    ok:     { label: 'Tepat waktu', tone: 'ok',   icon: 'check' },
    late:   { label: 'Terlambat',   tone: 'warn', icon: 'clock' },
    absent: { label: 'Tidak hadir', tone: 'bad',  icon: 'x' },
    wait:   { label: 'Belum hadir', tone: 'mut',  icon: 'clock' }
  };

  // Harus sama dengan FACE_STATUS di backend dan quality gate di face-service.
  const FACE_STATUS = {
    match:         { label: 'Wajah cocok',           tone: 'ok' },
    mismatch:      { label: 'Wajah tidak cocok',     tone: 'bad' },
    no_face:       { label: 'Wajah tidak terdeteksi', tone: 'bad' },
    low_quality:   { label: 'Kualitas foto rendah',  tone: 'warn' },
    no_enrollment: { label: 'Belum daftar wajah',    tone: 'mut' },
    skipped:       { label: 'Verifikasi dilewati',   tone: 'mut' }
  };
  const QUALITY = { blurMin: 40, brightnessMin: 45, brightnessMax: 220 };

  function faceBadge(status, score) {
    if (!status) return '';
    const s = FACE_STATUS[status] || { label: status, tone: 'mut' };
    const pct = score == null ? '' : ` • ${Math.round(Number(score) * 100)}%`;
    return `<span class="tag t-${s.tone}">${esc(s.label + pct)}</span>`;
  }

  const state = {
    screen: 'login',
    token: localStorage.getItem(TOKEN_KEY) || '',
    user: null,

    // data karyawan
    today: null,
    hist: { off: 0, data: null },
    histRecent: null,

    // data owner
    owner: {
      filter: 'all', off: 0, day: 0,
      staff: null, from: 'dasbor',
      dash: null, recap: null, detail: null, employees: null
    },

    // kamera & form
    photo: null,
    stream: null,
    camError: '',
    cameraMode: 'clockin',       // 'clockin' | 'enroll'
    photoCheck: null,            // hasil quality gate browser
    face: { enrolled: false, data: null, lastVerification: null },
    form: { mode: 'add', id: null, data: null },
    zoom: null,
    retry: null
  };

  /* 3) HELPER, OVERLAY & API ------------------------------------------------ */
  const $ = (id) => document.getElementById(id);
  const pad = (n) => String(n).padStart(2, '0');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  const initials = (name) =>
    String(name || '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  const greeting = () => {
    const h = wibParts().hour;
    if (h < 11) return 'pagi';
    if (h < 15) return 'siang';
    if (h < 18) return 'sore';
    return 'malam';
  };
  const fmtMin = (m) => `${pad(Math.floor(m / 60))}:${pad(Math.round(m) % 60)}`;
  const dur = (m) => `${Math.floor(m / 60)} Jam ${pad(Math.round(m) % 60)} Mnt`;
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const hmMin = (s) => {
    if (!s) return null;
    const [h, m] = String(s).split(':').map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
  };
  const parseHM = (s) => {
    const m = hmMin(s);
    if (m == null) return null;
    const d = new Date();
    d.setHours(Math.floor(m / 60), m % 60, 0, 0);
    return d;
  };

  // Semua hitungan waktu memakai WIB supaya sinkron dengan backend.
  function wibParts() {
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    });
    const out = {};
    for (const p of fmt.formatToParts(new Date())) {
      if (p.type !== 'literal') out[p.type] = Number(p.value);
    }
    return out;
  }
  const wibHM = () => { const p = wibParts(); return `${pad(p.hour)}:${pad(p.minute)}`; };
  const wibHMS = () => { const p = wibParts(); return `${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`; };
  const nowMinWIB = () => { const p = wibParts(); return p.hour * 60 + p.minute; };
  const dayStr = (back = 0) => {
    const p = wibParts();
    return ymd(new Date(p.year, p.month - 1, p.day - back));
  };
  const dayDate = (back = 0) => new Date(`${dayStr(back)}T00:00:00`);
  const fmtDay = (d) =>
    d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });

  const monthOf = (off) => {
    const p = wibParts();
    const d = new Date(p.year, p.month - 1 - off, 1);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  };
  const monthLabel = (off) => {
    const [y, m] = monthOf(off).split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  };
  const offOfDate = (dateStr) => {
    const [y, m] = String(dateStr).split('-').map(Number);
    const p = wibParts();
    return (p.year - y) * 12 + (p.month - m);
  };
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const DAYS_BACK = Math.round((dayDate(0) - new Date(`${monthOf(MONTHS - 1)}-01T00:00:00`)) / 864e5);

  const fileUrl = (p) => {
    if (!p) return null;
    return /^https?:\/\//i.test(p) ? p : ORIGIN + p;
  };

  // Quality gate ringan di browser (brightness + variansi Laplacian).
  // Hasil akhir tetap diputuskan face-service; ini hanya mencegah foto jelas
  // gagal terkirim dan menghemat kuota.
  function photoQuality(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          const scale = Math.min(1, 640 / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, w, h);
          const { data } = ctx.getImageData(0, 0, w, h);

          const gray = new Float32Array(w * h);
          let sum = 0;
          for (let i = 0, j = 0; i < data.length; i += 4, j++) {
            const g = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
            gray[j] = g; sum += g;
          }
          const brightness = sum / (w * h);

          let lapSum = 0, lapSq = 0, n = 0;
          for (let y = 1; y < h - 1; y++) {
            for (let x = 1; x < w - 1; x++) {
              const i = y * w + x;
              const v = gray[i - w] + gray[i + w] + gray[i - 1] + gray[i + 1] - 4 * gray[i];
              lapSum += v; lapSq += v * v; n++;
            }
          }
          const mean = n ? lapSum / n : 0;
          const blur = n ? lapSq / n - mean * mean : 0;
          const pass = blur >= QUALITY.blurMin
            && brightness >= QUALITY.brightnessMin
            && brightness <= QUALITY.brightnessMax;
          const reason = brightness < QUALITY.brightnessMin ? 'Terlalu gelap'
            : brightness > QUALITY.brightnessMax ? 'Terlalu terang'
              : blur < QUALITY.blurMin ? 'Foto kurang tajam' : '';
          resolve({
            brightness: Math.round(brightness),
            blur: Math.round(blur),
            pass,
            reason
          });
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = reject;
      img.src = dataUrl;
    });
  }

  const minStatus = (m) => (m < 480 ? 'invalid' : m > 600 ? 'late' : 'ok');
  const checkEntry = () => {
    const s = minStatus(nowMinWIB());
    if (s === 'invalid') toast('Presensi masuk dibuka mulai 08:00 WIB', 3200);
    return s;
  };

  const workTime = () => {
    const inM = hmMin(state.today && state.today.clockIn);
    if (inM == null) return '0 Jam 00 Mnt';
    const outM = hmMin(state.today && state.today.clockOut);
    return dur(Math.max(0, (outM == null ? nowMinWIB() : outM) - inM));
  };

  // ---- Loading / error state ----------------------------------------------
  let busyEl, errEl, errMsgEl;
  function initOverlays() {
    const phone = document.querySelector('.phone');

    busyEl = document.createElement('div');
    busyEl.className = 'busy';
    busyEl.hidden = true;
    busyEl.innerHTML = '<div class="spinner"></div><span>Memuat data…</span>';

    errEl = document.createElement('div');
    errEl.className = 'errbox';
    errEl.hidden = true;
    errEl.innerHTML = `
      <b>Gagal memuat data</b>
      <span class="mut" id="errmsg"></span>
      <div class="row2">
        <button class="cb" data-act="retryLoad">Coba lagi</button>
        <button class="cb" data-act="dismissErr">Tutup</button>
      </div>`;

    phone.append(busyEl, errEl);
    errMsgEl = $('errmsg');
  }
  const setBusy = (on) => { if (busyEl) busyEl.hidden = !on; };
  function showError(msg, retry) {
    errMsgEl.textContent = msg;
    state.retry = typeof retry === 'function' ? retry : null;
    errEl.hidden = false;
  }
  function hideError() {
    errEl.hidden = true;
    state.retry = null;
  }

  let toastTimer;
  const toast = (msg, ms = 1800) => {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms);
  };

  // ---- PEMANGGIL API -------------------------------------------------------
  async function api(path, { method = 'GET', body, noAuth = false } = {}) {
    setBusy(true);
    const headers = {};
    if (!noAuth && state.token) headers.Authorization = `Bearer ${state.token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    try {
      const res = await fetch(API + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
      });

      let payload = {};
      try { payload = await res.json(); } catch (_) { /* response kosong */ }

      if (!res.ok) {
        const err = new Error(payload.error?.message || `Permintaan gagal (${res.status}).`);
        err.status = res.status;
        if (res.status === 401 && !noAuth) {
          state.token = '';
          state.user = null;
          localStorage.removeItem(TOKEN_KEY);
        }
        throw err;
      }
      return payload;
    } catch (e) {
      if (!e.status) throw new Error('Tidak bisa terhubung ke server. Pastikan backend berjalan.');
      throw e;
    } finally {
      setBusy(false);
    }
  }

  function clearSession() {
    state.token = '';
    state.user = null;
    state.today = null;
    state.hist.data = null;
    state.histRecent = null;
    Object.assign(state.owner, { dash: null, recap: null, detail: null, employees: null });
    localStorage.removeItem(TOKEN_KEY);
  }

  /* 4) KOMPONEN ------------------------------------------------------------- */
  const iconBox = (icon, color) =>
    `<div class="ico" style="background:${color}22;color:${color}">${icon}</div>`;

  const header = (title, back) => `
    <div class="top">
      <button class="ib" aria-label="Kembali" data-go="${back}">${ICON.back}</button>
      <h2>${title}</h2>
      <span style="width:36px"></span>
    </div>`;

  const menuItem = ({ icon, color, title, sub = '', go: to, msg, act }) => `
    <div class="item" role="button" tabindex="0"${to ? ` data-go="${to}"` : ''}${msg ? ` data-toast="${esc(msg)}"` : ''}${act ? ` data-act="${act}"` : ''}>
      ${iconBox(icon, color)}
      <div style="flex:1">
        <b>${esc(title)}</b>${sub ? `<span class="mut sm">${esc(sub)}</span>` : ''}
      </div>
      <span class="mut">${ICON.chev}</span>
    </div>`;

  const historyItem = (h) => `
    <div class="card item">
      ${h.lead || `<div class="ico" style="background:var(--${h.tone}-bg);color:var(--${h.tone}-soft)">${ICON[h.icon]}</div>`}
      <div style="flex:1">
        <b>${esc(h.date)}</b>
        <span class="mut sm">In: ${esc(h.in)} • Out: ${esc(h.out)}</span>
      </div>
      ${h.faceStatus ? faceBadge(h.faceStatus, h.faceScore) : ''}
      <span class="tag t-${h.tone}">${esc(h.label)}</span>
    </div>`;

  // Foto dari response backend (bukan lagi data URL lokal).
  const shot = (r) => {
    if (!r.clockIn) return null;
    const url = fileUrl(r.photoUrl);
    return url
      ? `<button class="thumb" aria-label="Perbesar foto" data-act="zoom" data-id="${esc(url)}"><img src="${esc(url)}" alt=""></button>`
      : `<div class="thumb" title="Foto belum tersedia">${ICON.camera}</div>`;
  };

  const stat = (tone, n, label) =>
    `<div class="card stat"><b style="color:var(--${tone}-soft)">${n}</b><span class="mut">${label}</span></div>`;

  const stepBar = (label, act, canPrev, canNext) => `
    <div class="mbar">
      <button class="ib" aria-label="Sebelumnya" data-act="${act}" data-id="1"${canPrev ? '' : ' disabled'}>${ICON.back}</button>
      <b>${label}</b>
      <button class="ib" aria-label="Berikutnya" data-act="${act}" data-id="-1"${canNext ? '' : ' disabled'}>${ICON.chev}</button>
    </div>`;

  const chips = (items, cur) => `
    <div class="chips" role="group" aria-label="Filter status">
      ${items.map(([k, label, n]) =>
        `<button class="chip${k === cur ? ' on' : ''}" aria-pressed="${k === cur}" data-act="filter" data-id="${k}">${label} ${n}</button>`
      ).join('')}
    </div>`;

  const staffRow = (s, sub, right) => `
    <div class="card item" role="button" tabindex="0" data-act="open" data-id="${esc(s.id)}">
      <div class="av" style="width:36px;height:36px;font-size:12px">${initials(s.name)}</div>
      <div style="flex:1">
        <b>${esc(s.name)}</b>
        <span class="mut sm">${sub}</span>
      </div>
      ${right}
    </div>`;

  const rowSub = (s, r) => `${esc(s.id)} • ${
    r.clockIn
      ? `${esc(r.clockIn)} – ${r.clockOut ? esc(r.clockOut) : 'bekerja'}`
      : r.status === 'absent' ? 'Tidak ada presensi' : 'Belum presensi'
  }`;

  const toRow = (r) => {
    const st = STATUS[r.status] || STATUS.wait;
    return {
      date: fmtDay(new Date(`${r.date}T00:00:00`)),
      in: r.clockIn || '–',
      out: r.clockOut || '–',
      label: r.statusLabel || st.label,
      tone: st.tone,
      icon: st.icon,
      faceStatus: r.faceStatus || null,
      faceScore: r.faceScore == null ? null : r.faceScore
    };
  };

  const field = (id, label, value, { type = 'text', readonly = false, autocomplete = '' } = {}) => `
    <label class="lbl" for="${id}">${label}</label>
    <input id="${id}" class="inp" type="${type}" value="${esc(value)}"${readonly ? ' readonly' : ''}${autocomplete ? ` autocomplete="${autocomplete}"` : ''}>`;

  const placeholder = (text = 'Memuat data…') =>
    `<p class="mut sm" style="text-align:center;margin:24px 0">${text}</p>`;

  /* 5) LAYAR ---------------------------------------------------------------- */
  const VIEWS = {
    login: () => `
      <div style="text-align:center;margin-top:40px">
        <div class="av" style="width:56px;height:56px;border-radius:16px;margin:0 auto 12px">${ICON.clock}</div>
        <h1 style="letter-spacing:.5px;font-size:20px">PRESENSI KANTIN KITA</h1>
        <p class="mut sm" style="margin-top:4px">Sistem absensi karyawan digital</p>
      </div>
      <h1 style="margin:40px 0 4px;font-size:18px">Selamat datang! 👋</h1>
      <p class="mut sm">Masuk dengan akun karyawan Anda</p>
      ${field('u', 'Username / NIP', '', { autocomplete: 'username' })}
      ${field('p', 'Password', '', { type: 'password', autocomplete: 'current-password' })}
      <div style="margin:14px 0 18px;font-size:11px">
        <label><input type="checkbox" checked style="accent-color:#2563eb"> Ingat saya</label>
      </div>
      <button class="btn" data-act="login">Masuk ke dashboard</button>
      <p class="mut sm" style="text-align:center;margin-top:36px">Presensi Kantin Kita • Mobile</p>`,

    home: () => {
      const user = state.user;
      const rec = state.today;
      const inStatus = rec && rec.status !== 'wait' ? rec.status : null;
      const inPhoto = fileUrl(rec && rec.photoUrl);
      const st = STATUS[inStatus];
      const [statusText, statusClass] = st ? [st.label, `t-${st.tone}`] : ['Belum absen', 't-mut'];
      const date = dayDate(0)
        .toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
        .toUpperCase();
      const rows = (state.histRecent || []).filter((r) => r.date !== dayStr(0)).slice(0, 3);
      const faceState = state.face || { enrolled: false };
      const last = faceState.lastVerification;
      const lastText = last
        ? new Date(`${String(last.at).replace(' ', 'T')}`).toLocaleString('id-ID', {
            day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
          })
        : null;

      return `
        <div class="top">
          <div class="av" style="width:40px;height:40px;font-size:13px">${initials(user.name)}</div>
          <div style="flex:1">
            <span class="mut sm">Selamat ${greeting()} 👋</span>
            <b style="display:block">${esc(user.name)}</b>
          </div>
        </div>

        <div class="hero">
          <span class="pill">${date}</span>
          <div class="clk"><span id="clk">${wibHMS()}</span> <small style="font-size:11px;color:#93c5fd">WIB</small></div>
          <p class="sm" style="color:#93c5fd;margin-bottom:16px">📍 ${esc(WORKPLACE)}</p>
          ${inPhoto ? `<div class="shot"><img src="${esc(inPhoto)}" alt="Foto clock in"><span>Clock in ${esc(rec.clockIn)}</span></div>` : ''}
          <div class="row2">
            <button class="cb go" data-act="cin"${rec && rec.clockIn ? ' disabled' : ''}>Clock in</button>
            <button class="cb" data-act="cout"${!rec || !rec.clockIn || rec.clockOut ? ' disabled' : ''}>Clock out</button>
          </div>
        </div>

        <div class="row2">
          <div class="card" style="padding:14px">
            <span class="mut sm">Jam kerja</span>
            <b id="wk" style="display:block;margin-top:6px;font-size:13px">${workTime()}</b>
          </div>
          <div class="card" style="padding:14px">
            <span class="mut sm">Status hari ini</span>
            <span class="tag ${statusClass}" style="display:inline-block;margin-top:6px">${statusText}</span>
            ${rec && rec.faceStatus ? `<span style="display:block;margin-top:6px">${faceBadge(rec.faceStatus, rec.faceScore)}</span>` : ''}
          </div>
        </div>

        <div class="card" style="padding:14px;margin-top:12px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
            <div>
              <b style="font-size:13px">Verifikasi wajah</b>
              <span class="mut sm" style="display:block;margin-top:2px">${faceState.enrolled
                ? 'Aktif — wajah dicocokkan setiap clock in'
                : 'Belum aktif — daftarkan wajah agar clock in diverifikasi'}</span>
              ${lastText ? `<span class="mut sm" style="display:block;margin-top:2px">Terakhir: ${esc(FACE_STATUS[last.decision]?.label || last.decision)} • ${esc(lastText)}</span>` : ''}
            </div>
            <span class="tag t-${faceState.enrolled ? 'ok' : 'mut'}">${faceState.enrolled ? 'Aktif' : 'Belum'}</span>
          </div>
          <button class="btn alt" style="margin-top:12px" data-act="enrollFace">${faceState.enrolled ? 'Perbarui data wajah' : 'Daftarkan wajah'}</button>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;margin:22px 0 10px">
          <b style="font-size:13px">Riwayat terakhir</b>
          <a href="#" class="sm" style="color:#60a5fa;text-decoration:none" data-go="riwayat">Lihat semua</a>
        </div>
        ${rows.length ? rows.map(toRow).map(historyItem).join('') : placeholder('Belum ada riwayat terakhir')}`;
    },

    kamera: () => {
      const { photo, camError, cameraMode, photoCheck } = state;
      const enrolling = cameraMode === 'enroll';
      const stage = photo
        ? `<img class="cam-view" src="${esc(photo)}" alt="Hasil foto presensi">`
        : camError
          ? `<div class="cam-empty">${ICON.camera}<p>${esc(camError)}</p></div>`
          : '<video id="cam" class="cam-view" autoplay playsinline muted></video><div class="cam-guide"></div>';

      const hint = photo
        ? (enrolling
            ? 'Pastikan wajah terlihat jelas dan menghadap kamera.'
            : 'Pastikan wajah terlihat jelas, lalu kirim.')
        : camError ? '' : (enrolling
            ? 'Daftarkan wajah: posisikan wajah di dalam bingkai.'
            : 'Posisikan wajah di dalam bingkai.');

      const quality = photo && photoCheck
        ? (photoCheck.pass
            ? `<span class="tag t-ok">Foto layak • terang ${photoCheck.brightness}</span>`
            : `<span class="tag t-warn">${esc(photoCheck.reason || 'Kualitas kurang')} • ambil ulang</span>`)
        : '';

      const actions = photo
        ? `<div class="row2">
             <button class="btn alt" data-act="retake">Ulangi</button>
             <button class="btn" data-act="send"${photoCheck && !photoCheck.pass ? ' disabled' : ''}>${enrolling ? 'Simpan wajah' : 'Kirim &amp; Clock in'}</button>
           </div>`
        : camError
          ? `<div class="row2">
               <button class="btn alt" data-act="retry">Coba lagi</button>
               <button class="btn" data-act="pick">Ambil foto</button>
             </div>
             <input id="camfile" type="file" accept="image/*" capture="user" hidden>`
          : '<button class="shutter" aria-label="Ambil foto" data-act="snap"></button>';

      return `
        ${header(enrolling ? 'Daftarkan wajah' : 'Foto presensi', 'home')}
        <div class="cam">${stage}</div>
        <p class="mut sm" style="text-align:center;margin:12px 0 8px;min-height:14px">${hint}</p>
        ${quality ? `<p style="text-align:center;margin:0 0 12px">${quality}</p>` : ''}
        ${actions}`;
    },

    riwayat: () => {
      const data = state.hist.data;
      const rows = data ? data.records.filter((r) => r.date !== dayStr(0)) : [];
      const n = data ? data.stats : { ok: 0, late: 0, absent: 0 };

      return `
        <div class="top"><h2>Riwayat presensi</h2></div>
        ${stepBar(monthLabel(state.hist.off), 'hmonth', state.hist.off < MONTHS - 1, state.hist.off > 0)}

        <div class="row2">
          ${stat('ok', n.ok, STATUS.ok.label)}
          ${stat('warn', n.late, STATUS.late.label)}
          ${stat('bad', n.absent, STATUS.absent.label)}
        </div>

        <b style="display:block;margin:22px 0 10px;font-size:13px">Daftar presensi</b>
        ${data
          ? (rows.length ? rows.map(toRow).map(historyItem).join('') : placeholder('Belum ada riwayat bulan ini'))
          : placeholder()}`;
    },

    dasbor: () => {
      const user = state.user;
      const o = state.owner;
      const d = state.owner.dash;
      const rows = d ? d.employees : [];
      const n = d ? d.counts : { ok: 0, late: 0, absent: 0, wait: 0 };
      const hadir = n.ok + n.late;
      const total = d ? d.total : 0;
      const fc = d ? (d.faceCounts || {}) : {};

      const third = o.day ? 'absent' : 'wait';
      const items = [
        ['all', 'Semua', rows.length],
        ['ok', STATUS.ok.label, n.ok],
        ['late', STATUS.late.label, n.late],
        [third, STATUS[third].label, n[third]]
      ];
      const f = items.some(([k]) => k === o.filter) ? o.filter : 'all';
      const shown = rows
        .filter((r) => f === 'all' || r.status === f)
        .sort((a, b) => (hmMin(a.clockIn) ?? 1e4) - (hmMin(b.clockIn) ?? 1e4));

      const label = o.day === 0 ? 'Hari ini' : o.day === 1 ? 'Kemarin' : fmtDay(dayDate(o.day));
      const date = dayDate(o.day)
        .toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
        .toUpperCase();

      return `
        <div class="top">
          <div class="av" style="width:40px;height:40px;font-size:13px">${initials(user.name)}</div>
          <div style="flex:1">
            <span class="mut sm">Selamat ${greeting()} 👋</span>
            <b style="display:block">${esc(user.name)}</b>
          </div>
        </div>

        ${stepBar(label, 'day', o.day < DAYS_BACK, o.day > 0)}

        <div class="hero" style="margin-top:0">
          <span class="pill">${date}</span>
          <div class="clk">${hadir}/${total}</div>
          <p class="sm" style="color:#93c5fd">${o.day ? 'karyawan hadir' : 'karyawan sudah presensi'}</p>
          <div class="bar"><i style="width:${total ? Math.round((hadir / total) * 100) : 0}%"></i></div>
        </div>

        <div class="row2">
          ${stat('ok', n.ok, STATUS.ok.label)}
          ${stat('warn', n.late, STATUS.late.label)}
          ${stat(STATUS[third].tone, n[third], STATUS[third].label)}
        </div>

        <div class="card" style="padding:14px;margin-top:10px">
          <b style="font-size:13px">Verifikasi wajah ${o.day === 0 ? 'hari ini' : 'pada tanggal ini'}</b>
          <span class="mut sm" style="display:block;margin-top:4px">
            Cocok ${fc.match || 0} • Tidak cocok ${fc.mismatch || 0} •
            Dilewati ${(fc.skipped || 0) + (fc.no_enrollment || 0)} •
            Gagal deteksi ${(fc.no_face || 0) + (fc.low_quality || 0)}
          </span>
        </div>

        <b style="display:block;margin:22px 0 10px;font-size:13px">Presensi karyawan</b>
        ${chips(items, f)}
        ${d
          ? (shown.length
              ? shown.map((r) => staffRow(r, rowSub(r, r),
                  `<span class="tag t-${STATUS[r.status].tone}">${esc(r.statusLabel)}</span>`
                  + (r.faceStatus ? ` ${faceBadge(r.faceStatus, r.faceScore)}` : ''))).join('')
              : placeholder('Tidak ada karyawan pada filter ini'))
          : placeholder()}`;
    },

    rekap: () => {
      const o = state.owner;
      const data = state.owner.recap;
      const per = data ? data.perEmployee : [];
      const all = data ? data.totals : { ok: 0, late: 0, absent: 0 };
      const done = data ? data.recorded : 0;
      const rate = data && data.rate != null ? `${data.rate}%` : '–';

      return `
        <div class="top"><h2>Rekap kehadiran</h2></div>
        ${stepBar(monthLabel(o.off), 'month', o.off < MONTHS - 1, o.off > 0)}

        <div class="hero" style="margin-top:0">
          <span class="pill">TINGKAT KEHADIRAN</span>
          <div class="clk">${rate}</div>
          <p class="sm" style="color:#93c5fd">${done} data presensi • ${data ? data.totalEmployees : 0} karyawan</p>
        </div>

        <div class="row2">
          ${stat('ok', all.ok, STATUS.ok.label)}
          ${stat('warn', all.late, STATUS.late.label)}
          ${stat('bad', all.absent, STATUS.absent.label)}
        </div>

        <b style="display:block;margin:22px 0 10px;font-size:13px">Per karyawan</b>
        ${data
          ? (per.length
              ? per.map((e) => staffRow(e,
                  `Hadir ${e.ok + e.late} • Terlambat ${e.late} • Tidak hadir ${e.absent}`
                  + (e.face ? ` • Wajah cocok ${e.face.match}` : ''),
                  `<span class="mut">${ICON.chev}</span>`)).join('')
              : placeholder('Belum ada karyawan aktif'))
          : placeholder()}

        <button class="btn alt ic" style="margin-top:6px" data-act="export">${ICON.download} Ekspor CSV bulan ini</button>`;
    },

    staff: () => {
      const o = state.owner;
      const detail = state.owner.detail;
      const s = detail?.employee || { id: '', name: '…', active: false };
      const t = detail?.summary;
      const stats = detail?.stats || { ok: 0, late: 0, absent: 0 };
      const records = detail?.records || [];
      const avg = t && t.avgClockIn ? t.avgClockIn : '–';

      return `
        ${header('Detail karyawan', o.from)}
        <div class="card who">
          <div class="av" style="width:56px;height:56px;border:2px solid #fff;font-size:16px">${initials(s.name)}</div>
          <div>
            <b style="font-size:16px">${esc(s.name)}</b>
            <span class="sm" style="display:block;color:#bfdbfe">${esc(s.id)}</span>
            <span class="tag ${s.active ? 't-ok' : 't-mut'}" style="display:inline-block;margin-top:6px">${s.active ? 'Aktif' : 'Nonaktif'} / ${esc(s.id)}</span>
          </div>
        </div>

        ${stepBar(monthLabel(o.off), 'month', o.off < MONTHS - 1, o.off > 0)}

        <div class="row2">
          ${stat('ok', stats.ok, STATUS.ok.label)}
          ${stat('warn', stats.late, STATUS.late.label)}
          ${stat('bad', stats.absent, STATUS.absent.label)}
        </div>
        <div class="row2" style="margin-top:10px">
          <div class="card" style="padding:14px">
            <span class="mut sm">Total jam kerja</span>
            <b style="display:block;margin-top:6px;font-size:13px">${t ? dur(t.totalMinutes) : '–'}</b>
          </div>
          <div class="card" style="padding:14px">
            <span class="mut sm">Rata-rata masuk</span>
            <b style="display:block;margin-top:6px;font-size:13px">${avg}</b>
          </div>
        </div>

        ${(() => {
          const f = detail && detail.face;
          const ver = f && f.verifications ? f.verifications.slice(0, 3) : [];
          return `
          <div class="card" style="padding:14px;margin-top:10px">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
              <b style="font-size:13px">Verifikasi wajah</b>
              <span class="tag t-${f && f.enrolled ? 'ok' : 'mut'}">${f && f.enrolled ? 'Terdaftar' : 'Belum'}</span>
            </div>
            <span class="mut sm" style="display:block;margin-top:4px">${f && f.enrolled
              ? `Model ${esc(f.enrollment.model_version)} • didaftarkan ${esc(String(f.enrollment.enrolled_at).slice(0, 10))}`
              : 'Karyawan belum mendaftarkan wajah.'}</span>
            ${ver.length ? `<div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">${ver.map((v) => faceBadge(v.decision, v.score)).join('')}</div>` : ''}
          </div>`;
        })()}

        <b style="display:block;margin:22px 0 10px;font-size:13px">Riwayat presensi</b>
        ${detail
          ? (records.length
              ? records.map((r) => historyItem({ ...toRow(r), lead: shot(r) })).join('')
              : placeholder('Belum ada presensi bulan ini'))
          : placeholder()}
        ${state.zoom ? `<div class="lightbox" data-act="unzoom"><img src="${esc(state.zoom)}" alt="Foto presensi"><p class="mut sm">Ketuk untuk menutup</p></div>` : ''}`;
    },

    kelola: () => {
      const list = state.owner.employees || [];
      return `
        <div class="top"><h2>Kelola karyawan</h2></div>
        <button class="btn ic" data-act="add">${ICON.plus} Tambah karyawan</button>

        <b style="display:block;margin:22px 0 10px;font-size:13px">Daftar karyawan (${list.length})</b>
        ${list.length
          ? list.map((s) => `
            <div class="card item" role="button" tabindex="0" data-act="edit" data-id="${esc(s.id)}">
              <div class="av" style="width:36px;height:36px;font-size:12px">${initials(s.name)}</div>
              <div style="flex:1">
                <b>${esc(s.name)}</b>
                <span class="mut sm">${esc(s.id)}</span>
              </div>
              <span class="tag t-${s.active ? 'ok' : 'mut'}">${s.active ? 'Aktif' : 'Nonaktif'}</span>
            </div>`).join('')
          : placeholder()}
        ${state.owner.employees ? '' : placeholder()}`;
    },

    form: () => {
      const f = state.form;
      const edit = f.mode === 'edit';
      const s = edit
        ? (f.data || { id: f.id, name: '', active: true })
        : { id: '', name: '' };
      return `
        ${header(edit ? 'Edit karyawan' : 'Tambah karyawan', 'kelola')}
        ${field('sid', 'ID / NIP', s.id, { readonly: edit, autocomplete: 'off' })}
        ${field('sn', 'NAMA LENGKAP', s.name)}
        ${field('sp', edit ? 'PASSWORD BARU (KOSONGKAN JIKA TIDAK DIGANTI)' : 'PASSWORD AWAL', '', { type: 'password', autocomplete: 'new-password' })}
        <button class="btn" style="margin-top:28px" data-act="saveStaff">Simpan</button>
        ${edit ? `<button class="btn alt" style="margin-top:10px;color:#f87171" data-act="toggleStaff">${s.active === false ? 'Aktifkan kembali' : 'Nonaktifkan karyawan'}</button>` : ''}`;
    },

    profil: () => {
      const u = state.user;
      return `
        <div class="top"><h2>Profil saya</h2></div>
        <div class="card" style="padding:18px;display:flex;gap:14px;align-items:center;background:linear-gradient(135deg,#1d4ed8,#172554)">
          <div class="av" style="width:56px;height:56px;border:2px solid #fff;font-size:16px">${initials(u.name)}</div>
          <div>
            <b style="font-size:16px">${esc(u.name)}</b>
            <span class="tag t-ok" style="display:inline-block;margin-top:6px">Aktif / ${esc(u.id)}</span>
          </div>
        </div>

        <span class="lbl">PENGATURAN AKUN</span>
        <div class="card menu">
          ${menuItem({ icon: ICON.user, color: '#60a5fa', title: 'Informasi pribadi', go: 'info' })}
          ${menuItem({
            icon: ICON.camera, color: '#a78bfa', title: 'Data wajah',
            sub: state.face && state.face.enrolled ? 'Aktif — terdaftar' : 'Belum terdaftar',
            act: 'enrollFace'
          })}
        </div>

        <span class="lbl">LAINNYA</span>
        <div class="card menu">
          ${menuItem({ icon: ICON.out, color: '#f87171', title: 'Keluar akun', act: 'logout' })}
        </div>`;
    },

    info: () => {
      const u = state.user;
      return `
        ${header('Informasi pribadi', 'profil')}
        <div style="text-align:center">
          <div class="av" style="width:56px;height:56px;margin:0 auto 6px">${initials(u.name)}</div>
        </div>
        ${field('id', 'ID PENGGUNA', u.id, { readonly: true })}
        ${field('n', 'NAMA LENGKAP', u.name)}
        ${field('e', 'EMAIL', u.email)}
        ${field('w', 'NOMOR WHATSAPP', u.wa)}
        ${field('f', 'TEMPAT KERJA', u.workplace, { readonly: true })}
        <button class="btn" style="margin-top:28px" data-act="save">Simpan perubahan</button>`;
    }
  };

  /* 6) RENDER --------------------------------------------------------------- */
  function draw() {
    $('scr').innerHTML = (VIEWS[state.screen] || VIEWS.login)();
    const nav = $('nav');
    const tabs = state.user ? (TABS[state.user.role] || []) : [];
    const showNav = Boolean(state.user) && tabs.some((t) => t.key === state.screen);
    nav.style.display = showNav ? 'flex' : 'none';
    nav.innerHTML = showNav
      ? tabs.map((t) => {
          const on = t.key === state.screen;
          return `<button class="${on ? 'on' : ''}" aria-label="${t.label}"${on ? ' aria-current="page"' : ''} data-go="${t.key}">${ICON[t.icon]}</button>`;
        }).join('')
      : '';
    tick();
  }

  function tick() {
    const clk = $('clk');
    if (clk) clk.textContent = wibHMS();
    const wk = $('wk');
    if (wk) wk.textContent = workTime();
  }

  /* 7) DATA LOADER ---------------------------------------------------------- */
  const DATA_SCREENS = new Set(['home', 'riwayat', 'dasbor', 'rekap', 'staff', 'kelola', 'form', 'profil']);

  async function load() {
    if (!state.user || !DATA_SCREENS.has(state.screen)) return;
    const s = state.screen;
    try {
      if (s === 'home') {
        const [a, b, c] = await Promise.all([
          api('/presensi/today'),
          api(`/presensi/history?month=${monthOf(0)}`),
          api('/face/status')
        ]);
        state.today = a.data.record;
        state.histRecent = b.data.records;
        state.face = c.data;
      } else if (s === 'profil') {
        state.face = (await api('/face/status')).data;
      } else if (s === 'riwayat') {
        state.hist.data = (await api(`/presensi/history?month=${monthOf(state.hist.off)}`)).data;
      } else if (s === 'dasbor') {
        state.owner.dash = (await api(`/owner/dashboard?date=${dayStr(state.owner.day)}`)).data;
      } else if (s === 'rekap') {
        state.owner.recap = (await api(`/owner/recap?month=${monthOf(state.owner.off)}`)).data;
      } else if (s === 'staff') {
        const id = encodeURIComponent(state.owner.staff || '');
        state.owner.detail = (await api(`/owner/employees/${id}?month=${monthOf(state.owner.off)}`)).data;
      } else if (s === 'kelola') {
        state.owner.employees = (await api('/employees?includeInactive=true')).data.employees;
      } else if (s === 'form' && state.form.mode === 'edit') {
        const id = encodeURIComponent(state.form.id || '');
        state.form.data = (await api(`/employees/${id}`)).data.employee;
      }
      hideError();
    } catch (e) {
      if (e.status === 401) {
        clearSession();
        go('login');
        return;
      }
      showError(e.message, load);
    } finally {
      draw();
    }
  }

  function go(screen) {
    if (state.screen === 'kamera' && screen !== 'kamera') {
      stopCamera();
      state.photo = null;
      state.photoCheck = null;
      state.camError = '';
    }
    state.screen = screen;
    state.zoom = null;
    hideError();
    draw();
    load(); // load() menggambar ulang setelah data datang
  }

  /* 8) AKSI & EVENT --------------------------------------------------------- */
  const ACTIONS = {
    login() {
      const id = $('u').value.trim();
      const pass = $('p').value;
      if (!id || !pass) { toast('Isi username dan password'); return false; }
      (async () => {
        try {
          const r = await api('/auth/login', {
            method: 'POST', body: { username: id, password: pass }, noAuth: true
          });
          state.token = r.data.token;
          state.user = r.data.user;
          localStorage.setItem(TOKEN_KEY, state.token);
          hideError();
          go(state.user.role === 'owner' ? 'dasbor' : 'home');
        } catch (e) {
          toast(e.message, 2800);
        }
      })();
    },

    logout() {
      clearSession();
      stopCamera();
      state.photo = null;
      state.camError = '';
      state.cameraMode = 'clockin';
      state.photoCheck = null;
      state.face = { enrolled: false, data: null, lastVerification: null };
      go('login');
    },

    cin() {
      if (checkEntry() === 'invalid') return;
      state.photo = null;
      state.camError = '';
      state.photoCheck = null;
      state.cameraMode = 'clockin';
      go('kamera');
      startCamera();
    },

    enrollFace() {
      state.photo = null;
      state.camError = '';
      state.photoCheck = null;
      state.cameraMode = 'enroll';
      go('kamera');
      startCamera();
    },

    snap() {
      const video = $('cam');
      if (!video || !video.videoWidth) { toast('Kamera belum siap'); return; }
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0);
      state.photo = canvas.toDataURL('image/jpeg', 0.85);
      stopCamera();
      state.photoCheck = null;
      draw();
      photoQuality(state.photo)
        .then((q) => { state.photoCheck = q; if (state.screen === 'kamera') draw(); })
        .catch(() => {});
    },

    retake() {
      state.photo = null;
      state.camError = '';
      state.photoCheck = null;
      draw();
      startCamera();
    },

    retry() {
      state.camError = '';
      draw();
      startCamera();
    },

    pick() { $('camfile').click(); },

    send() {
      if (!state.photo) return;
      const enrolling = state.cameraMode === 'enroll';
      if (!enrolling && checkEntry() === 'invalid') return go('home');
      if (state.photoCheck && !state.photoCheck.pass) {
        toast(`${state.photoCheck.reason || 'Kualitas foto kurang'}. Ambil ulang foto.`, 3000);
        return;
      }
      const photo = state.photo;
      (async () => {
        try {
          if (enrolling) {
            const r = await api('/face/enroll', { method: 'POST', body: { photo } });
            state.face = { ...(state.face || {}), enrolled: true, data: r.data.enrollment };
            state.photo = null;
            state.photoCheck = null;
            state.cameraMode = 'clockin';
            go('home');
            toast(r.message, 3200);
            return;
          }
          const r = await api('/presensi/clock-in', { method: 'POST', body: { photo } });
          state.today = r.data.record;
          state.photo = null;
          state.photoCheck = null;
          go('home');
          toast(r.message, 3000);
        } catch (e) {
          toast(e.message, 3200);
        }
      })();
    },

    cout() {
      (async () => {
        try {
          const r = await api('/presensi/clock-out', { method: 'POST' });
          state.today = r.data.record;
          draw();
          toast(r.message);
        } catch (e) {
          toast(e.message, 2800);
        }
      })();
    },

    save() {
      const name = $('n').value.trim();
      if (!name) { toast('Nama tidak boleh kosong'); return false; }
      (async () => {
        try {
          const r = await api('/auth/me', {
            method: 'PATCH',
            body: { name, email: $('e').value.trim(), wa: $('w').value.trim() }
          });
          state.user = r.data.user;
          go('profil');
          toast(r.message);
        } catch (e) {
          toast(e.message, 2800);
        }
      })();
    },

    // ---- Owner
    open(el) {
      const o = state.owner;
      o.staff = el.dataset.id;
      o.from = state.screen;
      if (state.screen === 'dasbor') o.off = clamp(offOfDate(dayStr(o.day)), 0, MONTHS - 1);
      go('staff');
    },

    zoom(el) { state.zoom = el.dataset.id; draw(); },
    unzoom() { state.zoom = null; draw(); },

    filter(el) { state.owner.filter = el.dataset.id; draw(); },

    hmonth(el) {
      state.hist.off = clamp(state.hist.off + Number(el.dataset.id), 0, MONTHS - 1);
      load();
    },

    month(el) {
      state.owner.off = clamp(state.owner.off + Number(el.dataset.id), 0, MONTHS - 1);
      load();
    },

    day(el) {
      state.owner.day = clamp(state.owner.day + Number(el.dataset.id), 0, DAYS_BACK);
      load();
    },

    add() {
      state.form = { mode: 'add', id: null, data: null };
      go('form');
    },

    edit(el) {
      state.form = { mode: 'edit', id: el.dataset.id, data: null };
      go('form');
    },

    saveStaff() {
      const f = state.form;
      const name = $('sn').value.trim();
      const pass = $('sp').value;
      const id = $('sid').value.trim().toLowerCase();

      if (!name) { toast('Nama wajib diisi'); return false; }
      if (pass && pass.length < 6) { toast('Password minimal 6 karakter'); return false; }
      if (f.mode === 'add') {
        if (!/^[a-z0-9]+$/.test(id)) { toast('ID hanya huruf dan angka'); return false; }
        if (!pass) { toast('Password awal wajib diisi'); return false; }
      }

      (async () => {
        try {
          if (f.mode === 'add') {
            await api('/employees', { method: 'POST', body: { id, name, password: pass } });
            toast('Karyawan ditambahkan');
          } else {
            await api(`/employees/${encodeURIComponent(f.id)}`, {
              method: 'PUT',
              body: { name, ...(pass ? { password: pass } : {}) }
            });
            toast('Perubahan disimpan');
          }
          go('kelola');
        } catch (e) {
          toast(e.message, 2800);
        }
      })();
    },

    toggleStaff() {
      const s = state.form.data;
      if (!s) return;
      (async () => {
        try {
          const r = await api(`/employees/${encodeURIComponent(s.id)}/active`, {
            method: 'PATCH', body: { active: !s.active }
          });
          toast(r.message);
          go('kelola');
        } catch (e) {
          toast(e.message, 2800);
        }
      })();
    },

    async export() {
      try {
        const month = monthOf(state.owner.off);
        const res = await fetch(`${API}/owner/recap/export?month=${month}`, {
          headers: { Authorization: `Bearer ${state.token}` }
        });
        if (!res.ok) throw new Error('Gagal mengekspor data.');
        const blob = await res.blob();
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `presensi-${month}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        toast('Ekspor CSV berhasil');
      } catch (e) {
        toast(e.message, 2800);
      }
    },

    retryLoad() {
      hideError();
      if (state.retry) state.retry();
    },

    dismissErr() { hideError(); }
  };

  /* Kamera ---------------------------------------------------------------- */
  function stopCamera() {
    if (state.stream) {
      state.stream.getTracks().forEach((t) => t.stop());
      state.stream = null;
    }
  }

  function showCamError(msg) {
    state.camError = msg;
    if (state.screen === 'kamera') draw();
  }

  async function startCamera() {
    stopCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showCamError('Kamera tidak didukung. Buka aplikasi lewat HTTPS atau localhost.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 900 } },
        audio: false
      });
      if (state.screen !== 'kamera' || state.photo) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      state.stream = stream;
      const video = $('cam');
      if (video) video.srcObject = stream;
    } catch (err) {
      showCamError(
        err && err.name === 'NotAllowedError'
          ? 'Izin kamera ditolak. Aktifkan izin kamera di pengaturan browser.'
          : 'Kamera tidak ditemukan atau sedang dipakai aplikasi lain.'
      );
    }
  }

  function loadPhotoFile(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 960 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      state.photo = canvas.toDataURL('image/jpeg', 0.85);
      state.photoCheck = null;
      draw();
      photoQuality(state.photo)
        .then((q) => { state.photoCheck = q; if (state.screen === 'kamera') draw(); })
        .catch(() => {});
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      toast('Foto tidak dapat dibaca');
    };
    img.src = url;
  }

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act],[data-toast],[data-go]');
    if (!el || el.disabled) return;
    if (el.tagName === 'A') e.preventDefault();
    const { act, toast: msg, go: target } = el.dataset;
    if (act && ACTIONS[act](el) === false) return;
    if (msg) toast(msg);
    if (target) go(target);
  });

  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.item[tabindex]')) {
      e.preventDefault();
      e.target.click();
    } else if (e.key === 'Enter' && state.screen === 'login' && e.target.matches('#u, #p')) {
      ACTIONS.login();
    }
  });

  document.addEventListener('change', (e) => {
    if (e.target.id === 'camfile' && e.target.files[0]) loadPhotoFile(e.target.files[0]);
  });

  function updateStatusTime() {
    const el = document.getElementById('statusTime');
    if (!el) return;
    const now = new Date();
    el.textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }

  setInterval(tick, 1000);
  setInterval(updateStatusTime, 1000);

  /* BOOT ------------------------------------------------------------------- */
  (async () => {
    initOverlays();
    updateStatusTime();
    if (state.token) {
      try {
        state.user = (await api('/auth/me')).data.user;
      } catch (e) {
        clearSession();
      }
    }
    go(state.user ? (state.user.role === 'owner' ? 'dasbor' : 'home') : 'login');
  })();
})();

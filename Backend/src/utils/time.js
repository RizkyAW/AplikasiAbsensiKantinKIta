require('dotenv').config();

const TZ = process.env.TZ || 'Asia/Jakarta';

// Ambil bagian tanggal/jam sesuai zona waktu (default WIB), bukan zona lokal server.
function parts(date = new Date(), tz = TZ) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  });
  const out = {};
  for (const p of fmt.formatToParts(date)) {
    if (p.type !== 'literal') out[p.type] = p.value;
  }
  return out;
}

const todayWIB = (d = new Date()) => {
  const p = parts(d);
  return `${p.year}-${p.month}-${p.day}`;
};

const timeWIB = (d = new Date()) => {
  const p = parts(d);
  return `${p.hour}:${p.minute}:${p.second}`;
};

const minutesWIB = (d = new Date()) => {
  const p = parts(d);
  return Number(p.hour) * 60 + Number(p.minute);
};

const pad = (n) => String(n).padStart(2, '0');
const fmtMin = (m) => `${pad(Math.floor(m / 60))}:${pad(Math.round(m) % 60)}`;

// Tanggal YYYY-MM-DD -> n hari setelahnya (aman dari shift zona waktu).
function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const currentMonth = () => todayWIB().slice(0, 7);

function normalizeMonth(value) {
  const s = String(value || '').trim();
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  return currentMonth();
}

function normalizeDate(value) {
  const s = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return todayWIB();
}

// [start, end) — end = hari pertama bulan berikutnya.
function monthRange(month) {
  const [y, m] = month.split('-').map(Number);
  const start = `${month}-01`;
  const d = new Date(Date.UTC(y, m, 1)); // m = 1-based -> bulan berikutnya
  return { start, end: d.toISOString().slice(0, 10) };
}

// 'invalid' | 'ok' | 'late' — mengikuti RULE di frontend.
function statusFromMinutes(mins) {
  const open = Number(process.env.OPEN_FROM_MINUTES || 480);
  const late = Number(process.env.LATE_AFTER_MINUTES || 600);
  if (mins < open) return 'invalid';
  return mins > late ? 'late' : 'ok';
}

const openLabel = () => fmtMin(Number(process.env.OPEN_FROM_MINUTES || 480));

const STATUS_LABEL = { ok: 'Tepat waktu', late: 'Terlambat', absent: 'Tidak hadir', wait: 'Belum hadir' };

// mysql2: TIME_TO_SEC(clock_in) -> menit desimal; null aman.
function toMinutes(value) {
  return value == null ? null : Math.round(Number(value));
}

module.exports = {
  TZ,
  parts,
  todayWIB,
  timeWIB,
  minutesWIB,
  fmtMin,
  addDays,
  currentMonth,
  normalizeMonth,
  normalizeDate,
  monthRange,
  statusFromMinutes,
  openLabel,
  STATUS_LABEL,
  toMinutes
};

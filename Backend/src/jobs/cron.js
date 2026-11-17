require('dotenv').config();
const cron = require('node-cron');
const { pool } = require('../config/db');
const { todayWIB, addDays, TZ } = require('../utils/time');

let tasks = [];

// Idempoten: cuma mengisi baris yang benar-benar belum ada.
async function markAbsent(dateStr) {
  const [result] = await pool.execute(
    `INSERT INTO presensi (user_id, date, status)
     SELECT u.id, ?, 'absent'
     FROM users u
     LEFT JOIN presensi p ON p.user_id = u.id AND p.date = ?
     WHERE u.role = 'karyawan' AND u.active = 1 AND p.id IS NULL`,
    [dateStr, dateStr]
  );
  return result.affectedRows;
}

function startCron() {
  if (process.env.DISABLE_CRON === 'true') {
    console.log('[cron] Dinonaktifkan (DISABLE_CRON=true).');
    return;
  }

  const options = { timezone: TZ };
  const run = async (label, dateFn) => {
    const date = dateFn();
    try {
      const n = await markAbsent(date);
      console.log(`[cron] ${label} ${date}: ${n} karyawan ditandai tidak hadir.`);
    } catch (err) {
      console.error(`[cron] ${label} gagal:`, err.message);
    }
  };

  tasks.push(cron.schedule(
    process.env.ABSENT_CRON || '0 18 * * *',
    () => run('jadwal utama', () => todayWIB()),
    options
  ));

  // Cadangan kalau server mati tepat pada jam jadwal utama.
  tasks.push(cron.schedule(
    process.env.CATCHUP_CRON || '10 0 * * *',
    () => run('catch-up', () => addDays(todayWIB(), -1)),
    options
  ));

  console.log(`[cron] Aktif (zona ${TZ}): "${process.env.ABSENT_CRON || '0 18 * * *'}" + catch-up.`);
}

function stopCron() {
  tasks.forEach((t) => t.stop());
  tasks = [];
}

module.exports = { markAbsent, startCron, stopCron };

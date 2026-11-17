const { pool } = require('../config/db');
const { resolvePhoto } = require('../utils/photo');
const { AppError, asyncHandler, badRequest, conflict } = require('../utils/errors');
const {
  todayWIB, timeWIB, minutesWIB, statusFromMinutes, openLabel,
  normalizeMonth, monthRange, fmtMin, toMinutes, STATUS_LABEL
} = require('../utils/time');

function shapeRecord(row) {
  if (!row) {
    return {
      date: todayWIB(), clockIn: null, clockOut: null, durationMinutes: null,
      status: 'wait', statusLabel: STATUS_LABEL.wait, photoUrl: null
    };
  }
  const inMin = toMinutes(row.inMin);
  const outMin = toMinutes(row.outMin);
  return {
    date: row.date,
    clockIn: inMin == null ? null : fmtMin(inMin),
    clockOut: outMin == null ? null : fmtMin(outMin),
    durationMinutes: inMin != null && outMin != null ? Math.max(0, outMin - inMin) : null,
    status: row.status,
    statusLabel: STATUS_LABEL[row.status] || row.status,
    photoUrl: row.photo_url || null
  };
}

const SELECT_TODAY = `
  SELECT date, TIME_TO_SEC(clock_in)/60 AS inMin, TIME_TO_SEC(clock_out)/60 AS outMin,
         status, photo_url
  FROM presensi WHERE user_id = ? AND date = ?
`;

const clockIn = asyncHandler(async (req, res) => {
  const userId = req.user.sub;
  const now = new Date();
  const date = todayWIB(now);
  const status = statusFromMinutes(minutesWIB(now));

  if (status === 'invalid') {
    throw badRequest(`Presensi masuk dibuka mulai ${openLabel()} WIB.`);
  }

  const [existing] = await pool.execute(
    'SELECT id, clock_in FROM presensi WHERE user_id = ? AND date = ?',
    [userId, date]
  );
  if (existing.length && existing[0].clock_in) {
    throw conflict('Kamu sudah clock in hari ini.');
  }

  const photoUrl = await resolvePhoto(req, userId);
  const clock = timeWIB(now).slice(0, 8); // HH:mm:ss

  if (existing.length) {
    // Baris "absent" dari cron belum punya clock_in -> timpa dengan data asli.
    await pool.execute(
      'UPDATE presensi SET clock_in = ?, status = ?, photo_url = ?, updated_at = NOW() WHERE id = ?',
      [clock, status, photoUrl, existing[0].id]
    );
  } else {
    await pool.execute(
      'INSERT INTO presensi (user_id, date, clock_in, status, photo_url) VALUES (?, ?, ?, ?, ?)',
      [userId, date, clock, status, photoUrl]
    );
  }

  const [rows] = await pool.execute(SELECT_TODAY, [userId, date]);
  if (!rows.length) throw new AppError(500, 'Gagal membaca data presensi.');
  return res.status(201).json({
    success: true,
    message: `Clock in berhasil • ${fmtMin(minutesWIB(now))} • ${STATUS_LABEL[status]}`,
    data: { record: shapeRecord(rows[0]) }
  });
});

const clockOut = asyncHandler(async (req, res) => {
  const userId = req.user.sub;
  const date = todayWIB();

  const [rows] = await pool.execute(
    'SELECT id, clock_in, clock_out FROM presensi WHERE user_id = ? AND date = ?',
    [userId, date]
  );
  if (!rows.length || !rows[0].clock_in) {
    throw badRequest('Belum clock in hari ini.');
  }
  if (rows[0].clock_out) {
    throw conflict('Kamu sudah clock out hari ini.');
  }

  await pool.execute(
    'UPDATE presensi SET clock_out = ?, updated_at = NOW() WHERE id = ?',
    [timeWIB().slice(0, 8), rows[0].id]
  );

  const [fresh] = await pool.execute(SELECT_TODAY, [userId, date]);
  if (!fresh.length) throw new AppError(500, 'Gagal membaca data presensi.');
  return res.json({
    success: true,
    message: `Clock out berhasil • ${fresh[0] ? shapeRecord(fresh[0]).clockOut : ''}`,
    data: { record: shapeRecord(fresh[0]) }
  });
});

const today = asyncHandler(async (req, res) => {
  const userId = req.user.sub;
  const date = todayWIB();
  const [rows] = await pool.execute(SELECT_TODAY, [userId, date]);

  return res.json({
    success: true,
    data: {
      date,
      record: rows.length ? shapeRecord(rows[0]) : { date, status: 'wait', statusLabel: STATUS_LABEL.wait }
    }
  });
});

const history = asyncHandler(async (req, res) => {
  const month = normalizeMonth(req.query.month || req.query.period);
  const { start, end } = monthRange(month);
  const userId = req.user.sub;

  const [rows] = await pool.execute(
    `SELECT date, TIME_TO_SEC(clock_in)/60 AS inMin, TIME_TO_SEC(clock_out)/60 AS outMin,
            status, photo_url
     FROM presensi
     WHERE user_id = ? AND date >= ? AND date < ?
     ORDER BY date DESC`,
    [userId, start, end]
  );

  const records = rows.map(shapeRecord);
  const stats = { ok: 0, late: 0, absent: 0 };
  records.forEach((r) => { if (stats[r.status] != null) stats[r.status]++; });

  return res.json({ success: true, data: { month, stats, records } });
});

module.exports = { clockIn, clockOut, today, history };

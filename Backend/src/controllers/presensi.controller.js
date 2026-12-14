const { pool } = require('../config/db');
const { extractPhoto, savePhoto } = require('../utils/photo');
const { AppError, asyncHandler, badRequest, conflict } = require('../utils/errors');
const faceClient = require('../utils/faceClient');
const {
  todayWIB, timeWIB, minutesWIB, statusFromMinutes, openLabel,
  normalizeMonth, monthRange, fmtMin, toMinutes, STATUS_LABEL
} = require('../utils/time');

// Keputusan yang menolak clock in. `no_enrollment` dan `skipped` tetap
// diizinkan (fail-open) tetapi dicatat supaya bisa diaudit owner.
const FACE_BLOCKED = {
  mismatch: 'Wajah tidak cocok dengan data yang terdaftar. Coba lagi atau hubungi owner.',
  no_face: 'Wajah tidak terdeteksi. Pastikan wajah terlihat jelas di kamera.',
  low_quality: 'Foto terlalu gelap atau buram. Ambil ulang di tempat yang lebih terang.'
};

const FACE_NOTE = {
  no_enrollment: ' • verifikasi wajah belum aktif',
  skipped: ' • verifikasi wajah dilewati'
};

function shapeRecord(row) {
  if (!row) {
    return {
      date: todayWIB(), clockIn: null, clockOut: null, durationMinutes: null,
      status: 'wait', statusLabel: STATUS_LABEL.wait, photoUrl: null,
      faceStatus: null, faceScore: null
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
    photoUrl: row.photo_url || null,
    faceStatus: row.face_status || null,
    faceScore: row.face_score == null ? null : Number(row.face_score)
  };
}

const SELECT_TODAY = `
  SELECT date, TIME_TO_SEC(clock_in)/60 AS inMin, TIME_TO_SEC(clock_out)/60 AS outMin,
         status, photo_url, face_score, face_status
  FROM presensi WHERE user_id = ? AND date = ?
`;

async function logFaceVerification({ userId, presensiId, date, face }) {
  const quality = face && face.quality ? JSON.stringify(face.quality) : null;
  await pool.execute(
    `INSERT INTO face_verifications
       (user_id, presensi_id, date, decision, score, distance, threshold,
        quality_json, latency_ms, model_version)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      presensiId || null,
      date,
      face.decision,
      face.score == null ? null : face.score,
      face.distance == null ? null : face.distance,
      face.threshold == null ? null : face.threshold,
      quality,
      face.latencyMs == null ? null : face.latencyMs,
      face.modelVersion || null
    ]
  );
}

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

  // 1) Ambil foto ke buffer (belum disimpan ke disk).
  const photo = extractPhoto(req);

  // 2) Verifikasi wajah 1:1 memakai histogram enrollment user.
  const [enr] = await pool.execute(
    'SELECT histogram FROM face_enrollments WHERE user_id = ?',
    [userId]
  );
  const face = await faceClient.analyze({
    buffer: photo.buffer,
    mimetype: photo.mimetype,
    originalname: photo.originalname,
    userId,
    histogram: enr.length ? enr[0].histogram : ''
  });

  // 3) Tolak sebelum menyimpan apa pun kalau wajah tidak lolos.
  if (FACE_BLOCKED[face.decision]) {
    await logFaceVerification({ userId, presensiId: null, date, face });
    throw new AppError(422, FACE_BLOCKED[face.decision], 'FACE_REJECTED');
  }

  // 4) Simpan foto & presensi hanya setelah verifikasi lolos/dilewati.
  const photoUrl = await savePhoto(photo, userId);
  const clock = timeWIB(now).slice(0, 8); // HH:mm:ss

  let presensiId;
  if (existing.length) {
    // Baris "absent" dari cron belum punya clock_in -> timpa dengan data asli.
    presensiId = existing[0].id;
    await pool.execute(
      `UPDATE presensi SET clock_in = ?, status = ?, photo_url = ?,
              face_score = ?, face_status = ?, updated_at = NOW()
       WHERE id = ?`,
      [clock, status, photoUrl, face.score, face.decision, presensiId]
    );
  } else {
    const [result] = await pool.execute(
      `INSERT INTO presensi
         (user_id, date, clock_in, status, photo_url, face_score, face_status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [userId, date, clock, status, photoUrl, face.score, face.decision]
    );
    presensiId = result.insertId;
  }

  await logFaceVerification({ userId, presensiId, date, face });

  const [rows] = await pool.execute(SELECT_TODAY, [userId, date]);
  if (!rows.length) throw new AppError(500, 'Gagal membaca data presensi.');
  return res.status(201).json({
    success: true,
    message: `Clock in berhasil • ${fmtMin(minutesWIB(now))} • ${STATUS_LABEL[status]}`
      + (FACE_NOTE[face.decision] || ''),
    data: { record: shapeRecord(rows[0]), face: { decision: face.decision, score: face.score } }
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
            status, photo_url, face_score, face_status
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

const { pool } = require('../config/db');
const { asyncHandler, notFound } = require('../utils/errors');
const {
  todayWIB, normalizeDate, normalizeMonth, monthRange,
  fmtMin, toMinutes, STATUS_LABEL
} = require('../utils/time');

const ACTIVE_STAFF = `
  SELECT id, name FROM users
  WHERE role = 'karyawan' AND active = 1 ORDER BY name
`;

const FACE_LABEL = {
  match: 'Cocok',
  mismatch: 'Tidak cocok',
  no_face: 'Wajah tidak terdeteksi',
  low_quality: 'Kualitas rendah',
  no_enrollment: 'Belum enrol',
  skipped: 'Dilewati'
};

function timeInfo(row) {
  const inMin = toMinutes(row && row.inMin);
  const outMin = toMinutes(row && row.outMin);
  return {
    clockIn: inMin == null ? null : fmtMin(inMin),
    clockOut: outMin == null ? null : fmtMin(outMin),
    durationMinutes: inMin != null && outMin != null ? Math.max(0, outMin - inMin) : null,
    photoUrl: row && row.photo_url ? row.photo_url : null,
    faceStatus: row && row.face_status ? row.face_status : null,
    faceStatusLabel: row && row.face_status ? FACE_LABEL[row.face_status] || row.face_status : null,
    faceScore: row && row.face_score != null ? Number(row.face_score) : null
  };
}

function emptyFaceCounts() {
  return { match: 0, mismatch: 0, no_face: 0, low_quality: 0, no_enrollment: 0, skipped: 0 };
}

function faceBreakdown(rows, key = 'user_id') {
  const map = new Map();
  rows.forEach((r) => {
    if (!map.has(r[key])) map.set(r[key], emptyFaceCounts());
    const g = map.get(r[key]);
    if (g[r.decision] != null) g[r.decision] += Number(r.n);
  });
  return map;
}

// ---- B5a: dasbor harian ----------------------------------------------------
const dashboard = asyncHandler(async (req, res) => {
  const date = normalizeDate(req.query.date);
  const [users] = await pool.execute(ACTIVE_STAFF);
  const [rows] = await pool.execute(
    `SELECT p.user_id, TIME_TO_SEC(p.clock_in)/60 AS inMin,
            TIME_TO_SEC(p.clock_out)/60 AS outMin, p.status, p.photo_url,
            p.face_score, p.face_status
     FROM presensi p WHERE p.date = ?`,
    [date]
  );
  const byUser = new Map(rows.map((r) => [r.user_id, r]));
  const today = todayWIB();

  const employees = users.map((u) => {
    const r = byUser.get(u.id);
    const status = r ? r.status : (date >= today ? 'wait' : 'absent');
    return {
      id: u.id,
      name: u.name,
      status,
      statusLabel: STATUS_LABEL[status],
      ...timeInfo(r)
    };
  });

  const counts = { ok: 0, late: 0, absent: 0, wait: 0 };
  employees.forEach((e) => { counts[e.status]++; });
  const total = employees.length;
  const present = counts.ok + counts.late;

  const [faceRows] = await pool.execute(
    `SELECT user_id, decision, COUNT(*) AS n
     FROM face_verifications WHERE date = ? GROUP BY user_id, decision`,
    [date]
  );
  const faceCounts = emptyFaceCounts();
  faceBreakdown(faceRows).forEach((g) => {
    Object.keys(faceCounts).forEach((k) => { faceCounts[k] += g[k]; });
  });

  return res.json({
    success: true,
    data: {
      date,
      total,
      present,
      rate: total ? Math.round((present / total) * 100) : 0,
      counts,
      faceCounts,
      employees
    }
  });
});

// ---- B5b: rekap bulanan ----------------------------------------------------
async function buildRecap(month) {
  const { start, end } = monthRange(month);
  const [users] = await pool.execute(ACTIVE_STAFF);
  const [rows] = await pool.execute(
    `SELECT user_id, status, TIME_TO_SEC(clock_in)/60 AS inMin,
            TIME_TO_SEC(clock_out)/60 AS outMin
     FROM presensi WHERE date >= ? AND date < ?`,
    [start, end]
  );

  const [faceRows] = await pool.execute(
    `SELECT user_id, decision, COUNT(*) AS n
     FROM face_verifications WHERE date >= ? AND date < ? GROUP BY user_id, decision`,
    [start, end]
  );
  const faceByUser = faceBreakdown(faceRows);

  const grouped = new Map();
  rows.forEach((r) => {
    if (!grouped.has(r.user_id)) {
      grouped.set(r.user_id, { ok: 0, late: 0, absent: 0, totalMinutes: 0, inSum: 0, countIn: 0 });
    }
    const g = grouped.get(r.user_id);
    if (g[r.status] != null) g[r.status]++;
    const inMin = toMinutes(r.inMin);
    const outMin = toMinutes(r.outMin);
    if (inMin != null) { g.inSum += inMin; g.countIn++; }
    if (inMin != null && outMin != null) g.totalMinutes += Math.max(0, outMin - inMin);
  });

  const perEmployee = users.map((u) => {
    const g = grouped.get(u.id) || { ok: 0, late: 0, absent: 0, totalMinutes: 0, inSum: 0, countIn: 0 };
    return {
      id: u.id,
      name: u.name,
      ok: g.ok,
      late: g.late,
      absent: g.absent,
      totalMinutes: g.totalMinutes,
      avgClockIn: g.countIn ? fmtMin(Math.round(g.inSum / g.countIn)) : null,
      face: faceByUser.get(u.id) || emptyFaceCounts()
    };
  });

  const totals = { ok: 0, late: 0, absent: 0 };
  const faceTotals = emptyFaceCounts();
  perEmployee.forEach((e) => {
    totals.ok += e.ok;
    totals.late += e.late;
    totals.absent += e.absent;
    Object.keys(faceTotals).forEach((k) => { faceTotals[k] += e.face[k]; });
  });
  const recorded = totals.ok + totals.late + totals.absent;

  return {
    month,
    totalEmployees: users.length,
    recorded,
    totals,
    faceTotals,
    rate: recorded ? Math.round(((totals.ok + totals.late) / recorded) * 100) : null,
    perEmployee
  };
}

const recap = asyncHandler(async (req, res) => {
  const month = normalizeMonth(req.query.month);
  return res.json({ success: true, data: await buildRecap(month) });
});

// CSV: pemisah ';' + BOM supaya rapi dibuka di Excel lokal Indonesia.
const exportCsv = asyncHandler(async (req, res) => {
  const month = normalizeMonth(req.query.month);
  const { start, end } = monthRange(month);

  const [rows] = await pool.execute(
    `SELECT p.date, p.user_id AS id, u.name,
            TIME_TO_SEC(p.clock_in)/60 AS inMin, TIME_TO_SEC(p.clock_out)/60 AS outMin,
            p.status, p.face_status, p.face_score
     FROM presensi p
     JOIN users u ON u.id = p.user_id
     WHERE p.date >= ? AND p.date < ? AND u.role = 'karyawan' AND u.active = 1
     ORDER BY p.date, u.name`,
    [start, end]
  );

  const header = ['Tanggal', 'ID', 'Nama', 'Jam masuk', 'Jam pulang',
    'Durasi (menit)', 'Status', 'Verifikasi wajah', 'Skor wajah'];
  const lines = rows.map((r) => {
    const inMin = toMinutes(r.inMin);
    const outMin = toMinutes(r.outMin);
    return [
      r.date,
      r.id,
      r.name,
      inMin == null ? '' : fmtMin(inMin),
      outMin == null ? '' : fmtMin(outMin),
      inMin != null && outMin != null ? Math.max(0, outMin - inMin) : '',
      STATUS_LABEL[r.status] || r.status,
      r.face_status ? FACE_LABEL[r.face_status] || r.face_status : '',
      r.face_score == null ? '' : Number(r.face_score).toFixed(3)
    ];
  });

  const csv = '\uFEFF' + [header, ...lines].map((r) => r.join(';')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="presensi-${month}.csv"`);
  return res.send(csv);
});

// Detail satu karyawan untuk layar "staff" di frontend.
const employeeDetail = asyncHandler(async (req, res) => {
  const month = normalizeMonth(req.query.month);
  const { start, end } = monthRange(month);
  const [users] = await pool.execute(
    'SELECT id, name, email, wa, active FROM users WHERE id = ? AND role = ?',
    [req.params.id, 'karyawan']
  );
  if (!users.length) throw notFound('Karyawan tidak ditemukan.');

  const [rows] = await pool.execute(
    `SELECT date, TIME_TO_SEC(clock_in)/60 AS inMin, TIME_TO_SEC(clock_out)/60 AS outMin,
            status, photo_url, face_score, face_status
     FROM presensi WHERE user_id = ? AND date >= ? AND date < ? ORDER BY date DESC`,
    [req.params.id, start, end]
  );

  const records = rows.map((r) => {
    const inMin = toMinutes(r.inMin);
    const outMin = toMinutes(r.outMin);
    return {
      date: r.date,
      clockIn: inMin == null ? null : fmtMin(inMin),
      clockOut: outMin == null ? null : fmtMin(outMin),
      durationMinutes: inMin != null && outMin != null ? Math.max(0, outMin - inMin) : null,
      status: r.status,
      statusLabel: STATUS_LABEL[r.status] || r.status,
      photoUrl: r.photo_url || null,
      faceStatus: r.face_status || null,
      faceStatusLabel: r.face_status ? FACE_LABEL[r.face_status] || r.face_status : null,
      faceScore: r.face_score == null ? null : Number(r.face_score)
    };
  });

  const stats = { ok: 0, late: 0, absent: 0 };
  records.forEach((r) => { if (stats[r.status] != null) stats[r.status]++; });

  const [enroll] = await pool.execute(
    `SELECT model_version, image_side, enrolled_at, updated_at
     FROM face_enrollments WHERE user_id = ?`,
    [req.params.id]
  );
  const [verifications] = await pool.execute(
    `SELECT date, decision, score, distance, threshold, created_at
     FROM face_verifications WHERE user_id = ?
     ORDER BY id DESC LIMIT 10`,
    [req.params.id]
  );

  const recapData = await buildRecap(month);
  const summary = recapData.perEmployee.find((e) => e.id === req.params.id);

  return res.json({
    success: true,
    data: {
      employee: { ...users[0], active: Boolean(users[0].active) },
      month,
      stats,
      summary: summary || null,
      face: {
        enrolled: enroll.length > 0,
        enrollment: enroll[0] || null,
        verifications: verifications.map((v) => ({
          date: v.date,
          decision: v.decision,
          decisionLabel: FACE_LABEL[v.decision] || v.decision,
          score: v.score == null ? null : Number(v.score),
          distance: v.distance == null ? null : Number(v.distance),
          threshold: v.threshold == null ? null : Number(v.threshold),
          at: v.created_at
        }))
      },
      records
    }
  });
});

module.exports = { dashboard, recap, exportCsv, employeeDetail };

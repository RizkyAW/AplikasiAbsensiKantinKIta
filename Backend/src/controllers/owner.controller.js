const { pool } = require('../config/db');
const { asyncHandler, notFound, badRequest } = require('../utils/errors');
const {
  todayWIB, normalizeDate, normalizeMonth, monthRange,
  fmtMin, toMinutes, STATUS_LABEL
} = require('../utils/time');

const ACTIVE_STAFF = `
  SELECT id, name, position FROM users
  WHERE role = 'karyawan' AND active = 1 ORDER BY name
`;

function timeInfo(row) {
  const inMin = toMinutes(row && row.inMin);
  const outMin = toMinutes(row && row.outMin);
  return {
    clockIn: inMin == null ? null : fmtMin(inMin),
    clockOut: outMin == null ? null : fmtMin(outMin),
    durationMinutes: inMin != null && outMin != null ? Math.max(0, outMin - inMin) : null,
    photoUrl: row && row.photo_url ? row.photo_url : null
  };
}

// ---- B5a: dasbor harian ----------------------------------------------------
const dashboard = asyncHandler(async (req, res) => {
  const date = normalizeDate(req.query.date);
  const [users] = await pool.execute(ACTIVE_STAFF);
  const [rows] = await pool.execute(
    `SELECT p.user_id, TIME_TO_SEC(p.clock_in)/60 AS inMin,
            TIME_TO_SEC(p.clock_out)/60 AS outMin, p.status, p.photo_url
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
      position: u.position,
      status,
      statusLabel: STATUS_LABEL[status],
      ...timeInfo(r)
    };
  });

  const counts = { ok: 0, late: 0, absent: 0, wait: 0 };
  employees.forEach((e) => { counts[e.status]++; });
  const total = employees.length;
  const present = counts.ok + counts.late;

  return res.json({
    success: true,
    data: {
      date,
      total,
      present,
      rate: total ? Math.round((present / total) * 100) : 0,
      counts,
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
      position: u.position,
      ok: g.ok,
      late: g.late,
      absent: g.absent,
      totalMinutes: g.totalMinutes,
      avgClockIn: g.countIn ? fmtMin(Math.round(g.inSum / g.countIn)) : null
    };
  });

  const totals = { ok: 0, late: 0, absent: 0 };
  perEmployee.forEach((e) => {
    totals.ok += e.ok;
    totals.late += e.late;
    totals.absent += e.absent;
  });
  const recorded = totals.ok + totals.late + totals.absent;

  return {
    month,
    totalEmployees: users.length,
    recorded,
    totals,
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
    `SELECT p.date, p.user_id AS id, u.name, u.position,
            TIME_TO_SEC(p.clock_in)/60 AS inMin, TIME_TO_SEC(p.clock_out)/60 AS outMin,
            p.status
     FROM presensi p
     JOIN users u ON u.id = p.user_id
     WHERE p.date >= ? AND p.date < ? AND u.role = 'karyawan' AND u.active = 1
     ORDER BY p.date, u.name`,
    [start, end]
  );

  const header = ['Tanggal', 'ID', 'Nama', 'Jabatan', 'Jam masuk', 'Jam pulang', 'Durasi (menit)', 'Status'];
  const lines = rows.map((r) => {
    const inMin = toMinutes(r.inMin);
    const outMin = toMinutes(r.outMin);
    return [
      r.date,
      r.id,
      r.name,
      r.position,
      inMin == null ? '' : fmtMin(inMin),
      outMin == null ? '' : fmtMin(outMin),
      inMin != null && outMin != null ? Math.max(0, outMin - inMin) : '',
      STATUS_LABEL[r.status] || r.status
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
    'SELECT id, name, position, email, wa, active FROM users WHERE id = ? AND role = ?',
    [req.params.id, 'karyawan']
  );
  if (!users.length) throw notFound('Karyawan tidak ditemukan.');

  const [rows] = await pool.execute(
    `SELECT date, TIME_TO_SEC(clock_in)/60 AS inMin, TIME_TO_SEC(clock_out)/60 AS outMin,
            status, photo_url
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
      photoUrl: r.photo_url || null
    };
  });

  const stats = { ok: 0, late: 0, absent: 0 };
  records.forEach((r) => { if (stats[r.status] != null) stats[r.status]++; });

  const recapData = await buildRecap(month);
  const summary = recapData.perEmployee.find((e) => e.id === req.params.id);

  return res.json({
    success: true,
    data: {
      employee: { ...users[0], active: Boolean(users[0].active) },
      month,
      stats,
      summary: summary || null,
      records
    }
  });
});

module.exports = { dashboard, recap, exportCsv, employeeDetail };

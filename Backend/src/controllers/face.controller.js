const { pool } = require('../config/db');
const { asyncHandler, badRequest } = require('../utils/errors');
const { extractPhoto } = require('../utils/photo');
const faceClient = require('../utils/faceClient');

const ENROLLMENT_META = `
  SELECT model_version, image_side, histogram_size, quality_json, enrolled_at, updated_at
  FROM face_enrollments WHERE user_id = ?
`;

function shapeEnrollment(row) {
  if (!row) return null;
  let quality = null;
  try { quality = row.quality_json ? JSON.parse(row.quality_json) : null; } catch { quality = null; }
  return {
    modelVersion: row.model_version,
    imageSide: row.image_side,
    histogramSize: row.histogram_size,
    quality,
    enrolledAt: row.enrolled_at,
    updatedAt: row.updated_at
  };
}

// POST /face/enroll — daftarkan (atau perbarui) wajah user yang sedang login.
const enroll = asyncHandler(async (req, res) => {
  const userId = req.user.sub;
  const photo = extractPhoto(req);

  const result = await faceClient.enroll({
    buffer: photo.buffer,
    mimetype: photo.mimetype,
    originalname: photo.originalname,
    userId
  });

  await pool.execute(
    `INSERT INTO face_enrollments
       (user_id, histogram, histogram_size, image_side, model_version, quality_json)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       histogram = VALUES(histogram),
       histogram_size = VALUES(histogram_size),
       image_side = VALUES(image_side),
       model_version = VALUES(model_version),
       quality_json = VALUES(quality_json),
       updated_at = NOW()`,
    [
      userId,
      result.histogram,
      result.histogramSize,
      result.imageSide,
      result.modelVersion,
      JSON.stringify(result.quality || {})
    ]
  );

  const [rows] = await pool.execute(ENROLLMENT_META, [userId]);
  return res.status(201).json({
    success: true,
    message: 'Wajah berhasil didaftarkan. Verifikasi wajah aktif untuk clock in berikutnya.',
    data: { enrolled: true, enrollment: shapeEnrollment(rows[0]) }
  });
});

// GET /face/status — dipakai frontend untuk menampilkan status enrollment.
const status = asyncHandler(async (req, res) => {
  const userId = req.user.sub;
  const [rows] = await pool.execute(ENROLLMENT_META, [userId]);
  const [last] = await pool.execute(
    `SELECT decision, score, distance, threshold, created_at
     FROM face_verifications WHERE user_id = ? ORDER BY id DESC LIMIT 1`,
    [userId]
  );

  return res.json({
    success: true,
    data: {
      enrolled: rows.length > 0,
      enrollment: shapeEnrollment(rows[0]),
      lastVerification: last[0]
        ? {
            decision: last[0].decision,
            score: last[0].score == null ? null : Number(last[0].score),
            distance: last[0].distance == null ? null : Number(last[0].distance),
            threshold: last[0].threshold == null ? null : Number(last[0].threshold),
            at: last[0].created_at
          }
        : null,
      failPolicy: faceClient.FAIL_POLICY,
      modelVersion: (rows[0] && rows[0].model_version) || null
    }
  });
});

// DELETE /face/enroll — hapus enrollment (mis. wajah berubah / ganti perangkat).
const remove = asyncHandler(async (req, res) => {
  const userId = req.user.sub;
  const [result] = await pool.execute(
    'DELETE FROM face_enrollments WHERE user_id = ?',
    [userId]
  );
  if (!result.affectedRows) throw badRequest('Belum ada data wajah untuk dihapus.');
  return res.json({ success: true, message: 'Data wajah dihapus.' });
});

module.exports = { enroll, status, remove };

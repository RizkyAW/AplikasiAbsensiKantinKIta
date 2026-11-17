const { AppError } = require('../utils/errors');

function notFound(req, res, next) {
  next(new AppError(404, `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan.`, 'NOT_FOUND'));
}

function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  let status = err.statusCode || 500;
  let message = err.message || 'Terjadi kesalahan pada server.';
  let code = err.code || 'INTERNAL_ERROR';

  // Error bawaan multer
  if (err.name === 'MulterError') {
    status = 400;
    code = 'UPLOAD_ERROR';
    message = err.code === 'LIMIT_FILE_SIZE'
      ? `Ukuran foto terlalu besar (maksimal ${process.env.MAX_PHOTO_MB || 5} MB).`
      : `Gagal mengunggah foto: ${err.message}`;
  }

  // Duplicate key MySQL
  if (err.code === 'ER_DUP_ENTRY') {
    status = 409;
    code = 'DUPLICATE';
    message = 'Data dengan ID/tanggal tersebut sudah ada.';
  }

  if (err.code === 'ER_NO_REFERENCED_ROW_2' || err.code === 'ER_NO_REFERENCED_ROW') {
    status = 400;
    code = 'INVALID_REFERENCE';
    message = 'Karyawan tidak ditemukan.';
  }

  if (status >= 500 && !(err instanceof AppError)) {
    console.error('[error]', err);
    message = 'Terjadi kesalahan pada server.';
    code = 'INTERNAL_ERROR';
  }

  if (process.env.NODE_ENV === 'development' && status >= 500) {
    return res.status(status).json({ success: false, error: { code, message, detail: String(err.stack || err) } });
  }

  return res.status(status).json({ success: false, error: { code, message } });
}

module.exports = { notFound, errorHandler };

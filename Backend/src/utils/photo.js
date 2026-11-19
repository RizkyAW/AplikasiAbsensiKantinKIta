const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { AppError } = require('./errors');

// Relatif terhadap folder Backend, bukan cwd (biar sama walau dijalankan dari folder lain).
const uploadDir = path.isAbsolute(process.env.UPLOAD_DIR || '')
  ? process.env.UPLOAD_DIR
  : path.resolve(__dirname, '..', '..', process.env.UPLOAD_DIR || 'uploads');
const maxSize = Number(process.env.MAX_PHOTO_MB || 5) * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxSize },
  fileFilter: (req, file, cb) => {
    if (!/^image\/(jpeg|png|webp)$/.test(file.mimetype)) {
      return cb(new AppError(400, 'Format foto harus JPG, PNG, atau WEBP.'));
    }
    cb(null, true);
  }
});

// Terima multipart/form-data (field: photo) ATAU JSON { photo: "data:image/jpeg;base64,..." }
function parsePhoto(req, res, next) {
  if (req.is('multipart/form-data')) return upload.single('photo')(req, res, next);
  return next();
}

function decodeDataUrl(raw) {
  const value = String(raw || '').trim();
  if (!value) return null;

  const match = /^data:image\/(jpeg|png|webp);base64,(.+)$/i.exec(value);
  const base64 = match ? match[2] : /^[A-Za-z0-9+/=\s]+$/.test(value) ? value : null;
  if (!base64) return null;

  const buffer = Buffer.from(base64.replace(/\s/g, ''), 'base64');
  if (!buffer.length || buffer.length > maxSize) return null;

  const ext = match ? match[1].toLowerCase() : 'jpeg';
  return { buffer, originalname: `photo.${ext}`, mimetype: `image/${ext}`, size: buffer.length };
}

async function savePhoto(file, userId) {
  await fs.promises.mkdir(uploadDir, { recursive: true });
  const safeId = String(userId).replace(/[^a-zA-Z0-9_-]/g, '_');
  const name = `cin-${safeId}-${Date.now()}.${file.originalname.split('.').pop() || 'jpg'}`;
  await fs.promises.writeFile(path.join(uploadDir, name), file.buffer);
  return `/uploads/${name}`;
}

// Dipanggil controller. Melempar 400 kalau foto tidak ada / tidak valid.
async function resolvePhoto(req, userId) {
  if (req.file) return savePhoto(req.file, userId);

  const decoded = decodeDataUrl(req.body && req.body.photo);
  if (decoded) return savePhoto(decoded, userId);

  throw new AppError(400, 'Foto clock in wajib diunggah (field "photo").');
}

module.exports = { uploadDir, parsePhoto, decodeDataUrl, resolvePhoto };

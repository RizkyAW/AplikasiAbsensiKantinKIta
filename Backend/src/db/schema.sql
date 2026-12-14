CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(50) NOT NULL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NULL,
  wa VARCHAR(30) NULL,
  workplace VARCHAR(100) NOT NULL DEFAULT 'Kantin Kita',
  role ENUM('karyawan', 'owner') NOT NULL DEFAULT 'karyawan',
  password_hash VARCHAR(255) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS presensi (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id VARCHAR(50) NOT NULL,
  date DATE NOT NULL,
  clock_in TIME NULL,
  clock_out TIME NULL,
  status ENUM('ok', 'late', 'absent') NOT NULL,
  photo_url VARCHAR(255) NULL,
  face_score DECIMAL(6,5) NULL,
  face_status ENUM('match','mismatch','no_face','low_quality','no_enrollment','skipped') NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_presensi_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  UNIQUE KEY uq_presensi_user_date (user_id, date),
  KEY idx_presensi_date (date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Histogram LBP enrollment (base64 float32, 8x8 grid x 256 bin = 16.384 nilai).
-- Disimpan di MySQL supaya face-service tetap stateless dan hemat RAM.
CREATE TABLE IF NOT EXISTS face_enrollments (
  user_id VARCHAR(50) NOT NULL PRIMARY KEY,
  histogram MEDIUMTEXT NOT NULL,
  histogram_size INT NOT NULL,
  image_side SMALLINT NOT NULL DEFAULT 100,
  model_version VARCHAR(50) NOT NULL,
  quality_json TEXT NULL,
  enrolled_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_face_enroll_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Audit setiap percobaan verifikasi. presensi_id NULL = clock in ditolak.
CREATE TABLE IF NOT EXISTS face_verifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id VARCHAR(50) NOT NULL,
  presensi_id BIGINT UNSIGNED NULL,
  date DATE NOT NULL,
  decision ENUM('match','mismatch','no_face','low_quality','no_enrollment','skipped') NOT NULL,
  score DECIMAL(6,5) NULL,
  distance DECIMAL(12,4) NULL,
  threshold DECIMAL(6,5) NULL,
  quality_json TEXT NULL,
  latency_ms INT NULL,
  model_version VARCHAR(50) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_fv_user_date (user_id, date),
  KEY idx_fv_decision (decision),
  CONSTRAINT fk_fv_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_fv_presensi FOREIGN KEY (presensi_id) REFERENCES presensi(id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

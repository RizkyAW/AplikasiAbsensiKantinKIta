# face-service

Layanan FastAPI kecil untuk verifikasi wajah 1:1. **Stateless**: tidak
menyimpan data user. Backend Node yang menyimpan histogram enrollment di
MySQL dan mengirimkannya kembali saat verifikasi.

## Menjalankan lokal

Dari folder ini:

```bash
PYTHONPATH=../ml ../ml/.venv/bin/uvicorn app:app --host 127.0.0.1 --port 8000
```

Atau port lain; sesuaikan `FACE_SERVICE_URL` di `.env` backend.

Butuh `ml/.venv` (lihat `ml/README.md`). Dari Docker, build context harus root
repo:

```bash
docker compose -f docker-compose.yml -f docker-compose.pcd.yml up -d --build
```

## Endpoint

### `GET /health`

```json
{"status":"ok","model":"lbph","version":"lbph-2026-12-14","variant":"E3","threshold":0.41,"histogram_size":16384}
```

### `POST /enroll`

`multipart/form-data`: `image` (file), `user_id` (string).

Mengembalikan histogram base64 float32 (16.384 nilai) untuk disimpan Node:

```json
{"user_id":"25312002","histogram":"...","histogram_size":16384,"image_side":100,"model_version":"lbph-2026-12-14","quality":{"blur":79.4,"brightness":131.4}}
```

Menolak dengan `422` bila wajah tidak terdeteksi atau kualitas rendah.

### `POST /analyze`

`multipart/form-data`: `image` (file), `user_id`, `histogram` (base64, boleh
kosong bila user belum enroll).

```json
{
  "face_found": true,
  "quality": {"blur": 79.4, "brightness": 131.4, "pass": true},
  "enhanced": "clahe-lab+bilateral (E3)",
  "score": 0.94,
  "distance": 1.86,
  "threshold": 0.41,
  "latency_ms": 73,
  "model_version": "lbph-2026-12-14",
  "decision": "match"
}
```

`decision`: `match`, `mismatch`, `no_face`, `low_quality`, `no_enrollment`.

## Konfigurasi

| Env | Default | Arti |
|---|---|---|
| `FACE_VARIANT` | `E3` | varian peningkatan kontras (E0–E3) |
| `FACE_THRESHOLD` | `0.41` | ambang skor match |
| `FACE_SCORE_SCALE` | `29.12` | skala `1/(1+d/scale)` |
| `FACE_MAX_IMAGE_SIDE` | `640` | resize sisi terpanjang |
| `FACE_CROP_SIDE` | `100` | ukuran crop wajah |
| `FACE_QUALITY_BLUR_MIN` | `40` | variansi Laplacian minimum |
| `FACE_QUALITY_BRIGHTNESS_MIN/MAX` | `45/220` | rentang brightness |
| `FACE_MIN_FACE_PX` | `60` | ukuran wajah minimum untuk Haar |
| `FACE_CV_THREADS` | `1` | batas thread OpenCV |

Threshold/scale berasal dari kalibrasi dev Olivetti varian E3. Rekalibrasi
dengan foto relawan sebelum produksi (lihat `ml/consent/README.md`).

## Catatan

- Deteksi memakai Haar ketat; wajah yang tidak terdeteksi menghasilkan
  `no_face` dan pengguna diminta mengambil ulang.
- Service tidak membuka port ke host pada compose; hanya backend yang boleh
  memanggil lewat jaringan Docker.
- Batas memori container 512 MB. Pengukuran lokal: ± 52 MB idle, ± 66 MB
  puncak saat 30 request.

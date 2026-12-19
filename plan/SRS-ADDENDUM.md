# SRS Addendum — Verifikasi Wajah 1:1 (PCD)

**Proyek:** Presensi Kantin Kita  
**Tanggal:** 19 Des 2026  
**Fitur:** Verifikasi wajah 1:1 saat clock-in (CLAHE + LBP Histogram)  
**Metode:** OpenCV klasik (tanpa model DL), sesuai batasan server RAM ~1 GB, tanpa GPU.

## 1. Tujuan
Memastikan wajah yang melakukan clock-in cocok dengan wajah pemilik akun yang terdaftar (verifikasi **1:1**), bukan mengenali identitas dari banyak orang (bukan 1:N).

## 2. Aktor
- **Karyawan:** mendaftarkan wajah, melakukan clock-in dengan foto.
- **Owner:** melihat status verifikasi, skor, audit, dan rekap/CSV.
- **Face-service:** layanan internal yang menghitung histogram LBP dan skor kecocokan.

## 3. Kebutuhan Fungsional Tambahan

| ID | Kebutuhan | Prioritas |
|---|---|---|
| FR-F01 | Sistem menyediakan menu pendaftaran wajah (enroll) untuk karyawan. | Wajib |
| FR-F02 | Saat enroll, sistem mengambil 3 foto wajah, memvalidasi kualitas (wajah terdeteksi, blur/brightness cukup), lalu menyimpan template histogram LBP per user. | Wajib |
| FR-F03 | Saat clock-in, sistem mengirim foto ke face-service beserta template user untuk verifikasi 1:1. | Wajib |
| FR-F04 | Sistem menolak clock-in jika keputusan `mismatch`, `no_face`, atau `low_quality` (sebelum presensi disimpan). | Wajib |
| FR-F05 | Sistem tetap mengizinkan clock-in jika `no_enrollment` atau `skipped` (fail-open) tetapi mencatat keputusan audit. | Wajib |
| FR-F06 | Sistem menyimpan audit verifikasi: keputusan, skor, jarak, threshold, kualitas, latency, model version, presensi_id (nullable). | Wajib |
| FR-F07 | Owner dapat melihat status verifikasi wajah di dasbor, detail karyawan, dan ekspor CSV. | Wajib |
| FR-F08 | Sistem menampilkan status verifikasi/skor di sisi karyawan (home/riwayat). | Wajib |

## 4. Aturan Keputusan

| Decision | Arti | Aksi clock-in |
|---|---|---|
| `match` | Skor >= threshold | Diizinkan, simpan presensi + skor |
| `mismatch` | Skor < threshold | Ditolak (HTTP 422) |
| `no_face` | Wajah tidak terdeteksi | Ditolak |
| `low_quality` | Foto gelap/buram | Ditolak |
| `no_enrollment` | User belum daftar wajah | Diizinkan (fail-open), diaudit |
| `skipped` | Service timeout/error | Diizinkan (fail-open), diaudit |

## 5. Kebutuhan Non-Fungsional
- **NFR-F01 (Performa):** latency analisis p95 <= 800 ms; target lokal p95 ~86 ms.
- **NFR-F02 (Resource):** face-service <= 300 MB RSS (uji lokal: ~66 MB puncak), 1 worker, `FACE_CV_THREADS=1`.
- **NFR-F03 (Keamanan):** face-service tidak diekspos ke host; hanya backend yang memanggil. Foto relawan/data pribadi tidak masuk Git.
- **NFR-F04 (Keandalan):** timeout 3000 ms; fail-open saat service tidak tersedia agar operasional tidak terhenti.
- **NFR-F05 (Privasi):** data wajah dipakai untuk verifikasi 1:1; consent relawan dicatat terpisah.

## 6. Konfigurasi
- `FACE_VARIANT=E3` (CLAHE kanal L LAB + bilateral)
- `FACE_THRESHOLD=0.41`, `FACE_SCORE_SCALE=29.12`
- `FACE_FAIL_POLICY=open`, `FACE_TIMEOUT_MS=3000`

## 7. Batasan
- Bukan pengenalan 1:N.
- Threshold demo berbasis kalibrasi Olivetti + validasi nyata terbatas (8 orang).
- Akurasi menurun pada kondisi unconstrained (LFW EER ~32%); validasi produksi butuh data kamera nyata lebih besar.
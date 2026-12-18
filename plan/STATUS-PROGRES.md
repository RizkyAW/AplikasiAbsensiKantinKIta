# Status Progres PCD — Presensi Kantin Kita

**Update terakhir:** 19 Des 2026, ~04:00 WIB  
**Branch:** `feat/pcd-face` (sudah di-push ke GitHub)  
**Repo lokal:** `/media/rizzkyng/01DD6D43C7499E703/Project RPL`  
**Commit terakhir:** `ec06a3c` — "Sesuaikan threshold wajah ke 0.41 dari validasi nyata terbatas"

## Ringkasan progres (perkiraan: ~80%)

| Bagian | Status | Catatan |
|---|---:|---|
| Pipeline eksperimen E0–E5 (Olivetti + LFW) | 100% | `ml/results/olivetti/`, `ml/results/lfw/` |
| Face-service (FastAPI, CLAHE+LBP) | 100% | `/health`, `/enroll`, `/analyze` |
| Integrasi backend/frontend | 100% | enroll, clock-in, audit, dasbor owner, CSV |
| Uji end-to-end Docker (lokal) | 100% | match/mismatch/no_face/low_quality/no_enrollment lolos |
| Validasi foto nyata terbatas | 90% | 8 orang (R00 lengkap + 7 relawan 1 foto). Threshold diset ke **0.41** |
| Dokumentasi teknis | 100% | `plan/HASIL-PCD.md`, `ml/README.md`, `ml-service/README.md`, consent |
| Push ke GitHub | 100% | `origin/feat/pcd-face` sudah ada |
| Deploy/update di server teman (online) | 0% | Belum pull+rebuild di server |
| Smoke test di server online | 0% | Setelah deploy |
| SRS addendum (1 halaman) | 0% | Belum dibuat |
| Artikel PDF (4–6 halaman) | 0% | Belum dibuat |
| Slide + skrip demo 5 menit | 0% | Belum dibuat |

## Yang baru selesai sebelum tidur

- Foto relawan dicek: 7 relawan (`relawan_1..7.jpeg`) + R00 (6 foto) ada di `ml/consent/private/` (gitignored, aman).
- Validasi nyata dijalankan: **0 false accept**; genuine R00 skor 0.4191/0.4127/0.4180 (di bawah 0.42) sehingga threshold demo diturunkan ke **0.41**.
- `relawan_3` = `no_face`; `relawan_5` = blur/`low_quality` (contoh kegagalan nyata, tidak perlu diganti).
- Consent 7 relawan + R00: disetujui (bukti dicatat terpisah, bukan di repo).
- Perubahan threshold + dokumen sudah di-commit dan **sudah di-push** ke `origin/feat/pcd-face`.

## Yang harus dilakukan setelah bangun (urutan)

### 1) Update server teman (agar versi online pakai kode terbaru)
Di SSH server teman:
```bash
git fetch origin
git checkout feat/pcd-face
git pull
docker compose -f docker-compose.yml -f docker-compose.pcd.yml up -d --build
```
Cek `.env` server: jangan ada `FACE_THRESHOLD=0.42` (kalau tidak ada, default 0.41 akan dipakai).

### 2) Smoke test online
- `GET /api/health` backend OK.
- `GET /health` face-service (internal) menunjukkan `"threshold":0.41`.
- Login karyawan → Daftar wajah (enroll) → Clock-in wajah sama = `match`.
- Clock-in wajah orang lain = ditolak `mismatch`.
- Cek dasbor owner: badge verifikasi + skor tampil; export CSV ada kolom verifikasi wajah.
- Bersihkan data uji (foto/upload/row presensi uji) kalau sempat.

### 3) Deliverable kelas
- [ ] SRS addendum 1 halaman (FR verifikasi wajah: enroll, verify saat clock-in, keputusan, audit, fail-open).
- [ ] Artikel PDF 4–6 halaman (pakai `plan/HASIL-PCD.md` + grafik `ml/results/olivetti/roc.png`, `severity.png`, `variants.png`).
- [ ] 7 slide + skrip demo 5 menit (alur: enroll → match → mismatch ditolak → dasbor owner).
- [ ] Simpan bukti consent terpisah (jangan masuk repo).

### 4) Rapikan sebelum submit
- [ ] Pastikan `.env`, `ml/consent/private/`, foto, dan data pribadi tidak ter-commit.
- [ ] Pastikan demo pakai threshold 0.41.
- [ ] (Opsional) merge `feat/pcd-face` ke `main` jika dosen minta branch utama.

## Catatan penting

- **Jangan commit** foto relawan / `ml/consent/private/` / `.env`.
- Threshold 0.41 adalah penyesuaian demo (sampel kecil), bukan kalibrasi produksi besar — sudah ditulis jujur di `plan/HASIL-PCD.md`.
- Hasil eksperimen utama: Olivetti E3 EER 7.14%, akurasi 95.24%, FAR 1.19%, FRR 8.33%; LFW dipakai sebagai bukti limitasi LBPH (bukan klaim akurasi aplikasi).
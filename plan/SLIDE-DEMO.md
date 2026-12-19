# Slide + Skrip Demo (5 Menit)

## Struktur 7 Slide

### Slide 1 — Judul
**Verifikasi Wajah 1:1 Berbasis CLAHE + LBP Histogram pada Presensi Kantin Kita**
- Nama tim/anggota
- Mata kuliah PCD / Proyek RPL
- Poin: bukan face recognition 1:N, tapi verifikasi 1:1 saat clock-in

**Narasi (20 dtk):** "Kami menambahkan verifikasi wajah 1:1 ke aplikasi Presensi Kantin Kita. Tujuannya memastikan foto clock-in benar-benar milik pemilik akun, bukan orang lain."

### Slide 2 — Masalah & Batasan
- Masalah: foto presensi bisa dipalsukan (foto orang lain/foto lama).
- Batasan server: RAM ~1 GB, tanpa GPU.
- Keputusan: metode klasik OpenCV (ringan), fail-open agar operasional tidak berhenti.

**Narasi (30 dtk):** "Karena server terbatas, kami tidak memakai model DL berat. Kami pakai pipeline klasik OpenCV yang ringan dan tetap bisa dijalankan di server kecil."

### Slide 3 — Metode
Diagram alur:
`Foto -> Resize -> Deteksi wajah (Haar) -> CLAHE (E3, LAB-L) + Bilateral -> LBP Histogram 8x8 -> Chi-square -> Skor/Threshold -> Keputusan`

- E0 baseline, E1 HE, E2 CLAHE gray, E3 CLAHE-LAB.
- Parameter: LBP radius 1, points 8, grid 8x8, 16384 fitur.

**Narasi (45 dtk):** "Foto diproses, wajah dideteksi, kontras diperbaiki dengan CLAHE, lalu diekstrak teksturnya dengan LBP histogram. Skor kecocokan dihitung dari chi-square; kalau melewati threshold dianggap match."

### Slide 4 — Hasil Eksperimen (Olivetti)
Tabel ringkas:
| Varian | EER | Akurasi | FAR | FRR |
|---|---:|---:|---:|---:|
| E0 | 9.52% | 93.45% | 2.38% | 10.71% |
| E3 | 7.14% | 95.24% | 1.19% | 8.33% |

- E3 dipilih: FAR terendah, AUC 0.9759.
- Grafik: `roc.png` / `variants.png`.

**Narasi (45 dtk):** "Pada dataset Olivetti, CLAHE-LAB memberi hasil terbaik yang seimbang. EER turun dari 9,52% ke 7,14%, FAR 1,19% dan FRR 8,33%. Karena konteks presensi, kami memilih FAR rendah."

### Slide 5 — Ketahanan Cahaya Rendah & Limitasi
- E4 (Olivetti, E3): akurasi tetap ~95–96% pada severity 0.35/0.5/0.65.
- LFW (unconstrained): EER ~32% → limitasi LBPH, bukan klaim aplikasi.
- Validasi nyata terbatas: 8 orang, 0 false accept; threshold demo 0.41.
- Grafik: `severity.png`.

**Narasi (45 dtk):** "CLAHE membantu saat foto digelapkan pada data terkontrol. Namun di LFW performa turun, jadi kami jujur menyebut ini limitasi LBPH. Validasi nyata kecil menunjukkan tidak ada false accept, tapi threshold perlu kalibrasi data lebih besar."

### Slide 6 — Demo Aplikasi
Screenshot/alur:
1. Karyawan daftar wajah (enroll).
2. Clock-in wajah sama → `match` (presensi tersimpan).
3. Clock-in wajah berbeda → ditolak `mismatch`.
4. Owner melihat status/skor di dasbor + CSV.

**Narasi/demo (60–75 dtk):** tunjukkan live.

### Slide 7 — Kesimpulan
- Verifikasi 1:1 berhasil diintegrasikan end-to-end.
- E3 (CLAHE-LAB) terbaik: EER 7.14%, FAR 1.19%.
- Ringan: p95 86 ms, RSS puncak 66 MB.
- Batasan: perlu kalibrasi data kamera nyata lebih besar; LBPH lemah di kondisi unconstrained.
- Next: rekalibrasi threshold, data relawan lebih besar, evaluasi model embedding bila server memungkinkan.

**Narasi (30 dtk):** "Sistem berjalan end-to-end dan ringan untuk server kecil. Ke depan perlu validasi data nyata lebih besar."

---

## Skrip Demo Live (cadangan)

### Persiapan
- Server sudah `up -d --build` dengan threshold 0.41.
- Siapkan 2 akun karyawan (A dan B) dan 1 owner.
- Siapkan 2 wajah/foto: wajah A (benar) dan wajah B/orang lain (salah).

### Langkah demo
1. **Login karyawan A** → buka menu Data Wajah → ambil 3 foto → simpan. Tunjukkan "wajah terdaftar".
2. **Clock-in dengan wajah A** → berhasil, muncul status `match`/skor.
3. **Clock-in/ganti foto dengan wajah B** (atau akun B pakai wajah A) → ditolak dengan pesan mismatch.
4. **Login owner** → dasbor tampil `faceCounts`/badge verifikasi.
5. **Buka detail karyawan / export CSV** → kolom verifikasi wajah terlihat.

### Jika demo gagal
- Jika wajah tidak terdeteksi: jelaskan limitasi Haar/lighting, ambil ulang foto lebih terang.
- Jika service down: tunjukkan fail-open (`skipped`) tercatat (jangan sengaja matikan kecuali perlu).
- Siapkan screenshot cadangan dari hasil uji lokal.

## Checklist Sebelum Presentasi
- [ ] Server sudah pull `feat/pcd-face` dan rebuild.
- [ ] Threshold face-service = 0.41.
- [ ] Ada 1 akun yang sudah enroll.
- [ ] Data uji lama dibersihkan.
- [ ] Screenshot cadangan siap.
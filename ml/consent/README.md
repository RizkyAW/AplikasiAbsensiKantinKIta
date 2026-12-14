# Panduan pengambilan data relawan

Tujuan: mengumpulkan foto wajah untuk **mengkalibrasi ulang threshold** dan
menguji apakah pipeline (CLAHE + LBP histogram) tetap bekerja pada kamera/webcam
nyata, bukan hanya dataset publik.

## Yang perlu disiapkan

- 10–15 relawan. Usahakan beragam: pria/wanita, berkacamata/tidak, kulit
  terang/gelap, usia berbeda.
- Webcam atau kamera HP. Resolusi minimal 640×480; jangan memakai filter
  kecantikan, topi yang menutup dahi, atau masker.
- Ruangan dengan cahaya cukup. Satu sesi redup juga diperlukan.
- Surat consent tercetak (lihat `template.txt`).

## Protokol per relawan

1. Jelaskan tujuan, minta tanda tangan consent. Beri kode `R01`, `R02`, …
   Jangan menulis nama di nama file.
2. Ambil **3 foto enrollment** pada kondisi normal:
   - menghadap kamera, jarak ±40–60 cm;
   - ekspresi netral, mata terbuka;
   - cahaya dari depan, bukan backlight.
3. Ambil **3 foto probe** pada sesi berbeda (minimal 10 menit kemudian atau
   hari lain bila memungkinkan):
   - kondisi normal;
   - kondisi redup (lampu dimatikan sebagian, tetapi wajah masih terlihat);
   - aksesori bila biasa dipakai (kacamata), atau sedikit perubahan pose.
4. Untuk uji impostor, tidak perlu foto tambahan: pasangan impostor dibentuk
   dengan mencocokkan probe relawan A ke template relawan B.

## Penamaan file

```
ml/consent/private/R01/
  enroll_1.jpg
  enroll_2.jpg
  enroll_3.jpg
  probe_normal_1.jpg
  probe_dim_1.jpg
  probe_accessory_1.jpg
```

Kode relawan → kondisi disimpan di `ml/consent/private/R01/meta.json`
(tidak di-commit):

```json
{
  "code": "R01",
  "consent": true,
  "date": "2026-12-15",
  "camera": "Logitech C270",
  "resolution": "1280x720",
  "glasses": false,
  "notes": ""
}
```

## Setelah data terkumpul

1. Jalankan face-service dan backend seperti biasa.
2. Daftarkan 3 foto enrollment lewat UI (menu **Data wajah**).
3. Uji clock in dengan 3 foto probe. Catat keputusan (`match`/`mismatch`/
   `no_face`/`low_quality`) dan skor yang muncul di `face_verifications`.
4. Hitung FAR/FRR pada beberapa nilai threshold, pilih threshold dengan
   FAR ≤ 5% pada data dev, lalu perbarui `FACE_THRESHOLD`,
   `FACE_SCORE_SCALE`, dan quality gate di `.env`.
5. Laporkan hasilnya di `plan/HASIL-PCD.md` bagian validasi relawan.

## Etika & keamanan

- Foto asli **tidak boleh** masuk Git. Folder ini sudah di-ignore
  (`ml/consent/private/`).
- Jangan menampilkan foto relawan di laporan/artikel tanpa izin terpisah.
- Hapus data bila relawan memintanya.
- Jangan memakai data ini untuk keperluan lain di luar penelitian presensi.

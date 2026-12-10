// Daftar akun awal (seed).
//
// PENTING:
// - Password TIDAK disimpan di file ini. Isi password per user di
//   `Backend/credentials.local.json` (lihat credentials.local.example.json).
// - `oldId` dipakai saat mengganti NIM/ID: isi `id` dengan NIM baru dan
//   biarkan `oldId` berisi NIM lama. Script `npm run db:sync-users` akan
//   memindahkan baris user (dan riwayat presensinya) ke ID baru.
// - Kalau ID tidak berubah, `oldId` boleh sama dengan `id` atau dihapus.
//
// Ganti data di bawah dengan data karyawan yang sebenarnya sebelum deploy.

module.exports = [
  {
    id: 'owner',
    oldId: 'owner',
    name: 'Rizky Arief',
    email: null,
    wa: '0895705806644',
    role: 'owner'
  },
  {
    id: '25312002',
    oldId: '25312002',
    name: 'Danu Wirya',
    email: 'danuwirya@teknokrat.ac.id',
    wa: '+62 812-3456-7890',
    role: 'karyawan'
  },
  {
    id: '04829173',
    oldId: '25312003',
    name: 'Sadiqin',
    email: null,
    wa: '082130877219',
    role: 'karyawan'
  },
  {
    id: '04825604',
    oldId: '25312004',
    name: 'Dani',
    email: null,
    wa: '085882384663',
    role: 'karyawan'
  },
  {
    id: '04823819',
    oldId: '25312005',
    name: 'Gilang Ramadhan',
    email: null,
    wa: '0838792519132',
    role: 'karyawan'
  },
  {
    id: '04827045',
    oldId: '25312006',
    name: 'Farel Hidayat',
    email: null,
    wa: '082261821235',
    role: 'karyawan'
  },
  {
    id: '04821926',
    oldId: '25312007',
    name: 'Rian Arif Budiman',
    email: null,
    wa: '087763820340',
    role: 'karyawan'
  }
];

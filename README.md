# BelajarNyok

Belajar lebih paham, bukan sekadar hafal.

BelajarNyok adalah ruang belajar berbahasa Indonesia untuk siswa SMA/MA, dengan hierarki kurikulum yang bisa dikembangkan ke jenjang lain. Siswa dapat melihat materi interaktif, menyimpan materi, mengikuti kuis, dan mengulang indikator yang belum dikuasai. Pengelola dapat menyunting dan menerbitkan materi melalui CMS. Agen eksternal dapat membuat draf melalui MCP berizin.

## Jalankan secara lokal

Prasyaratnya Node.js 24 dan npm.

```sh
npm ci
npm run dev
```

Buka `http://localhost:3000`. Mode ini membuat basis data SQLite lokal dan memuat 17 materi contoh. Pelajaran **Fungsi dan Grafik** menyertakan simulasi, rumus, latihan, kartu belajar, dan pertanyaan remedial. Akun dan progres lokal bertahan saat server dimulai ulang selama direktori data dipertahankan.

Untuk mengaktifkan admin lokal, atur `BELAJARNYOK_DEMO_ADMIN_PASSWORD` sebelum peluncuran pertama. Email default adalah `admin@belajarnyok.test`; ubah lewat `BELAJARNYOK_DEMO_ADMIN_EMAIL` bila perlu. Gunakan `BELAJARNYOK_DATA` untuk direktori data baru. Pada `/admin`, masuk dengan kredensial yang ditetapkan. OAuth produksi menggunakan akun Supabase dan tidak mengaktifkan autentikasi demo.

## Tes

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright menjalankan artefak produksi terhadap layanan demo yang diisolasi. Setel `BELAJARNYOK_CHROMIUM` jika sudah mempunyai Chromium yang kompatibel. Pengujian PostgreSQL menggunakan PGlite dan tabel penyimpanan uji.

## Dokumentasi

- [Arsitektur dan batas teknis](ARCHITECTURE.md)
- [Deployment Cloudflare, Supabase, dan GitHub Actions](DEPLOYMENT.md)
- [Panduan administrator](ADMIN_GUIDE.md)
- [Panduan MCP dan ChatGPT Web](MCP_GUIDE.md)
- [Skema konten dan format impor](CONTENT_SCHEMA.md)
- [Keamanan](SECURITY.md)
- [Kontribusi](CONTRIBUTING.md)

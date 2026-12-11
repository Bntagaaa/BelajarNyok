# Deployment BelajarNyok

## Status

Repositori menyertakan konfigurasi Pages, Worker, migrasi Supabase, dan pipeline GitHub Actions. Lingkungan demo menjalankan SQLite dalam Codex Cloud. Hosting produksi membutuhkan akun Cloudflare dan Supabase serta konfigurasi provider Google.

Alamat produksi: `https://belajarnyok.pages.dev`, `https://belajarnyok.pages.dev/admin`, dan `https://belajarnyok-mcp.belajarnyokk.workers.dev/mcp`. Git source branch `main` berbeda dari Pages deployment branch `production`.

## 1. Supabase

1. Buat proyek Free bernama `belajarnyok`. Catat project ref, URL project, kunci anon/publishable, serta kunci service-role untuk Worker.
2. Jalankan `supabase link --project-ref <ref>` dan `supabase db push` dari repositori. Migrasi menambah skema privat dan bucket media privat. CLI membutuhkan akses proyek dan kata sandi database.
3. Di **Authentication → URL Configuration**, isi **Site URL** dengan origin Pages yang sebenarnya. Izinkan origin frontend beserta rute `/integrasi` untuk callback. Untuk pengembangan, izinkan URL lokal hanya bila diperlukan.
4. Di **Authentication → Providers → Google**, aktifkan Google dan masukkan kredensial OAuth dari proyek Google Cloud. Setel redirect yang ditampilkan Supabase sebagai **Authorized redirect URI** Google. Untuk email, konfigurasi pengiriman konfirmasi yang sesuai dengan volume pengguna.
5. Setelah situs dapat diakses, buat akun admin melalui laman masuk lalu buka halaman tersebut dalam keadaan sudah masuk. Untuk menaikkan perannya, jalankan pembaruan berikut lewat SQL Editor dan gunakan UUID pengguna dari Supabase Auth.

```sql
update bny.profiles
set data = jsonb_set(data, '{role}', '"admin"'::jsonb)
where id = '<SUPABASE_AUTH_USER_UUID>';
```

## 2. Cloudflare

1. Gunakan Workers Free dan aktifkan subdomain `workers.dev`. Buat proyek **Pages → Direct Upload** bernama `belajarnyok`. Gunakan URL yang benar-benar dialokasikan.
2. Siapkan konfigurasi Worker `PUBLIC_ORIGIN`, `FRONTEND_ORIGIN`, `SUPABASE_URL`, dan `SUPABASE_ANON_KEY` tanpa garis miring akhir pada URL. Pasang `SUPABASE_SERVICE_ROLE_KEY` sebagai secret Worker.
3. Jalankan `npx wrangler deploy --keep-vars` setelah mengisi konfigurasi provider. Gunakan `npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY` untuk kunci layanan bila belum terpasang.
4. Build frontend dengan `VITE_API_URL` berisi origin Worker. Jalankan `npx wrangler pages deploy dist --project-name belajarnyok --branch production`. Pages melayani navigasi SPA dan header keamanan dari `public/`.
5. Buka CMS dan pilih **Muat materi contoh** bila katalog masih kosong. Materi contoh juga bisa ditambahkan melalui CMS atau MCP.

Untuk GitHub Actions, buat environment `production`. Isi variabel `CLOUDFLARE_ACCOUNT_ID`, `PUBLIC_ORIGIN`, dan `SUPABASE_PROJECT_REF`. Isi secrets `CLOUDFLARE_API_TOKEN`, `SUPABASE_ACCESS_TOKEN`, dan `SUPABASE_DB_PASSWORD`. Jalankan workflow **Production deployment** setelah Worker dan proyek Pages siap. Pipeline menjalankan tes, migrasi, build, lalu deployment.

### Deployment frontend otomatis

Workflow **Frontend production deployment** berjalan setelah push perubahan aplikasi ke `main`, menjalankan unit test, build dan Playwright dengan API demo, lalu membangun frontend dengan URL Worker produksi dan menerbitkan Pages branch `production`. Workflow ini tidak mengubah Worker maupun Supabase. Isi secret `CLOUDFLARE_API_TOKEN` dan variable `CLOUDFLARE_ACCOUNT_ID` pada environment `production`; token harus memiliki izin Pages Edit yang sesuai. Untuk perubahan kontrak API atau database, koordinasikan deployment backend terlebih dahulu. Workflow **Production deployment** tetap manual dan hanya boleh dijalankan dari `main`. Periksa Actions dan deployment Pages untuk memastikan keberhasilan.

## 3. Verifikasi layanan

- Buka rute siswa dan CMS dari desktop serta perangkat kecil. Daftar dengan email, uji Google, dan pastikan akun siswa tidak dapat masuk ke CMS.
- Publikasikan satu materi dan satu kuis, kemudian selesaikan kuis sebagai akun siswa.
- Periksa `<worker>/.well-known/oauth-protected-resource/mcp`. Pastikan `/mcp` menolak permintaan tanpa bearer token. Selesaikan koneksi ChatGPT dengan [panduan MCP](MCP_GUIDE.md).
- Pastikan kuota dan log penggunaan berada dalam batas pilot. Uji pemulihan cadangan sebelum mengandalkan produksi.

## Biaya dan kuota yang diperiksa

Arsitektur pilot dapat berjalan di tingkat gratis, tanpa langganan API AI atau VPS. Biaya aktual bergantung pada kuota provider dan penggunaan. Workers Free mencantumkan 100.000 permintaan per hari. Pages Free mencantumkan 500 build per bulan. Supabase Free mencantumkan basis data 500 MB dan 50.000 pengguna aktif bulanan. Akses fitur MCP ChatGPT mengikuti akun dan kebijakan workspace yang digunakan agen.

Sumber resmi [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Pages limits](https://developers.cloudflare.com/pages/platform/limits/) · [Supabase pricing](https://supabase.com/pricing)

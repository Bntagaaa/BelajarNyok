# Kontribusi

Gunakan Node.js 24, `npm ci`, dan cabang pendek dengan satu perubahan utama. Jalankan `npm test`, `npm run build`, dan suite Playwright sebelum membuka pull request.

Saat menambah komponen interaktif, daftarkan jenis dan versi di kontrak bersama, implementasikan renderer, lalu dokumentasikan struktur dan perilakunya. Untuk perubahan penilaian atau izin, sertakan regresi pada suite unit atau integrasi.

Buat migrasi baru untuk perubahan skema setelah suatu deployment menerapkan migrasi lama. Uji perubahan migrasi di database pengembangan sebelum produksi. Muat materi contoh melalui seed atau CMS dan gunakan berkas rahasia khusus lingkungan.

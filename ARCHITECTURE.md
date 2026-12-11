# Arsitektur BelajarNyok

```mermaid
flowchart LR
    Student[Siswa atau pengelola] --> UI[React · Cloudflare Pages]
    UI --> API[REST · Cloudflare Worker]
    Agent[Agen eksternal] --> MCP[MCP Streamable HTTP · Worker]
    UI --> Auth[Supabase Auth]
    MCP --> API
    API --> Auth
    API --> DB[Supabase PostgreSQL]
    API --> Media[Supabase Storage]
```

- **Antarmuka** menggunakan React, TypeScript, Vite, Tailwind, Motion dan tombol shadcn/ui yang disimpan di repositori bersama komponen UI lokal dengan token warna, ukuran, dan keadaan interaksi yang sama. Komponen memakai varian desain yang sama dan dapat dikembangkan langsung di repositori. Tiptap berada di editor admin. KaTeX, JSXGraph, dan Recharts dimuat saat fitur tersebut dibuka.
- **Model konten** berada di `shared/model.ts`. Penulis, REST, dan MCP menggunakan validasi server yang sama. Halaman siswa dan pratinjau CMS menggunakan `src/blocks.tsx`.
- **Penyimpanan** menggunakan tabel per jenis entitas, kunci asing dari kolom relasional, serta JSONB untuk dokumen yang berubah menurut versi. Blok, opsi soal, keanggotaan kuis, dan jawaban disimpan dalam dokumen terkait. Model ini mempertahankan snapshot soal dan jawaban ketika bank soal berubah. Beberapa entitas tidak memiliki tabel tersendiri seperti pada model relasional penuh.
- **Perubahan atomik** memakai RPC PostgreSQL dengan penguncian transaksi dan pemeriksaan nilai sebelumnya. Revisi materi dan catatan audit disimpan bersama perubahan. API demo menggunakan kontrak penyimpanan yang sama dengan SQLite.
- **Penilaian** menghitung nilai di server. Percobaan menyimpan snapshot soal. Latihan memberikan umpan balik langsung. Simulasi menyimpan jawaban tapi menyediakan pembahasan setelah pengumpulan. Jika waktu habis, server menutup percobaan pada akses selanjutnya atau lewat Cron.
- **Remedial** memilih soal dari indikator yang salah dan mengutamakan soal yang belum muncul sebelumnya. Profil menghitung penguasaan indikator dari percobaan terbaru yang berisi indikator itu.

## Batas implementasi

- Katalog siswa dan tampilan CMS memiliki batas permintaan. Daftar MCP memakai paginasi; pencarian teks MCP memindai hingga 1.000 rekaman. Tambahkan pencarian indeks dan tampilan daftar sisi server sebelum memperbesar katalog melewati batas tersebut.
- Visualisasi mencakup 16 variasi komponen berbasis parameter, grafik, bentuk, dan langkah. Diagram molekul dan proses biologis menggunakan representasi sederhana. Konfigurasi memuat data deklaratif dan menerima jenis komponen dalam registri versi 1.
- Progress media dihitung dari metadata yang ditampilkan. Ekspor katalog tidak mencakup biner media, akun, histori, percobaan, atau log. Gunakan cadangan database dan penyimpanan untuk pemulihan menyeluruh.
- Untuk ujian yang membutuhkan kerahasiaan soal, gunakan bank terpisah dari kuis latihan. Contoh awal memperagakan simulasi belajar dengan bank bersama.
- Jalur produksi menggunakan PostgreSQL, Auth dan Storage Supabase. Jalur demo memakai SQLite, penyimpanan lokal dan autentikasi demo. Mode produksi perlu diuji lagi dengan akun dan domain deployment sebenarnya.

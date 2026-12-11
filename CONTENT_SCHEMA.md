# Skema dan format impor versi 1

Kontrak kanonik ada pada `shared/model.ts`. Klien MCP dapat mengambil JSON Schema dengan `get_content_schema` atau sumber `belajarnyok://schemas/v1`. Validator server juga menegakkan aturan lintas properti yang tidak dapat disampaikan oleh JSON Schema hasil ekspor.

## Materi dan blok

Hierarki tetap berurutan dari `level` → `grade` → `semester` → `subject` → `chapter` → `lesson`. Setiap jenis dapat memiliki banyak rekaman. `parentId` harus menunjuk ke jenis induk yang tepat. Identitas `id` unik di dalam daftar blok, `order` mengatur urutan, dan `version` bernilai 1.

```json
{
  "kind": "lesson",
  "parentId": "bab-fungsi",
  "title": "Membaca grafik fungsi",
  "description": "Tentukan keluaran fungsi dari grafik.",
  "blocks": [
    {"id":"tujuan","type":"heading","order":0,"version":1,"props":{"text":"Tujuan pembelajaran"}},
    {"id":"rumus","type":"equation","order":1,"version":1,"props":{"text":"f(x)=ax+b"}},
    {"id":"grafik","type":"simulation","order":2,"version":1,"props":{"config":{"type":"function","version":1,"label":"Ubah kemiringan garis","min":-3,"max":3,"step":0.25,"initial":1}}}
  ]
}
```

Blok mendukung teks, media, tabel, catatan pembelajaran, kuis, flashcard, dan visualisasi. Media menerima URL HTTPS atau referensi media internal. KaTeX menerima LaTeX. Diagram dan simulasi menerima `config` dengan jenis terdaftar dan versi, serta parameter, titik, atau item jika diperlukan. `items` berisi objek `label` dan `detail`, dengan `value` opsional. Grafik fungsi menerima koefisien melalui parameter slider.

## CSV soal

Header wajib `title,prompt,type,chapterId,indicator,answer,explanation`. Header opsional `choices,tags,difficulty,weight,tolerance,sources,hint,image`. Gunakan kutip ganda dan gandakan kutip internal mengikuti format CSV. Untuk `choices`, gunakan array JSON yang berisi `id` dan `label`. Kunci pilihan tunggal adalah ID opsi. Pilihan jamak serta urutan menggunakan array ID. Menjodohkan dan beberapa pernyataan menggunakan objek yang memetakan ID ke jawaban. Jawaban numerik berupa angka, sedangkan isian singkat berupa teks.

```csv
title,prompt,type,chapterId,indicator,answer,explanation
Substitusi sederhana,"Jika f(x)=2x, tentukan f(2).",number,bab-fungsi,Substitusi nilai,4,Substitusikan 2 sehingga 2 kali 2 sama dengan 4.
```

## Jenis impor lain

- Markdown disimpan sebagai sebuah blok Markdown. Pilih bab dan judul melalui CMS.
- JSON materi memakai objek contoh di atas. ID lampiran dan kuis harus sudah ada pada deployment yang sama.
- Cadangan JSON versi 1 berisi `content: [{id,content}]`, `questions: [{id,question}]`, dan `quizzes: [{id,quiz}]`. Impor membuat ID baru dan memetakan ulang relasi internal. URL media asli tetap sama. Operasi dibatasi 130 rekaman konten, 130 soal, 100 kuis, dan ukuran 1 MB.

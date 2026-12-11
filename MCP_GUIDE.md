# MCP BelajarNyok

Worker memakai SDK resmi MCP dan transport **Streamable HTTP** pada `/mcp`. Implementasi menegosiasikan versi protokol dengan SDK, memakai mode stateless, dan mengembalikan respons JSON pada POST. Metadata OAuth menyediakan Dynamic Client Registration, authorization code dengan PKCE S256, pencocokan URI pengalihan, audience/resource, dan revokasi token.

## Hubungkan di ChatGPT Web

1. Pastikan Worker produksi dapat dijangkau melalui HTTPS dan admin BelajarNyok telah diaktifkan.
2. Buka [ChatGPT Plugins](https://chatgpt.com/plugins), tekan tombol tambah, lalu pilih **Add custom MCP server**. Opsi mengikuti ketersediaan pada akun dan kebijakan workspace.
3. Isi nama **BelajarNyok**, deskripsi singkat, dan URL Worker lengkap hingga `/mcp` pada **Connection**. Pilih OAuth dan buat plugin. Jika UI menawarkan URL manual, gunakan metadata OAuth dari Worker.
4. Masuk ke BelajarNyok sebagai admin atau editor saat diminta. Tinjau identitas klien dan cakupan yang diminta pada layar persetujuan.
5. Pasang plugin, buka percakapan baru, dan pilih **@BelajarNyok**. Coba minta daftar mata pelajaran, lalu buat draf singkat dan konfirmasi bahwa draf masuk ke CMS.
6. Setelah mengubah skema atau metadata alat, kembalilah ke ChatGPT Plugins dan pilih **Refresh**.

Dokumentasi [OpenAI · Connect to ChatGPT](https://developers.openai.com/apps-sdk/deploy/connect-chatgpt) · [MCP · Transports](https://modelcontextprotocol.io/specification/latest/basic/transports) · [MCP · Authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization) · [Cloudflare · Remote MCP](https://developers.cloudflare.com/agents/guides/remote-mcp-server/)

## Izin dan alur kerja

| Scope | Izin |
| --- | --- |
| `content:read` | Skema, katalog kerja, revisi, validasi, dan media |
| `content:write` | Membuat dan memperbarui draf, unggah media, pengajuan terbit |
| `content:publish` | Penerbitan atau pengarsipan dengan kode persetujuan sekali pakai dan peran admin |
| `analytics:read` | Data progres, penguasaan, dan indikator pribadi untuk ID pengguna yang ditunjuk |

Cakupan standar adalah `content:read content:write`. `analytics:read` harus diminta oleh klien dan terlihat pada layar persetujuan. Gunakan hanya untuk pengelolaan pembelajaran yang diotorisasi.

1. Ambil `get_content_schema` dan identifikasi bab.
2. Buat draf dengan `create_lesson` atau `import_lesson`. Alat pembuatan menerima kunci idempotensi. Ulangi permintaan persis dengan kunci yang sama bila perlu.
3. Validasi dan ajukan lewat `request_publish`.
4. Administrator meninjau draf. Ia dapat menerbitkan lewat CMS atau menghasilkan kode untuk `publish_lesson`.
5. Konfirmasi publikasi dengan membaca halaman siswa untuk materi tersebut. Draf tetap tersembunyi dari siswa sampai diterbitkan.

## Pemeriksaan

Suite Playwright memakai SDK klien MCP untuk discovery, PKCE, pertukaran kode, daftar alat, idempotensi, draf, penolakan cakupan analitik, dan revokasi. Uji akun ChatGPT nyata setelah domain produksi tersedia. Untuk pengembangan, jalankan MCP Inspector dan gunakan origin lokal pada mode demo serta akun admin yang telah diatur.

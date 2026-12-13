import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import './legal.css';

const repo = 'https://github.com/Bntagaaa/BelajarNyok';
const maintainer = 'https://github.com/Bntagaaa';

export function LegalLinks() {
  return (
    <footer className="legal-links" aria-label="Informasi layanan">
      <Link to="/privacy">Kebijakan Privasi</Link>
      <span aria-hidden="true">·</span>
      <Link to="/terms">Ketentuan Layanan</Link>
    </footer>
  );
}

function Contact() {
  return (
    <p>
      Hubungi pengelola melalui <a href={maintainer}>profil pengelola BelajarNyok di GitHub</a>.
      Untuk meminta akses, koreksi atau penghapusan data, mintalah kanal komunikasi privat
      dan verifikasi identitas dengan pengelola. Jangan memposting alamat email akun, token,
      kata sandi, atau data belajar pada issue publik.
    </p>
  );
}

export function LegalPage({ kind }: { kind: 'privacy' | 'terms' }) {
  const privacy = kind === 'privacy';
  const title = privacy ? 'Kebijakan Privasi' : 'Ketentuan Layanan';
  useEffect(() => {
    const previous = document.title;
    document.title = title + ' | BelajarNyok';
    window.scrollTo(0, 0);
    return () => { document.title = previous; };
  }, [title]);
  return (
    <main className="legal-page">
      <header className="legal-header">
        <Link to="/" className="legal-brand">
          <img src="/icon.svg" width="36" height="36" alt="" /> BelajarNyok
        </Link>
        <Link to="/">Kembali ke beranda</Link>
      </header>
      <article className="legal-document">
        <p className="legal-kicker">INFORMASI LAYANAN</p>
        <h1>{title}</h1>
        <p className="legal-date">Versi 13 Desember 2026</p>
        {privacy ? (
          <>
            <h2>1. Tentang BelajarNyok</h2>
            <p>BelajarNyok adalah platform pembelajaran interaktif untuk membaca materi, mengerjakan kuis, dan menyimpan progres belajar. Kebijakan ini menjelaskan pemrosesan data ketika kamu menggunakan situs dan layanan terkait.</p>
            <h2>2. Data yang kami proses</h2>
            <p>Data akun mencakup identitas akun, nama, alamat email, peran dan preferensi tema. Data pembelajaran mencakup progres materi, bookmark, kartu belajar, jawaban kuis, hasil penilaian dan waktu aktivitas. Log teknis dapat mencakup alamat IP, waktu permintaan, status dan informasi autentikasi untuk keamanan serta pemecahan masalah. Aktivitas administratif dapat dicatat untuk audit.</p>
            <h2>3. Masuk dengan Google</h2>
            <p>Jika memilih masuk dengan Google, Google dan Supabase Auth menangani autentikasi. Informasi identitas dasar yang diberikan melalui izin login (seperti ID akun, nama, alamat email dan, jika disediakan, foto profil) dapat diproses oleh layanan autentikasi. BelajarNyok menggunakan ID akun, nama dan email untuk membuat atau mengenali profil, mengelola sesi dan menghubungkan progres belajar dengan akun yang tepat.</p>
            <p>BelajarNyok tidak meminta akses ke Gmail, Google Drive, kontak atau kalender untuk fitur login. Kami tidak menerima kata sandi Google. Data yang diperoleh dari Google digunakan untuk autentikasi dan fungsi akun yang dijelaskan di sini, bukan untuk dijual, iklan tertarget atau pelatihan model AI umum. Penggunaan data Google mengikuti <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, termasuk persyaratan Limited Use yang berlaku.</p>
            <h2>4. Penggunaan dan penyimpanan data</h2>
            <p>Data digunakan untuk menyediakan akun, materi, penyimpanan progres, penilaian, pengaturan pengguna, pengamanan layanan dan penanganan masalah. Supabase menyediakan autentikasi dan basis data; Cloudflare menyediakan hosting serta API. Penyedia layanan tersebut memproses data sejauh diperlukan untuk menjalankan layanan. Akses administratif dibatasi sesuai peran. Data dapat diungkapkan apabila diwajibkan hukum atau diperlukan untuk melindungi keamanan layanan.</p>
            <p>Integrasi eksternal yang diizinkan oleh pengelola dapat mengakses data dalam cakupan izin yang diberikan. Google Sign-In sendiri tidak memberi aplikasi eksternal akses ke progres belajarmu. Materi yang memuat video eksternal dapat menyebabkan permintaan ke penyedia video ketika dibuka.</p>
            <h2>5. Sesi, keamanan dan retensi</h2>
            <p>Penyimpanan lokal browser digunakan antara lain untuk sesi dan preferensi tampilan. Akses data pribadi melalui API memerlukan autentikasi dan pemeriksaan kepemilikan atau peran. Data akun dan riwayat belajar disimpan selama diperlukan untuk menyediakan layanan; sebagian log, cadangan atau catatan audit dapat dipertahankan untuk keamanan dan kewajiban hukum. Durasi retensi yang seragam belum ditetapkan. Tidak ada sistem yang dapat menjamin keamanan mutlak.</p>
            <h2>6. Pilihan dan hak pengguna</h2>
            <p>Kamu dapat mengubah nama dan preferensi melalui pengaturan, keluar dari akun, dan mencabut akses Google melalui <a href="https://myaccount.google.com/connections">pengaturan koneksi akun Google</a>. Mencabut akses Google tidak otomatis menghapus profil atau riwayat BelajarNyok. Untuk permintaan salinan, koreksi, atau penghapusan akun beserta data pembelajaran, hubungi pengelola. Penghapusan diproses setelah identitas dan kewajiban penyimpanan yang berlaku ditinjau.</p>
            <h2>7. Pelajar dan anak</h2>
            <p>BelajarNyok ditujukan untuk pembelajaran. Pengguna yang belum cukup umur untuk memberikan persetujuan sendiri perlu melibatkan orang tua atau wali sesuai ketentuan yang berlaku. Orang tua atau wali dapat menghubungi pengelola mengenai data anaknya.</p>
            <h2>8. Kontak dan perubahan</h2>
            <Contact />
            <p>Kebijakan dapat diperbarui ketika fitur atau cara pemrosesan data berubah. Versi terkini tersedia pada halaman ini.</p>
          </>
        ) : (
          <>
            <h2>1. Ruang lingkup</h2>
            <p>BelajarNyok menyediakan materi, simulasi, latihan, kuis dan pencatatan progres belajar. Dengan menggunakan layanan, kamu menyetujui ketentuan ini sejauh berlaku. Jika tidak setuju, kamu dapat berhenti menggunakan layanan.</p>
            <h2>2. Akun dan tanggung jawab</h2>
            <p>Gunakan informasi akun yang benar, jaga keamanan kata sandi dan sesi, serta jangan menggunakan akun orang lain tanpa izin. Pengguna yang belum cukup umur perlu mendapatkan persetujuan orang tua atau wali jika diwajibkan. Hak admin atau editor hanya diberikan oleh pengelola yang berwenang.</p>
            <h2>3. Penggunaan yang diperbolehkan</h2>
            <p>Gunakan layanan untuk belajar secara wajar. Jangan mengganggu layanan, mengeksploitasi celah keamanan, mencoba mengakses data pengguna lain, menyebarkan malware, menyalahgunakan kuis, atau mengunggah konten melanggar hukum dan hak pihak lain.</p>
            <h2>4. Materi dan hak cipta</h2>
            <p>Materi disediakan untuk pembelajaran. Hak atas materi tetap berada pada pemilik masing-masing. Penggunaan ulang atau distribusi materi mengikuti izin atau lisensi yang berlaku; ketentuan ini tidak memberikan hak atas konten pihak ketiga. Laporkan dugaan pelanggaran hak melalui pengelola.</p>
            <h2>5. Akurasi, hasil belajar dan ketersediaan</h2>
            <p>Materi dan kuis merupakan alat bantu belajar, bukan pengganti arahan guru atau penilaian resmi sekolah. Materi dapat mengandung kesalahan dan layanan dapat mengalami gangguan atau perubahan. Pengelola dapat memperbaiki materi, memperbarui fitur atau membatasi penggunaan yang mengancam keamanan.</p>
            <h2>6. Privasi dan layanan pihak ketiga</h2>
            <p>Pemrosesan data diuraikan dalam <Link to="/privacy">Kebijakan Privasi</Link>. Login Google dan layanan pihak ketiga juga tunduk pada ketentuan penyedia masing-masing. BelajarNyok tidak meminta akses Gmail atau Drive melalui fitur login.</p>
            <h2>7. Penghentian dan perubahan</h2>
            <p>Kamu dapat berhenti menggunakan layanan kapan saja atau meminta penghapusan akun. Pengelola dapat membatasi akses jika terdapat penyalahgunaan, pelanggaran ketentuan atau risiko keamanan. Perubahan ketentuan akan tersedia pada halaman ini. Hak pengguna yang dijamin oleh hukum tetap berlaku.</p>
            <h2>8. Kontak</h2>
            <Contact />
            <p>Informasi proyek: <a href={repo}>repository BelajarNyok</a>.</p>
          </>
        )}
      </article>
      <LegalLinks />
    </main>
  );
}

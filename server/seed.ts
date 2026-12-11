import { block, now, uid } from '../shared/model.ts';
import type { Block, Content, Question, Quiz } from '../shared/model.ts';
import { put } from './store.ts';
import type { Store, Change } from './store.ts';
const b = (type: Block['type'], props: Block['props']): Block =>
  block.parse({ id: uid(), version: 1, type, order: 0, props });
const by = 'seed';
const topicGroups = [
  [
    'matematika',
    'Matematika',
    'purple',
    'Pola, struktur, dan logika untuk memahami dunia.',
    ['Fungsi', 'Polinomial', 'Matriks', 'Transformasi Geometri', 'Trigonometri'],
  ],
  [
    'fisika',
    'Fisika',
    'blue',
    'Pelajari gerak, gaya, dan energi di sekitar kita.',
    ['Hukum Newton', 'Dinamika Gerak', 'Usaha dan Energi'],
  ],
  [
    'kimia',
    'Kimia',
    'green',
    'Jelajahi materi dan perubahan yang dialaminya.',
    ['Termokimia', 'Laju Reaksi', 'Kesetimbangan Kimia'],
  ],
  [
    'biologi',
    'Biologi',
    'pink',
    'Pahami cara organisme dan sistem tubuh bekerja.',
    ['Metabolisme', 'Sistem Peredaran Darah', 'Sistem Pencernaan'],
  ],
  [
    'ppkn',
    'PPKn',
    'orange',
    'Kenali Pancasila, konstitusi, dan kewarganegaraan.',
    ['Pancasila', 'UUD 1945', 'Hak dan Kewajiban Warga Negara'],
  ],
] as const;
const contentText: Record<string, [string, string, string]> = {
  Polinomial: [
    'Polinomial adalah jumlah suku berbentuk axⁿ, dengan n bilangan bulat tak negatif. Derajatnya ditentukan oleh pangkat terbesar dengan koefisien bukan nol.',
    'Pada 2x³−5x+4, derajatnya tiga dan konstanta empat. Untuk menghitung nilainya saat x=2, substitusikan x: 16−10+4=10.',
    'Derajat mengukur pangkat tertinggi setelah suku sejenis disederhanakan.',
  ],
  Matriks: [
    'Matriks menyimpan angka dalam baris dan kolom. Elemen aᵢⱼ terletak pada baris i dan kolom j.',
    'Baris [1, 2] dikalikan kolom [3, 4] memberi 1×3+2×4=11.',
    'Perkalian matriks menggunakan hasil kali titik baris dan kolom.',
  ],
  'Transformasi Geometri': [
    'Translasi, rotasi, dan refleksi memindahkan titik pada bidang koordinat menurut aturan tertentu.',
    'Translasi (3, −1) memindahkan (2, 4) menjadi (5, 3).',
    'Translasi menjaga panjang dan sudut karena semua titik mengalami perpindahan yang sama.',
  ],
  Trigonometri: [
    'Sinus, kosinus, dan tangen membandingkan panjang sisi segitiga siku-siku terhadap sebuah sudut.',
    'Jika sisi depan 3 dan sisi miring 5, sinus sudutnya 3/5.',
    'Untuk satu putaran, sinus dan kosinus berulang setiap 360°.',
  ],
  'Hukum Newton': [
    'Resultan gaya menyebabkan perubahan gerak. Besar percepatan searah resultan dan berbanding terbalik dengan massa.',
    'Pada benda 2 kg dengan resultan 6 N, percepatannya 3 m/s².',
    'Pasangan aksi dan reaksi bekerja pada dua benda berbeda.',
  ],
  'Dinamika Gerak': [
    'Diagram gaya membantu kita mengidentifikasi gaya yang bekerja pada satu benda.',
    'Pada kotak diam di lantai datar, berat diimbangi gaya normal apabila tidak ada gaya vertikal lain.',
    'Gaya yang setimbang menghasilkan resultan nol dan percepatan nol.',
  ],
  'Usaha dan Energi': [
    'Usaha oleh gaya konstan adalah komponen gaya searah perpindahan dikalikan jarak.',
    'Dorongan 10 N searah perpindahan 2 m melakukan usaha 20 J.',
    'Usaha total sama dengan perubahan energi kinetik.',
  ],
  Termokimia: [
    'Termokimia mempelajari kalor terkait reaksi. Pada tekanan tetap, kalor reaksi sama dengan perubahan entalpi.',
    'Reaksi yang melepaskan 50 kJ per mol memiliki ΔH = −50 kJ/mol.',
    'Tanda ΔH mengacu pada perubahan entalpi sistem.',
  ],
  'Laju Reaksi': [
    'Laju reaksi mengukur perubahan konsentrasi pereaksi atau produk per satuan waktu.',
    'Jika konsentrasi produk bertambah 0,2 M dalam 10 s, laju rata-ratanya 0,02 M/s.',
    'Katalis menyediakan jalur dengan energi aktivasi lebih rendah.',
  ],
  'Kesetimbangan Kimia': [
    'Pada kesetimbangan dinamis, laju reaksi maju sama dengan laju reaksi balik. Konsentrasi setiap zat tetap selama kondisi sistem tetap.',
    'Jika suhu tetap, mengubah konsentrasi dapat menggeser komposisi kesetimbangan tanpa mengubah nilai K.',
    'Laju maju dan balik sama. Konsentrasi pereaksi dan produk bisa berbeda.',
  ],
  Metabolisme: [
    'Metabolisme mencakup reaksi pemecahan molekul dan pembentukan molekul di dalam sel.',
    'Respirasi sel memecah molekul organik dan memindahkan sebagian energinya ke ATP.',
    'ATP membantu memasok energi untuk proses seluler.',
  ],
  'Sistem Peredaran Darah': [
    'Jantung memompa darah melalui sirkulasi paru dan sirkulasi sistemik.',
    'Darah dari ventrikel kanan mengalir menuju paru untuk pertukaran gas.',
    'Arteri membawa darah keluar dari jantung dan vena membawanya kembali.',
  ],
  'Sistem Pencernaan': [
    'Pencernaan mengubah makanan menjadi komponen yang dapat diserap tubuh.',
    'Amilase mulai memecah pati saat makanan berada di mulut.',
    'Sebagian besar penyerapan nutrisi berlangsung di usus halus.',
  ],
  Pancasila: [
    'Pancasila adalah dasar negara Indonesia. Kelima sila tercantum dalam alinea keempat Pembukaan UUD NRI Tahun 1945.',
    'Musyawarah untuk memilih wakil kelas dapat menerapkan nilai sila keempat.',
    'Nilai Pancasila saling berkaitan dalam kehidupan bersama.',
  ],
  'UUD 1945': [
    'UUD NRI Tahun 1945 menetapkan prinsip penyelenggaraan negara, lembaga negara, dan hak konstitusional.',
    'Pasal 31 ayat (1) mengatur hak setiap warga negara untuk mendapat pendidikan.',
    'Konstitusi menjadi rujukan dalam pembentukan aturan di bawahnya.',
  ],
  'Hak dan Kewajiban Warga Negara': [
    'Hak dan kewajiban warga negara mengatur hubungan warga dengan negara dan masyarakat.',
    'Peserta didik berhak mendapat pendidikan dan berkewajiban mengikuti pendidikan dasar menurut ketentuan konstitusi.',
    'Menggunakan hak dengan bertanggung jawab berarti menghormati hak orang lain.',
  ],
};
const functionBlocks = () => [
  b('heading', { text: 'Tujuan Pembelajaran' }),
  b('paragraph', {
    text: 'Setelah belajar, kamu dapat mengenali fungsi, menentukan nilai fungsi, dan membaca hubungan input–output dari grafik.',
  }),
  b('heading', { text: 'Apa itu fungsi?' }),
  b('definition', {
    title: 'Fungsi',
    text: 'Fungsi memasangkan setiap anggota domain dengan tepat satu anggota kodomain.',
  }),
  b('analogy', {
    title: 'Bayangkan mesin minuman',
    text: 'Masukkan kode A dan mesin mengeluarkan satu jenis minuman. Aturannya konsisten untuk setiap kode. Dua kode boleh menghasilkan minuman yang sama.',
  }),
  b('equation', { text: 'f(x)=ax+b' }),
  b('heading', { text: 'Jelajahi grafik fungsi' }),
  b('simulation', {
    config: {
      type: 'function',
      version: 1,
      label: 'Ubah kemiringan garis',
      min: -3,
      max: 3,
      initial: 1,
      step: 0.25,
    },
  }),
  b('example', {
    title: 'Tentukan f(3) jika f(x)=2x+1',
    text: 'Substitusi x=3 ke dalam aturan fungsi. Kalikan 2 dengan 3 untuk mendapat 6, lalu tambah 1. Jadi f(3)=7.',
  }),
  b('misconception', {
    title: 'Input yang berbeda boleh memiliki output sama',
    text: 'Pada f(x)=x², f(−2) dan f(2) sama-sama 4. Setiap input tetap punya persis satu output.',
  }),
  b('heading', { text: 'Coba sendiri' }),
  b('quiz', { title: 'Latihan fungsi dan grafik', quizId: 'kuis-fungsi' }),
  b('flashcard', {
    text: 'Apa syarat utama suatu relasi disebut fungsi?',
    answer: 'Setiap anggota domain terhubung dengan tepat satu anggota kodomain.',
  }),
  b('summary', {
    title: 'Inti pelajaran',
    text: 'Fungsi menghubungkan tiap input dengan satu output. Grafik fungsi lolos uji garis vertikal.',
  }),
  b('source', {
    title: 'OpenStax · Functions and Function Notation',
    url: 'https://openstax.org/books/algebra-and-trigonometry-2e/pages/3-1-functions-and-function-notation',
  }),
];
export async function seed(store: Store) {
  if (await store.get('content', 'sma')) return;
  const changes: Change[] = [];
  const create = (
    id: string,
    kind: Content['kind'],
    parentId: string | null,
    title: string,
    rest: Partial<Content> = {},
  ) => {
    changes.push(
      put(
        'content',
        {
          id,
          kind,
          parentId,
          title,
          description: '',
          order: 0,
          theme: 'purple',
          sample: true,
          minutes: 10,
          blocks: [],
          state: 'published',
          updatedAt: now(),
          by,
          source: 'sample',
          rev: 1,
          ...rest,
        },
        null,
      ),
    );
  };
  create('sma', 'level', null, 'SMA / MA');
  create('kelas-xi', 'grade', 'sma', 'Kelas XI');
  create('semester-1', 'semester', 'kelas-xi', 'Semester 1');
  topicGroups.forEach(([subject, name, theme, description, topics], index) => {
    create(subject, 'subject', 'semester-1', name, { theme, description, order: index });
    topics.forEach((topic, order) => {
      const chapter = topic.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      create('bab-' + chapter, 'chapter', subject, topic, { theme, order });
      const [definition, example, summary] = contentText[topic] ?? [];
      const lessonBlocks =
        topic === 'Fungsi'
          ? functionBlocks()
          : [
              b('heading', { text: 'Tujuan Pembelajaran' }),
              b('paragraph', {
                text: 'Jelaskan konsep ' + topic.toLowerCase() + ' dan terapkan pada contoh sederhana.',
              }),
              b('definition', { title: topic, text: definition }),
              b('example', { title: 'Contoh', text: example }),
              b('summary', { title: 'Rangkuman', text: summary }),
            ];
      create(
        'materi-' + chapter,
        'lesson',
        'bab-' + chapter,
        topic === 'Fungsi' ? 'Fungsi dan Grafik' : topic,
        {
          theme,
          order,
          minutes: topic === 'Fungsi' ? 15 : 8,
          description:
            topic === 'Fungsi'
              ? 'Kenali hubungan input dan output, lalu jelajahi grafik fungsi secara interaktif.'
              : definition,
          blocks: lessonBlocks.map((v, i) => ({ ...v, order: i })),
        },
      );
    });
  });
  const q = (
    id: string,
    prompt: string,
    labels: string[],
    correct: number,
    explanation: string,
    indicator: string,
    hint?: string,
  ): Question => ({
    id,
    title: prompt,
    prompt,
    type: 'single',
    chapterId: 'bab-fungsi',
    indicator,
    difficulty: 'mudah',
    tags: ['fungsi'],
    weight: 1,
    choices: labels.map((label, i) => ({ id: String(i + 1), label })),
    answer: String(correct),
    explanation,
    hint,
    tolerance: 0,
    sources: [],
  });
  const questions = [
    q(
      'fungsi-1',
      'Jika f(x) = 2x + 1, berapakah nilai f(3)?',
      ['5', '6', '7', '9'],
      3,
      'Ganti x dengan 3. Kalikan 2 × 3 lalu tambahkan 1, sehingga hasilnya 7.',
      'Substitusi nilai fungsi',
      'Ganti x dalam rumus dengan 3.',
    ),
    q(
      'fungsi-2',
      'Manakah relasi yang merupakan fungsi?',
      [
        'Satu input mempunyai dua output',
        'Setiap input mempunyai tepat satu output',
        'Setiap input harus mempunyai output berbeda',
      ],
      2,
      'Fungsi mengharuskan masing-masing input memiliki satu output.',
      'Mengenali fungsi',
    ),
    q(
      'fungsi-3',
      'Jika f(x) = x² − 1, berapakah nilai f(−2)?',
      ['−5', '−3', '3', '5'],
      3,
      'Kuadrat −2 adalah 4. Kurangi hasilnya dengan 1 untuk mendapatkan 3.',
      'Substitusi nilai fungsi',
    ),
    q(
      'fungsi-4',
      'Grafik mana yang gagal pada uji garis vertikal?',
      ['Garis miring', 'Parabola yang membuka ke atas', 'Lingkaran'],
      3,
      'Garis vertikal dapat memotong lingkaran di dua titik, sehingga satu nilai x mempunyai dua nilai y.',
      'Mengenali fungsi',
    ),
    q(
      'fungsi-5',
      'Jika f(x) = 3x − 2, berapakah nilai f(4)?',
      ['8', '10', '12'],
      2,
      'Tiga kali empat adalah dua belas. Kurangi dua untuk mendapatkan sepuluh.',
      'Substitusi nilai fungsi',
    ),
    q(
      'fungsi-6',
      'Pada f(x) = x², apakah f(−1) dan f(1) boleh sama?',
      ['Boleh', 'Tidak boleh'],
      1,
      'Syarat fungsi berlaku untuk setiap input secara terpisah. Beberapa input boleh berbagi output.',
      'Mengenali fungsi',
    ),
  ];
  for (const question of questions) changes.push(put('questions', question, null));
  const quiz: Quiz = {
    id: 'kuis-fungsi',
    chapterId: 'bab-fungsi',
    title: 'Latihan Fungsi dan Grafik',
    description: 'Uji pemahamanmu tentang fungsi, substitusi, dan pembacaan grafik.',
    questionIds: questions.map((q) => q.id),
    count: 4,
    duration: 10,
    threshold: 75,
    randomOptions: true,
    randomQuestions: false,
    partial: false,
    state: 'published',
    opensAt: null,
    closesAt: null,
  };
  changes.push(put('quizzes', quiz, null));
  await store.commit(changes);
}

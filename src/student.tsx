import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowRight,
  BookMarked,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  ClipboardList,
  Flame,
  GraduationCap,
  Play,
  Target,
  Trophy,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useApp } from './app-context';
import { Button } from './components/ui/button';
import {
  useQuery,
  Loading,
  Empty,
  ErrorBox,
  Section,
  SubjectIcon,
  SubjectTile,
  ProgressBar,
  SearchField,
  cx,
} from './ui';
import type { NodeCard, QuizCard } from './api';
const weekdays = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
function lessonsFor(catalog: NodeCard[], subject: string) {
  const chapters = new Set(
    catalog.filter((n) => n.kind === 'chapter' && n.parentId === subject).map((n) => n.id),
  );
  return catalog.filter((n) => n.kind === 'lesson' && n.parentId && chapters.has(n.parentId));
}
function displayDate(value: string) {
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' }).format(new Date(value));
}
function QuizRow({ q }: { q: QuizCard }) {
  return (
    <Link className="quick-item" to={'/kuis/' + q.id}>
      <span className="quick-icon purple">
        <ClipboardList size={20} />
      </span>
      <span>
        <strong>{q.title}</strong>
        <small>
          {q.count} soal · {q.duration} menit
          {q.opensAt && Date.parse(q.opensAt) > Date.now() ? ' · Dibuka ' + displayDate(q.opensAt) : ''}
        </small>
      </span>
      <ChevronRight size={18} />
    </Link>
  );
}
function LessonRow({ node, done, detail = true }: { node: NodeCard; done?: boolean; detail?: boolean }) {
  return (
    <Link className="quick-item lesson-row" to={'/materi/' + node.id}>
      <span className={cx('quick-icon', node.theme)}>
        {done ? <Check size={20} /> : <BookOpen size={20} />}
      </span>
      <span>
        <strong>{node.title}</strong>
        {detail && (
          <small>
            <Clock3 size={13} /> {node.minutes} menit {node.sample && '· Materi contoh'}
          </small>
        )}
      </span>
      <ChevronRight size={18} />
    </Link>
  );
}
export function Dashboard() {
  const { catalog, profile, stats, config, loading, error } = useApp();
  const quizzes = useQuery<QuizCard[]>('/api/quizzes');
  const subjects = catalog.filter((n) => n.kind === 'subject');
  const lessons = catalog.filter((n) => n.kind === 'lesson');
  const active = stats?.progress.find((p) => !p.completed);
  const lesson =
    lessons.find((n) => n.id === active?.lessonId) ??
    lessons.find((n) => n.id === 'materi-fungsi') ??
    lessons[0];
  const chapter = catalog.find((n) => n.id === lesson?.parentId),
    subject = subjects.find((n) => n.id === chapter?.parentId);
  const name = profile?.name.split(' ')[0] ?? (config?.demo ? 'Nadia' : 'Pelajar');
  const completed = stats?.progress.filter((p) => p.completed).length ?? 0;
  const attempts = stats?.attempts.filter((a) => a.submittedAt) ?? [];
  const days = new Set(stats?.progress.map((p) => new Date(p.updatedAt).toDateString()) ?? []);
  const thisWeek = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + i);
    return days.has(d.toDateString());
  });
  const firstThird = lessons
    .filter((n) => n.id !== lesson?.id && !stats?.progress.some((p) => p.lessonId === n.id && p.completed))
    .slice(0, 3);
  const totalLessons = lessons.length;
  const percent = totalLessons ? Math.round((completed / totalLessons) * 100) : 0;
  return (
    <motion.div
      className="page dashboard"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
    >
      <div className="welcome">
        <div>
          <h1>
            Halo, {name}!{' '}
            <span className="wave" aria-hidden="true">
              👋
            </span>
          </h1>
          <p>Siap belajar sesuatu yang baru hari ini?</p>
        </div>
        <div className="level-pill">
          <GraduationCap size={18} />
          {config?.demo ? 'SMA / MA · Kelas XI' : 'Ruang Belajar'}
        </div>
      </div>
      <div className="hero">
        <img src="/hero-books.webp" alt="" className="hero-image" fetchPriority="high" />
        <div className="hero-copy">
          <h2>
            Belajar lebih paham,
            <br />
            bukan sekadar hafal.
          </h2>
          <p>Pelajari konsep, coba visualisasi interaktif, dan uji pemahamanmu dalam satu tempat.</p>
          <Button asChild variant="hero">
            <Link to={lesson ? '/materi/' + lesson.id : '/pelajaran'}>
              Mulai belajar <ArrowRight size={18} />
            </Link>
          </Button>
        </div>
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      {loading && !catalog.length ? (
        <Loading />
      ) : (
        <div className="dashboard-grid">
          <div className="dashboard-primary">
            <Section title="Lanjutkan belajar" text="Kembali ke materi terakhir atau mulai dari sini.">
              {lesson && subject ? (
                <Link className="continue-card" to={'/materi/' + lesson.id}>
                  <SubjectIcon subject={subject} />
                  <div className="continue-copy">
                    <small>
                      {subject.title} <span>·</span> {chapter?.title}
                    </small>
                    <h3>{lesson.title}</h3>
                    <div className="continue-meta">
                      <span>
                        <Clock3 size={14} /> {lesson.minutes} menit
                      </span>
                      {lesson.sample && <span className="sample-label">Materi contoh</span>}
                    </div>
                  </div>
                  <span className="circle-play">
                    <Play size={18} fill="currentColor" />
                  </span>
                </Link>
              ) : (
                <Empty title="Belum ada materi" description="Materi terbit akan muncul di sini." />
              )}
            </Section>
            <Section title="Mata pelajaran" text="Jelajahi materi sesuai minatmu." to="/pelajaran">
              {subjects.length ? (
                <div className="subject-grid">
                  {subjects.slice(0, 5).map((s) => {
                    const items = lessonsFor(catalog, s.id);
                    return (
                      <SubjectTile
                        key={s.id}
                        subject={s}
                        count={items.length}
                        done={
                          items.filter((n) => stats?.progress.some((p) => p.lessonId === n.id && p.completed))
                            .length
                        }
                      />
                    );
                  })}
                </div>
              ) : (
                <Empty
                  title="Belum ada mata pelajaran"
                  description="Mata pelajaran terbit akan muncul di sini."
                />
              )}
            </Section>
            <Section title="Rekomendasi materi" to="/pelajaran">
              {firstThird.length ? (
                <div className="panel rows">
                  {firstThird.map((n) => (
                    <LessonRow key={n.id} node={n} />
                  ))}
                </div>
              ) : (
                <Empty title="Belum ada rekomendasi" description="Materi baru akan muncul di sini." />
              )}
            </Section>
          </div>
          <div className="dashboard-aside">
            <Section title="Ringkasan belajar" to="/progres" link="Detail">
              <div className="panel summary-panel">
                <div className="summary-top">
                  <span className="quick-icon green">
                    <Target size={21} />
                  </span>
                  <div>
                    <strong>Progres materi</strong>
                    <small>
                      {completed} dari {totalLessons} materi selesai
                    </small>
                  </div>
                  <b>{percent}%</b>
                </div>
                <ProgressBar value={percent} />
                <div className="summary-divider" />
                <div className="summary-top">
                  <span className="quick-icon orange">
                    <Flame size={21} />
                  </span>
                  <div>
                    <strong>Aktivitas minggu ini</strong>
                    <small>{thisWeek.filter(Boolean).length} hari belajar</small>
                  </div>
                </div>
                <div className="week">
                  {weekdays.map((day, i) => (
                    <div key={day}>
                      <span>{day}</span>
                      <i className={thisWeek[i] ? 'done' : ''}>
                        {thisWeek[i] ? <Check size={14} /> : <span />}
                      </i>
                    </div>
                  ))}
                </div>
              </div>
            </Section>
            <Section title="Latihan tersedia" to="/kuis" link="Lihat kuis">
              {quizzes.value?.length ? (
                <div className="panel rows">
                  {quizzes.value.slice(0, 2).map((q) => (
                    <QuizRow key={q.id} q={q} />
                  ))}
                </div>
              ) : (
                <div className="panel sidebar-empty">
                  <CalendarDays size={19} />{' '}
                  {quizzes.loading ? 'Memuat latihan…' : 'Belum ada latihan terjadwal.'}
                </div>
              )}
            </Section>
            <Section title="Aktivitas terbaru" to="/progres" link="Riwayat">
              <div className="panel rows">
                {stats?.progress.length ? (
                  stats.progress.slice(0, 3).map((p) => {
                    const n = lessons.find((l) => l.id === p.lessonId);
                    return n ? <LessonRow key={n.id} node={n} done={p.completed} /> : null;
                  })
                ) : attempts.length ? (
                  attempts.slice(0, 2).map((a) => (
                    <Link key={a.id} className="quick-item" to={'/kuis/' + a.quizId + '?percobaan=' + a.id}>
                      <span className="quick-icon green">
                        <Trophy size={18} />
                      </span>
                      <span>
                        <strong>{a.title}</strong>
                        <small>Nilai {a.score}</small>
                      </span>
                    </Link>
                  ))
                ) : (
                  <div className="sidebar-empty">
                    <BookMarked size={19} /> Aktivitasmu akan muncul di sini.
                  </div>
                )}
              </div>
            </Section>
            {stats?.bookmarks.length ? (
              <Section title="Materi tersimpan" to="/tersimpan" link="Tersimpan">
                <div className="panel rows">
                  {lessons
                    .filter((n) => stats.bookmarks.includes(n.id))
                    .slice(0, 2)
                    .map((n) => (
                      <LessonRow key={n.id} node={n} />
                    ))}
                </div>
              </Section>
            ) : null}
          </div>
        </div>
      )}
    </motion.div>
  );
}
export function Subjects() {
  const { catalog, loading, error, stats } = useApp(),
    { id } = useParams();
  const [query, setQuery] = useState(''),
    [sem, setSem] = useState('');
  const allSubjects = catalog.filter((n) => n.kind === 'subject');
  const subject = allSubjects.find((s) => s.id === id);
  const semesters = catalog.filter((n) => n.kind === 'semester');
  const chapters = catalog.filter((n) => n.parentId === id && n.kind === 'chapter');
  const filtered = allSubjects.filter(
    (n) =>
      (!sem || n.parentId === sem) &&
      n.title.toLocaleLowerCase('id').includes(query.trim().toLocaleLowerCase('id')),
  );
  if (loading && !catalog.length) return <Loading />;
  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (id && !subject)
    return (
      <Empty
        title="Mata pelajaran tidak ditemukan"
        description="Kembali ke daftar mata pelajaran."
        action={
          <Link className="btn primary" to="/pelajaran">
            Mata Pelajaran
          </Link>
        }
      />
    );
  if (subject)
    return (
      <div className="page">
        <Link to="/pelajaran" className="back">
          <ArrowDownRight size={16} /> Semua mata pelajaran
        </Link>
        <div className="subject-banner">
          <SubjectIcon subject={subject} />
          <div>
            <h1>{subject.title}</h1>
            <p>{subject.description}</p>
          </div>
        </div>
        {chapters.map((chapter, i) => (
          <Section key={chapter.id} title={chapter.title} text={'Bab ' + (i + 1)}>
            <div className="panel rows">
              {catalog
                .filter((n) => n.parentId === chapter.id && n.kind === 'lesson')
                .map((n) => (
                  <LessonRow
                    key={n.id}
                    node={n}
                    done={stats?.progress.some((p) => p.lessonId === n.id && p.completed)}
                  />
                ))}
            </div>
          </Section>
        ))}
        {!chapters.length && (
          <Empty title="Belum ada bab" description="Bab yang diterbitkan akan ditampilkan di sini." />
        )}
      </div>
    );
  return (
    <div className="page">
      <h1>Mata Pelajaran</h1>
      <p className="page-intro">Pilih pelajaran, jelajahi bab, dan mulai belajar.</p>
      <div className="filters">
        <SearchField value={query} onChange={setQuery} placeholder="Cari mata pelajaran" />
        <select aria-label="Semester" value={sem} onChange={(e) => setSem(e.target.value)}>
          <option value="">Semua kelas dan semester</option>
          {semesters.map((s) => {
            const grade = catalog.find((n) => n.id === s.parentId),
              level = catalog.find((n) => n.id === grade?.parentId);
            return (
              <option key={s.id} value={s.id}>
                {level?.title} · {grade?.title} · {s.title}
              </option>
            );
          })}
        </select>
      </div>
      {filtered.length ? (
        <div className="subject-grid catalog-grid">
          {filtered.map((s) => {
            const lessons = lessonsFor(catalog, s.id);
            return (
              <SubjectTile
                key={s.id}
                subject={s}
                count={lessons.length}
                done={
                  lessons.filter((n) => stats?.progress.some((p) => p.lessonId === n.id && p.completed))
                    .length
                }
              />
            );
          })}
        </div>
      ) : (
        <Empty
          title="Mata pelajaran belum tersedia"
          description="Ubah kata kunci atau pilih semester lain."
        />
      )}
    </div>
  );
}
export function QuizList() {
  const { value, loading, error } = useQuery<QuizCard[]>('/api/quizzes');
  const [query, setQuery] = useState('');
  const filtered =
    value?.filter((q) =>
      (q.title + ' ' + q.description).toLocaleLowerCase('id').includes(query.toLocaleLowerCase('id').trim()),
    ) ?? [];
  return (
    <div className="page">
      <h1>Latihan & Kuis</h1>
      <p className="page-intro">Uji pemahamanmu lewat latihan dan simulasi ujian.</p>
      <div className="filters">
        <SearchField value={query} onChange={setQuery} placeholder="Cari kuis" />
      </div>
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox>{error}</ErrorBox>
      ) : filtered.length ? (
        <div className="quiz-grid">
          {filtered.map((q) => (
            <article className="panel quiz-tile" key={q.id}>
              <span className="quick-icon purple">
                <ClipboardList size={21} />
              </span>
              <h2>{q.title}</h2>
              <p>{q.description}</p>
              <div className="continue-meta">
                <span>
                  <BookOpen size={16} />
                  {q.count} soal
                </span>
                <span>
                  <Clock3 size={16} />
                  {q.duration} menit
                </span>
                {q.closesAt && (
                  <span>
                    <CalendarDays size={16} />
                    {displayDate(q.closesAt)}
                  </span>
                )}
              </div>
              <Link className="btn primary" to={'/kuis/' + q.id}>
                Buka kuis <ArrowRight size={17} />
              </Link>
            </article>
          ))}
        </div>
      ) : (
        <Empty
          title="Belum ada kuis"
          description="Ubah kata kunci atau lihat kembali setelah kuis diterbitkan."
        />
      )}
    </div>
  );
}
export function Saved() {
  const { catalog, stats } = useApp();
  const items = catalog.filter((n) => stats?.bookmarks.includes(n.id));
  return (
    <div className="page">
      <h1>Tersimpan</h1>
      <p className="page-intro">Buka kembali materi yang ingin kamu pelajari lagi.</p>
      {items.length ? (
        <div className="panel rows">
          {items.map((n) => (
            <LessonRow key={n.id} node={n} />
          ))}
        </div>
      ) : (
        <Empty
          title="Belum ada materi tersimpan"
          description="Gunakan tombol Simpan pada halaman materi."
          action={
            <Link className="btn secondary" to="/pelajaran">
              Jelajahi materi <ArrowRight size={17} />
            </Link>
          }
        />
      )}
    </div>
  );
}
export function ProgressPage() {
  const { catalog, stats } = useApp();
  const history = stats?.attempts.filter((a) => a.submittedAt) ?? [];
  const completed = stats?.progress.filter((p) => p.completed) ?? [];
  const mastery = useMemo(
    () =>
      catalog
        .filter((s) => s.kind === 'subject')
        .map((s) => {
          const lessons = lessonsFor(catalog, s.id);
          const chapters = new Set(
            catalog.filter((n) => n.kind === 'chapter' && n.parentId === s.id).map((n) => n.id),
          );
          const indicators = stats?.mastery?.filter((m) => chapters.has(m.chapterId)) ?? [];
          return {
            s,
            total: lessons.length,
            done: lessons.filter((n) => completed.some((p) => p.lessonId === n.id)).length,
            score: indicators.length
              ? Math.round(indicators.reduce((sum, m) => sum + m.score, 0) / indicators.length)
              : null,
          };
        }),
    [catalog, stats?.progress, stats?.mastery],
  );
  return (
    <div className="page">
      <h1>Progres Belajar</h1>
      <p className="page-intro">Pantau materi yang selesai, latihan, dan indikator yang perlu diulang.</p>
      <div className="progress-metrics">
        {[
          [BookOpen, 'Materi selesai', completed.length],
          [ClipboardList, 'Kuis selesai', history.length],
          [
            Trophy,
            'Rata-rata nilai',
            history.length
              ? Math.round(history.reduce((s, a) => s + (a.score ?? 0), 0) / history.length)
              : '—',
          ],
        ].map(([Icon, title, v]) => {
          const MetricIcon = Icon as typeof BookOpen;
          return (
            <div className="panel metric" key={String(title)}>
              <span className="quick-icon green">
                <MetricIcon size={20} />
              </span>
              <strong>{String(v)}</strong>
              <small>{String(title)}</small>
            </div>
          );
        })}
      </div>
      <Section title="Penyelesaian per mata pelajaran">
        <div className="panel rows">
          {mastery.map(({ s, total, done, score }) => (
            <div className="mastery-item" key={s.id}>
              <SubjectIcon subject={s} small />
              <div>
                <strong>{s.title}</strong>
                <ProgressBar value={total ? Math.round((done / total) * 100) : 0} />
              </div>
              <span>
                {done} / {total}
                {score !== null && <small> · Penguasaan {score}%</small>}
              </span>
            </div>
          ))}
        </div>
      </Section>
      <Section title="Riwayat kuis">
        {history.length ? (
          <div className="panel rows">
            {history.map((a) => (
              <Link key={a.id} className="quick-item" to={'/kuis/' + a.quizId + '?percobaan=' + a.id}>
                <span className="quick-icon purple">
                  <ClipboardList size={18} />
                </span>
                <span>
                  <strong>{a.title}</strong>
                  <small>
                    {displayDate(a.submittedAt!)} {a.weak.length ? '· Ulangi ' + a.weak.join(', ') : ''}
                  </small>
                </span>
                <b>{a.score}%</b>
                <ChevronRight size={17} />
              </Link>
            ))}
          </div>
        ) : (
          <Empty
            title="Belum ada kuis selesai"
            description="Hasil latihan dan simulasi akan tercatat di sini."
          />
        )}
      </Section>
      <Section title="Riwayat materi">
        {stats?.progress.length ? (
          <div className="panel rows">
            {stats.progress.map((p) => {
              const item = catalog.find((n) => n.id === p.lessonId);
              return item ? <LessonRow key={item.id} node={item} done={p.completed} /> : null;
            })}
          </div>
        ) : (
          <Empty
            title="Belum ada aktivitas materi"
            description="Tandai materi yang sudah dipelajari untuk mencatat progres."
          />
        )}
      </Section>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Bookmark, BookOpen, CheckCircle2, Clock3, List } from 'lucide-react';
import type { Content, Progress } from '../shared/model';
import { useApp } from './app-context';
import { api } from './api';
import { Blocks } from './blocks';
import { ErrorBox, Loading, useQuery } from './ui';
export default function Lesson() {
  const { id = '' } = useParams(),
    app = useApp();
  const { value, loading, error } = useQuery<Content>('/api/lessons/' + id);
  const lesson = value?.id === id ? value : null;
  const progress = app.stats?.progress.find((p) => p.lessonId === id);
  const saved = app.stats?.bookmarks.includes(id);
  const [pending, setPending] = useState(false),
    [done, setDone] = useState(false),
    [localSave, setSave] = useState<boolean | null>(null);
  const position = useRef(0),
    current = useRef(0);
  useEffect(() => {
    setDone(false);
    setSave(null);
    position.current = 0;
    current.current = 0;
  }, [id]);
  useEffect(() => {
    if (!app.profile || !lesson) return;
    let timer: ReturnType<typeof setTimeout>;
    const handle = () => {
      current.current = Math.round(window.scrollY);
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (Math.abs(current.current - position.current) < 150) return;
        position.current = current.current;
        api('/api/progress/' + id, 'PUT', { position: current.current, completed: false }).catch(() => {});
      }, 900);
    };
    window.addEventListener('scroll', handle, { passive: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('scroll', handle);
    };
  }, [app.profile?.id, lesson?.id, id]);
  const run = async (fn: () => Promise<void>) => {
    setPending(true);
    try {
      if (await app.requireLearner()) await fn();
    } catch (e) {
      app.toast((e as Error).message);
    } finally {
      setPending(false);
    }
  };
  if ((loading && !lesson) || (!value && !error)) return <Loading />;
  if (error || !lesson) return <ErrorBox>{error || 'Materi tidak ditemukan.'}</ErrorBox>;
  const chapter = app.catalog.find((n) => n.id === lesson.parentId);
  const subject = app.catalog.find((n) => n.id === chapter?.parentId);
  const chapterIds = new Set(
    app.catalog
      .filter((n) => n.kind === 'chapter' && n.parentId === subject?.id)
      .sort((a, b) => a.order - b.order)
      .map((n) => n.id),
  );
  const sibling = [...chapterIds].flatMap((ch) =>
    app.catalog.filter((n) => n.kind === 'lesson' && n.parentId === ch).sort((a, b) => a.order - b.order),
  );
  const index = sibling.findIndex((n) => n.id === id);
  const headings = lesson.blocks.filter((b) => b.type === 'heading');
  return (
    <div className="page lesson-page">
      <Link to={subject ? '/pelajaran/' + subject.id : '/pelajaran'} className="back">
        <ArrowLeft size={17} /> {subject?.title ?? 'Mata Pelajaran'}
      </Link>
      <div className="lesson-head">
        <div className="lesson-kicker">
          <BookOpen size={16} /> {chapter?.title ?? 'Materi'}
          {lesson.sample && <span className="sample-label">Materi contoh</span>}
        </div>
        <h1>{lesson.title}</h1>
        <p>{lesson.description}</p>
        <div className="actions">
          <span className="lesson-time">
            <Clock3 size={16} /> {lesson.minutes} menit
          </span>
          <button
            className="btn secondary"
            disabled={pending}
            aria-pressed={localSave ?? !!saved}
            onClick={() =>
              run(async () => {
                const next = !(localSave ?? saved);
                await api('/api/bookmarks/' + id, 'PUT', { saved: next });
                setSave(next);
                app.refresh();
                app.toast(next ? 'Materi disimpan.' : 'Materi dihapus dari simpanan.');
              })
            }
          >
            <Bookmark size={17} fill={(localSave ?? saved) ? 'currentColor' : 'none'} />{' '}
            {(localSave ?? saved) ? 'Tersimpan' : 'Simpan'}
          </button>
          {progress?.position && progress.position > 200 ? (
            <button className="btn secondary" onClick={() => window.scrollTo({ top: progress.position })}>
              Lanjutkan dari posisi terakhir
            </button>
          ) : null}
        </div>
      </div>
      <div className="lesson-layout">
        <article className="lesson-article">
          <Blocks
            items={lesson.blocks}
            onReview={(blockId) =>
              void run(async () => {
                await api('/api/cards/' + id + '/' + blockId, 'PUT');
                app.toast('Kartu belajar ditinjau.');
                app.refresh();
              })
            }
          />
          <div className="lesson-complete">
            <button
              className="btn primary"
              disabled={pending || done || progress?.completed}
              onClick={() =>
                run(async () => {
                  await api<Progress>('/api/progress/' + id, 'PUT', {
                    position: Math.round(window.scrollY),
                    completed: true,
                  });
                  setDone(true);
                  app.refresh();
                  app.toast('Progres belajar tersimpan.');
                })
              }
            >
              <CheckCircle2 size={19} /> {done || progress?.completed ? 'Materi selesai' : 'Tandai selesai'}
            </button>
            <div className="actions">
              {sibling[index - 1] && (
                <Link className="btn secondary" to={'/materi/' + sibling[index - 1].id}>
                  <ArrowLeft size={17} /> Sebelumnya
                </Link>
              )}
              {sibling[index + 1] && (
                <Link className="btn secondary" to={'/materi/' + sibling[index + 1].id}>
                  Berikutnya <ArrowRight size={17} />
                </Link>
              )}
            </div>
          </div>
        </article>
        {headings.length > 0 && (
          <nav className="panel toc" aria-label="Daftar isi">
            <strong>
              <List size={18} /> Daftar isi
            </strong>
            {headings.map((b) => (
              <a href={'#blok-' + b.id} key={b.id}>
                {b.props.text ?? b.props.title}
              </a>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  BookOpen,
  ClipboardList,
  Database,
  FileText,
  FolderOpen,
  LayoutDashboard,
  Library,
  TriangleAlert,
  Users,
} from 'lucide-react';
import { useApp } from './app-context';
import { api } from './api';
import { Empty, ErrorBox, Loading, useQuery } from './ui';
import { Contents } from './admin-content';
import { Questions, Quizzes } from './admin-assessments';
import { Imports, MediaLibrary } from './admin-tools';
import type { DashboardData } from './admin-types';
import { block } from '../shared/model';

const nav = [
  ['/admin', 'Ikhtisar', LayoutDashboard],
  ['/admin/konten', 'Konten', BookOpen],
  ['/admin/soal', 'Bank Soal', Library],
  ['/admin/kuis', 'Kuis', ClipboardList],
  ['/admin/media', 'Media', FolderOpen],
  ['/admin/impor', 'Impor & Ekspor', Database],
] as const;
function Overview({ data, changed }: { data: DashboardData; changed: () => void }) {
  const [error, setError] = useState('');
  const invalid = data.content.filter(
    (n) => n.kind === 'lesson' && (!n.blocks.length || n.blocks.some((v) => !block.safeParse(v).success)),
  );
  const stat = [
    [BookOpen, 'Mata pelajaran', data.content.filter((n) => n.kind === 'subject').length],
    [Library, 'Bab', data.content.filter((n) => n.kind === 'chapter').length],
    [FileText, 'Materi', data.content.filter((n) => n.kind === 'lesson').length],
    [ClipboardList, 'Soal', data.questions.length],
    [Users, 'Pengguna', data.userCount],
    [Activity, 'Konten terbit', data.content.filter((n) => n.state === 'published').length],
    [FileText, 'Draf', data.content.filter((n) => n.state === 'draft').length],
    [TriangleAlert, 'Validasi materi', invalid.length],
  ] as const;
  const pending = data.content.filter((n) => n.publishRequested);
  return (
    <>
      <div className="admin-heading">
        <div>
          <h1>Ikhtisar CMS</h1>
          <p>Kelola kurikulum dan tinjau perubahan BelajarNyok.</p>
        </div>
        {!data.content.length && (
          <button
            className="btn secondary"
            onClick={async () => {
              try {
                await api('/api/admin/seed', 'POST');
                changed();
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            Muat materi contoh
          </button>
        )}
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="admin-metrics">
        {stat.map(([Icon, label, value]) => (
          <div className="panel metric" key={label}>
            <span className="quick-icon green">
              <Icon size={20} />
            </span>
            <strong>{value}</strong>
            <small>{label}</small>
          </div>
        ))}
      </div>
      {pending.length > 0 && (
        <section className="section">
          <h2>Menunggu tinjauan</h2>
          <div className="panel rows">
            {pending.map((n) => (
              <Link to="/admin/konten" className="quick-item" key={n.id}>
                <strong>{n.title}</strong>
                <span className="sample-label">Perlu ditinjau</span>
              </Link>
            ))}
          </div>
        </section>
      )}
      {invalid.length > 0 && (
        <section className="section">
          <h2>Masalah validasi</h2>
          <div className="panel rows">
            {invalid.map((n) => (
              <Link to="/admin/konten" className="quick-item" key={n.id}>
                <span className="quick-icon orange">
                  <TriangleAlert size={18} />
                </span>
                <span>
                  <strong>{n.title}</strong>
                  <small>Blok kosong atau memiliki properti yang belum lengkap.</small>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
      <section className="section">
        <h2>Aktivitas terbaru</h2>
        {data.activity.length ? (
          <div className="panel rows">
            {data.activity.map((a) => (
              <div className="quick-item" key={a.id}>
                <span className={a.source === 'ai' ? 'quick-icon purple' : 'quick-icon green'}>
                  <Activity size={18} />
                </span>
                <span>
                  <strong>{a.action}</strong>
                  <small>
                    {new Date(a.at).toLocaleString('id-ID')} ·{' '}
                    {a.source === 'ai' ? 'Agen AI' : 'Administrator atau editor'}
                  </small>
                </span>
              </div>
            ))}
          </div>
        ) : (
          <Empty title="Belum ada aktivitas CMS" description="Perubahan akan dicatat saat konten dikelola." />
        )}
      </section>
    </>
  );
}
export default function Admin() {
  const app = useApp(),
    loc = useLocation(),
    [epoch, setEpoch] = useState(0);
  const allowed = app.profile?.role === 'admin' || app.profile?.role === 'editor';
  const query = useQuery<DashboardData>(allowed ? '/api/admin/dashboard' : null, epoch);
  const changed = () => {
    setEpoch((v) => v + 1);
    app.refresh();
  };
  if (app.loading && !app.profile) return <Loading />;
  if (!allowed)
    return (
      <main className="auth-page">
        <div className="auth-card">
          <img src="/icon.svg" width="40" height="40" alt="" />
          <h1>Admin BelajarNyok</h1>
          <p>Masuk dengan akun administrator atau editor untuk mengelola konten.</p>
          <div className="actions">
            <Link className="btn secondary" to="/">
              Beranda
            </Link>
            <Link className="btn primary" to={'/masuk?next=' + encodeURIComponent(loc.pathname)}>
              {app.profile ? 'Ganti akun' : 'Masuk'}
            </Link>
          </div>
        </div>
      </main>
    );
  const data = query.value,
    props = data ? { data, changed, notify: app.toast } : null;
  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <Link to="/admin" className="brand">
          <img src="/icon.svg" width="38" height="38" alt="" />
          <span>
            Belajar<span>Nyok</span>
            <small>ADMIN CMS</small>
          </span>
        </Link>
        <nav aria-label="Navigasi admin">
          {nav.map(([to, label, Icon]) => (
            <NavLink to={to} end={to === '/admin'} key={to}>
              <Icon size={19} />
              {label}
            </NavLink>
          ))}
        </nav>
        <Link className="back" to="/">
          <ArrowLeft size={17} /> Ruang siswa
        </Link>
      </aside>
      <main className="admin-main">
        {query.error && <ErrorBox>{query.error}</ErrorBox>}
        {!props ? (
          <Loading />
        ) : (
          <Routes>
            <Route index element={<Overview {...props} />} />
            <Route path="konten" element={<Contents {...props} />} />
            <Route path="soal" element={<Questions {...props} />} />
            <Route path="kuis" element={<Quizzes {...props} />} />
            <Route path="media" element={<MediaLibrary {...props} />} />
            <Route path="impor" element={<Imports {...props} />} />
            <Route
              path="*"
              element={<Empty title="Halaman tidak tersedia" description="Pilih menu CMS." />}
            />
          </Routes>
        )}
      </main>
    </div>
  );
}

import { useEffect, useRef, useState, lazy, Suspense } from 'react';
import type { FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BrowserRouter,
  Link,
  NavLink,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bookmark,
  ChartNoAxesColumnIncreasing,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  House,
  LayoutGrid,
  LogIn,
  Menu,
  Moon,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { api, getConfig, signIn, signOut, supabase } from './api';
import type { Config, NodeCard, QuizCard, Stats } from './api';
import type { Profile } from '../shared/model';
import { AppContext, useApp } from './app-context';
import { cx, Empty, ErrorBox, Loading, useQuery } from './ui';
import { Dashboard, Subjects, Saved, ProgressPage, QuizList } from './student';
import './styles.css';
import { Button } from './components/ui/button';

const Lesson = lazy(() => import('./lesson'));
const Quiz = lazy(() => import('./quiz'));
const Admin = lazy(() => import('./admin'));
const links = [
  ['/', 'Beranda', House],
  ['/pelajaran', 'Mata Pelajaran', LayoutGrid],
  ['/kuis', 'Latihan & Kuis', ClipboardList],
  ['/progres', 'Progres Belajar', ChartNoAxesColumnIncreasing],
  ['/tersimpan', 'Tersimpan', Bookmark],
] as const;
const pages: Record<string, string> = {
  '': 'Beranda',
  pelajaran: 'Mata Pelajaran',
  materi: 'Materi',
  kuis: 'Latihan & Kuis',
  progres: 'Progres Belajar',
  tersimpan: 'Tersimpan',
  profil: 'Pengaturan',
};
function Brand() {
  return (
    <Link to="/" className="brand" aria-label="BelajarNyok, beranda">
      <img src="/icon.svg" width="38" height="38" alt="" />
      <span>
        Belajar<span>Nyok</span>
        <small>RUANG BELAJAR</small>
      </span>
    </Link>
  );
}
function Shell() {
  const app = useApp(),
    loc = useLocation(),
    nav = useNavigate();
  const [menu, setMenu] = useState(false),
    [userMenu, setUserMenu] = useState(false),
    [search, setSearch] = useState(false),
    [term, setTerm] = useState('');
  const searchDialog = useRef<HTMLDivElement>(null);
  const query = term.toLocaleLowerCase('id').trim();
  const searchQuizzes = useQuery<QuizCard[]>(search ? '/api/quizzes' : null);
  const potential = [
    ...app.catalog
      .filter((n) => ['lesson', 'subject'].includes(n.kind))
      .map((n) => ({
        title: n.title,
        description: n.description,
        to: (n.kind === 'lesson' ? '/materi/' : '/pelajaran/') + n.id,
      })),
    ...(searchQuizzes.value ?? []).map((q) => ({
      title: q.title,
      description: q.description,
      to: '/kuis/' + q.id,
    })),
  ];
  const results = query
    ? potential
        .filter((n) => (n.title + ' ' + n.description).toLocaleLowerCase('id').includes(query))
        .slice(0, 8)
    : [];
  useEffect(() => {
    setMenu(false);
    setUserMenu(false);
    setSearch(false);
    setTerm('');
    window.scrollTo(0, 0);
  }, [loc.pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearch(true);
      }
      if (e.key === 'Escape') {
        setMenu(false);
        setSearch(false);
        setUserMenu(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (!search) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = searchDialog.current;
    dialog?.querySelector('input')?.focus();
    function trap(event: KeyboardEvent) {
      if (event.key !== 'Tab' || !dialog) return;
      const elements = [...dialog.querySelectorAll<HTMLElement>('input, button, a[href]')];
      const target = event.shiftKey ? elements.at(-1) : elements[0];
      const boundary = event.shiftKey ? elements[0] : elements.at(-1);
      if (document.activeElement === boundary && target) {
        event.preventDefault();
        target.focus();
      }
    }
    document.addEventListener('keydown', trap);
    return () => {
      document.removeEventListener('keydown', trap);
      previous?.focus();
    };
  }, [search]);
  const display = app.profile?.name ?? (app.config?.demo ? 'Nadia' : 'Pelajar');
  const initials = display.slice(0, 1).toUpperCase();
  const first = loc.pathname.split('/')[1];
  async function exit() {
    try {
      await signOut();
      app.setProfile(null);
      app.refresh();
      nav('/');
    } catch (e) {
      app.toast((e as Error).message);
    }
  }
  return (
    <div className="shell">
      <a href="#main" className="skip-link">
        Lewati ke konten
      </a>
      {menu && <button className="mobile-shade" aria-label="Tutup menu" onClick={() => setMenu(false)} />}
      <aside className={cx('sidebar', menu && 'open')}>
        <Brand />
        <div className="nav-label">BELAJAR</div>
        <nav aria-label="Navigasi utama">
          {links.map(([to, label, Icon]) => (
            <NavLink to={to} end={to === '/'} key={to}>
              <Icon size={19} strokeWidth={1.85} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="nav-label">PREFERENSI</div>
          <NavLink to="/profil">
            <Settings size={19} />
            Pengaturan
          </NavLink>
          {app.profile && app.profile.role !== 'student' && (
            <Link to="/admin">
              <BookOpen size={19} />
              Admin CMS
            </Link>
          )}
          <button className="side-profile" onClick={() => nav('/profil')}>
            <span className="avatar purple">{initials}</span>
            <span>
              <strong>{display}</strong>
              <small>
                {app.profile?.role === 'admin'
                  ? 'Administrator'
                  : app.config?.demo
                    ? 'Siswa · SMA / MA'
                    : 'Ruang belajar saya'}
              </small>
            </span>
            <ChevronRight size={16} />
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="header-path">
            <button aria-label="Buka menu" className="icon-btn mobile-toggle" onClick={() => setMenu(true)}>
              <Menu size={23} />
            </button>
            <span>{pages[first] ?? 'Ruang Belajar'}</span>
          </div>
          <div className="header-actions">
            <button
              className="header-search"
              aria-label="Cari materi atau kuis"
              onClick={() => setSearch(true)}
            >
              <Search size={17} /> <span>Cari materi atau kuis</span>
              <kbd>Ctrl K</kbd>
            </button>
            <button
              className="icon-btn theme-toggle"
              aria-label="Ganti tema"
              onClick={() => app.setTheme(app.theme === 'dark' ? 'light' : 'dark')}
            >
              {app.theme === 'dark' ? <Sun size={20} /> : <Moon size={19} />}
            </button>
            <div className="account-wrap">
              <button
                aria-label="Menu akun"
                className="account-btn"
                onClick={() => setUserMenu(!userMenu)}
                aria-expanded={userMenu}
              >
                <span className="avatar purple">{initials}</span>
                <ChevronDown size={14} />
              </button>
              {userMenu && (
                <div className="account-menu">
                  <Link to="/profil">
                    <Settings size={16} /> Pengaturan
                  </Link>
                  {app.profile?.role === 'admin' && (
                    <Link to="/admin">
                      <BookOpen size={16} /> Admin CMS
                    </Link>
                  )}
                  {app.profile ? (
                    <button onClick={exit}>
                      <LogIn size={16} /> Keluar
                    </button>
                  ) : (
                    <Link to="/masuk">
                      <LogIn size={16} /> Masuk / daftar
                    </Link>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>
        <main id="main" className="main" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
      {search && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSearch(false);
          }}
        >
          <div
            ref={searchDialog}
            className="search-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Cari materi"
          >
            <div>
              <Search size={21} />
              <input
                placeholder="Cari judul materi…"
                aria-label="Cari judul materi"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
              />
              <button className="icon-btn" aria-label="Tutup pencarian" onClick={() => setSearch(false)}>
                <X size={21} />
              </button>
            </div>
            {query &&
              (results.length ? (
                results.map((n) => (
                  <Link key={n.to} to={n.to}>
                    {n.title}
                    <ArrowRight size={16} />
                  </Link>
                ))
              ) : (
                <p>Belum ada hasil untuk “{term}”.</p>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
function Auth() {
  const app = useApp(),
    nav = useNavigate(),
    [params] = useSearchParams();
  const [mode, setMode] = useState<'login' | 'register'>('login'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const next = params.get('next') ?? '/';
  const target = /^\/(?![\/\\])/.test(next) ? next : '/';
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    const data = new FormData(e.currentTarget);
    try {
      const profile = await signIn(
        mode,
        {
          email: String(data.get('email')),
          password: String(data.get('password')),
          ...(mode === 'register' ? { name: String(data.get('name')) } : {}),
        },
        target,
      );
      if (profile) {
        app.setProfile(profile);
        app.refresh();
        nav(target);
      } else setNotice('Cek emailmu untuk mengonfirmasi akun.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-page">
      <Brand />
      <div className="auth-card">
        <Link to="/" className="back">
          <ArrowLeft size={17} /> Kembali ke beranda
        </Link>
        <h1>{mode === 'login' ? 'Masuk ke BelajarNyok' : 'Daftar BelajarNyok'}</h1>
        <p>Simpan progres dan lanjutkan belajar kapan saja.</p>
        {error && <ErrorBox>{error}</ErrorBox>}
        {notice && <p role="status">{notice}</p>}
        {!app.config?.demo && app.config && (
          <button
            className="btn secondary full"
            onClick={() => signIn('google', undefined, target).catch((e) => setError(e.message))}
          >
            Masuk dengan Google
          </button>
        )}
        <form className="form-stack" onSubmit={submit}>
          {mode === 'register' && (
            <label>
              Nama
              <input name="name" autoComplete="name" required minLength={2} />
            </label>
          )}
          <label>
            Email
            <input type="email" name="email" autoComplete="email" required />
          </label>
          <label>
            Kata sandi
            <input
              type="password"
              name="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
              minLength={8}
            />
          </label>
          <Button size="full" disabled={busy}>
            {busy ? 'Memproses…' : mode === 'login' ? 'Masuk' : 'Daftar'}
          </Button>
        </form>
        <p>
          {mode === 'login' ? 'Belum punya akun?' : 'Sudah punya akun?'}{' '}
          <button
            className="text-btn"
            onClick={() => {
              setMode(mode === 'login' ? 'register' : 'login');
              setError('');
            }}
          >
            {mode === 'login' ? 'Daftar' : 'Masuk'}
          </button>
        </p>
      </div>
    </main>
  );
}
function SettingsPage() {
  const app = useApp();
  const [name, setName] = useState(app.profile?.name ?? ''),
    [error, setError] = useState('');
  useEffect(() => setName(app.profile?.name ?? ''), [app.profile?.id, app.profile?.name]);
  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      app.setProfile(await api<Profile>('/api/profile', 'PATCH', { name, theme: app.theme }));
      app.toast('Profil tersimpan.');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className="page">
      <h1>Pengaturan</h1>
      <p className="page-intro">Kelola profil dan tampilan ruang belajarmu.</p>
      <section className="panel settings-panel">
        <h2>Profil</h2>
        {app.profile ? (
          <form className="form-stack" onSubmit={save}>
            {error && <ErrorBox>{error}</ErrorBox>}
            <label>
              Nama
              <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
            </label>
            <label>
              Email
              <input value={app.profile.email || 'Akun demo'} readOnly />
            </label>
            <button className="btn primary">Simpan profil</button>
          </form>
        ) : (
          <Link to="/masuk" className="btn primary">
            Masuk atau daftar <ArrowRight size={17} />
          </Link>
        )}
      </section>
      <section className="panel settings-panel">
        <h2>Tema</h2>
        <div className="segmented">
          {(['light', 'dark', 'system'] as const).map((v, i) => (
            <button
              key={v}
              aria-pressed={app.theme === v}
              className={app.theme === v ? 'selected' : ''}
              onClick={() => app.setTheme(v)}
            >
              {['Terang', 'Gelap', 'Ikuti perangkat'][i]}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
function Consent() {
  const app = useApp(),
    [params] = useSearchParams();
  const id = params.get('permintaan') ?? '';
  const [value, setValue] = useState<{ name: string; scope: string; redirect: string } | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    if (app.profile)
      api<typeof value>('/oauth/consent?id=' + encodeURIComponent(id))
        .then(setValue)
        .catch((e) => setError(e.message));
  }, [id, app.profile]);
  async function choose(allow: boolean) {
    try {
      const v = await api<{ redirect: string }>('/oauth/consent', 'POST', { id, allow });
      location.assign(v.redirect);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const labels: Record<string, string> = {
    'content:read': 'Membaca konten dan konfigurasi pembelajaran',
    'content:write': 'Membuat dan menyunting draf',
    'content:publish': 'Menerbitkan materi dengan persetujuan admin',
    'analytics:read': 'Membaca data progres pribadi siswa',
  };
  return (
    <main className="auth-page">
      <Brand />
      <section className="auth-card">
        <h1>Hubungkan BelajarNyok</h1>
        {error && <ErrorBox>{error}</ErrorBox>}
        {!app.profile ? (
          <Link
            className="btn primary"
            to={'/masuk?next=' + encodeURIComponent('/integrasi?permintaan=' + id)}
          >
            Masuk untuk meninjau
          </Link>
        ) : value ? (
          <>
            <p>
              {value.name} ({value.redirect}) meminta izin berikut.
            </p>
            <ul>
              {value.scope.split(' ').map((s) => (
                <li key={s}>{labels[s] ?? s}</li>
              ))}
            </ul>
            <div className="actions">
              <button className="btn secondary" onClick={() => choose(false)}>
                Tolak
              </button>
              <button className="btn primary" onClick={() => choose(true)}>
                Izinkan
              </button>
            </div>
          </>
        ) : (
          !error && <Loading />
        )}
      </section>
    </main>
  );
}
function App() {
  const nav = useNavigate(),
    loc = useLocation();
  const [profile, setProfile] = useState<Profile | null>(null),
    [catalog, setCatalog] = useState<NodeCard[]>([]),
    [stats, setStats] = useState<Stats | null>(null),
    [config, setConfig] = useState<Config | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [epoch, setEpoch] = useState(0),
    [theme, setThemeState] = useState<AppTheme>(
      () => (localStorage.getItem('bny-theme') as AppTheme) || 'system',
    ),
    [message, setMessage] = useState('');
  const pending = useRef<Promise<Profile | null> | null>(null);
  function refresh() {
    setEpoch((v) => v + 1);
  }
  function setTheme(value: AppTheme) {
    setThemeState(value);
    localStorage.setItem('bny-theme', value);
  }
  async function requireLearner() {
    if (profile) return profile;
    if (!config?.demo) {
      nav('/masuk?next=' + encodeURIComponent(loc.pathname + loc.search));
      return null;
    }
    pending.current ??= signIn('guest')
      .then((p) => {
        setProfile(p);
        return p;
      })
      .finally(() => {
        pending.current = null;
      });
    return pending.current;
  }
  useEffect(() => {
    let active = true;
    getConfig()
      .then(async (c) => {
        if (!active) return;
        setConfig(c);
        if (!c.demo) await supabase(c);
        const [p, nodes] = await Promise.all([
          api<Profile | null>('/api/me'),
          api<NodeCard[]>('/api/catalog'),
        ]);
        if (!active) return;
        setProfile(p);
        if (p && !localStorage.getItem('bny-theme')) setThemeState(p.theme);
        setCatalog(nodes);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [epoch]);
  useEffect(() => {
    let active = true;
    if (!profile) {
      setStats(null);
      return;
    }
    api<Stats>('/api/stats')
      .then((v) => {
        if (active) setStats(v);
      })
      .catch((e) => {
        if (active) setMessage(e.message);
      });
    return () => {
      active = false;
    };
  }, [profile?.id, epoch]);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      document.documentElement.dataset.theme =
        theme === 'dark' || (theme === 'system' && media.matches) ? 'dark' : 'light';
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(''), 3500);
    return () => clearTimeout(t);
  }, [message]);
  return (
    <MotionConfig reducedMotion="user">
      <AppContext.Provider
        value={{
          profile,
          catalog,
          stats,
          config,
          loading,
          error,
          refresh,
          setProfile,
          requireLearner,
          theme,
          setTheme,
          toast: setMessage,
        }}
      >
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/masuk" element={<Auth />} />
            <Route path="/integrasi" element={<Consent />} />
            <Route path="/admin/*" element={<Admin />} />
            <Route element={<Shell />}>
              <Route index element={<Dashboard />} />
              <Route path="/pelajaran/:id?" element={<Subjects />} />
              <Route path="/materi/:id" element={<Lesson />} />
              <Route path="/kuis" element={<QuizList />} />
              <Route path="/kuis/:id" element={<Quiz />} />
              <Route path="/progres" element={<ProgressPage />} />
              <Route path="/tersimpan" element={<Saved />} />
              <Route path="/profil" element={<SettingsPage />} />
              <Route
                path="*"
                element={
                  <Empty
                    title="Halaman tidak ditemukan"
                    description="Periksa alamat atau kembali ke beranda."
                    action={
                      <Link to="/" className="btn primary">
                        Ke beranda
                      </Link>
                    }
                  />
                }
              />
            </Route>
          </Routes>
        </Suspense>
        {message && (
          <div className="toast" role="status">
            {message}
            <button className="icon-btn" aria-label="Tutup pemberitahuan" onClick={() => setMessage('')}>
              <X size={17} />
            </button>
          </div>
        )}
      </AppContext.Provider>
    </MotionConfig>
  );
}
type AppTheme = 'light' | 'dark' | 'system';
createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);

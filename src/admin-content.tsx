import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  GripVertical,
  History,
  Plus,
  Redo2,
  Save,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { Block, Content, NodeInput, Revision } from '../shared/model';
import {
  blockLabels,
  blockTypes,
  componentKeys,
  draftBlock,
  nodeKinds,
  nodeInput,
  uid,
} from '../shared/model';
import { api } from './api';
import { Blocks } from './blocks';
import { cx, Empty, ErrorBox, Loading, SearchField, useQuery } from './ui';
import { kindNames, stateNames } from './admin-types';
import type { DashboardData } from './admin-types';
const RichEditor = lazy(() => import('./admin-editor'));
const blank = (kind: Content['kind'] = 'lesson', parentId: string | null = null): NodeInput => ({
  kind,
  parentId,
  title: '',
  description: '',
  order: 0,
  theme: 'purple',
  sample: false,
  minutes: 10,
  blocks: [],
});
function inputFor(n: Content): NodeInput {
  const { id, state, updatedAt, by, source, publishRequested, rev, ...input } = n;
  return input;
}
type PageProps = { data: DashboardData; changed: () => void; notify: (s: string) => void };
function initialBlock(type: Block['type'], order: number): Block {
  const seed = draftBlock(type, order);
  const props: Block['props'] = ['diagram', 'simulation', 'concept_map', 'timeline'].includes(type)
    ? {
        config: {
          type: type === 'timeline' ? 'timeline' : type === 'concept_map' ? 'concept_map' : 'function',
          version: 1,
          label: 'Visualisasi interaktif',
          initial: 1,
        },
      }
    : type === 'table'
      ? {
          rows: [
            ['Kolom 1', 'Kolom 2'],
            ['', ''],
          ],
        }
      : type === 'chart'
        ? { points: [{ name: 'A', value: 1 }] }
        : type === 'divider'
          ? {}
          : seed.props;
  return { ...seed, props };
}
function JsonField({ name, value, apply }: { name: string; value: unknown; apply: (v: unknown) => void }) {
  const [text, setText] = useState(JSON.stringify(value ?? null, null, 2)),
    [error, setError] = useState('');
  useEffect(() => {
    setText(JSON.stringify(value ?? null, null, 2));
    setError('');
  }, [JSON.stringify(value)]);
  return (
    <label>
      {name}
      <textarea
        className="code-input"
        value={text}
        rows={6}
        onChange={(e) => {
          setText(e.target.value);
          try {
            const parsed = JSON.parse(e.target.value);
            apply(parsed);
            setError('');
          } catch {
            setError('JSON belum valid.');
          }
        }}
      />
      {error && <small className="invalid">{error}</small>}
    </label>
  );
}
function BlockFields({
  block,
  update,
  data,
}: {
  block: Block;
  update: (p: Block['props']) => void;
  data: DashboardData;
}) {
  const { type, props } = block;
  if (type === 'divider') return null;
  const media = ['image', 'audio', 'video', 'attachment', 'source'].includes(type),
    structured = ['chart', 'table', 'diagram', 'simulation', 'concept_map', 'timeline'].includes(type);
  return (
    <div className="form-stack">
      {!['heading', 'paragraph', 'markdown', 'rich_text', 'equation'].includes(type) && (
        <label>
          Judul blok
          <input
            value={props.title ?? ''}
            onChange={(e) => update({ ...props, title: e.target.value || undefined })}
          />
        </label>
      )}
      {type === 'rich_text' ? (
        <Suspense fallback={<Loading />}>
          <RichEditor value={props.text ?? ''} onChange={(text) => update({ ...props, text })} />
        </Suspense>
      ) : (
        !media &&
        !structured &&
        type !== 'quiz' && (
          <label>
            {type === 'equation' ? 'Rumus LaTeX' : type === 'flashcard' ? 'Pertanyaan' : 'Isi blok'}
            <textarea
              value={props.text ?? ''}
              rows={type === 'heading' || type === 'equation' ? 1 : 3}
              onChange={(e) => update({ ...props, text: e.target.value })}
            />
          </label>
        )
      )}
      {type === 'flashcard' && (
        <label>
          Jawaban
          <input value={props.answer ?? ''} onChange={(e) => update({ ...props, answer: e.target.value })} />
        </label>
      )}
      {media && (
        <>
          <label>
            URL media
            <input
              type="text"
              placeholder="https:// atau /api/media/…"
              value={props.url ?? ''}
              onChange={(e) => update({ ...props, url: e.target.value })}
            />
          </label>
          {data.media.length > 0 && (
            <label>
              Gunakan media yang tersedia
              <select
                value={data.media.some((m) => m.url === props.url) ? props.url : ''}
                onChange={(e) => {
                  const item = data.media.find((m) => m.url === e.target.value);
                  if (item) update({ ...props, url: item.url, alt: item.alt });
                }}
              >
                <option value="">Pilih media</option>
                {data.media.map((m) => (
                  <option value={m.url} key={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {type === 'image' && (
            <label>
              Teks alternatif
              <input value={props.alt ?? ''} onChange={(e) => update({ ...props, alt: e.target.value })} />
            </label>
          )}
        </>
      )}
      {type === 'quiz' && (
        <label>
          Kuis
          <select value={props.quizId ?? ''} onChange={(e) => update({ ...props, quizId: e.target.value })}>
            <option value="">Pilih kuis</option>
            {data.quizzes.map((q) => (
              <option key={q.id} value={q.id}>
                {q.title} · {stateNames[q.state]}
              </option>
            ))}
          </select>
        </label>
      )}
      {type === 'table' && (
        <JsonField
          name="Baris tabel (JSON)"
          value={props.rows}
          apply={(value) => update({ ...props, rows: value as Block['props']['rows'] })}
        />
      )}
      {type === 'chart' && (
        <JsonField
          name="Data bagan (JSON)"
          value={props.points}
          apply={(value) => update({ ...props, points: value as Block['props']['points'] })}
        />
      )}
      {props.config && (
        <>
          <label>
            Komponen
            <select
              value={props.config.type}
              onChange={(e) =>
                update({
                  ...props,
                  config: { ...props.config!, type: e.target.value as (typeof componentKeys)[number] },
                })
              }
            >
              {componentKeys.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
          </label>
          <JsonField
            name="Konfigurasi versi 1 (JSON)"
            value={props.config}
            apply={(value) => update({ ...props, config: value as Block['props']['config'] })}
          />
        </>
      )}
    </div>
  );
}
export function Contents({
  data,
  changed,
  notify,
}: {
  data: DashboardData;
  changed: () => void;
  notify: (s: string) => void;
}) {
  const [selection, setSelection] = useState<string | null>(null),
    [query, setQuery] = useState(''),
    [filter, setFilter] = useState(''),
    [kind, setKind] = useState(''),
    [checked, setChecked] = useState<string[]>([]),
    [error, setError] = useState('');
  const [draft, setDraft] = useState<NodeInput>(blank()),
    [rev, setRev] = useState<number | undefined>(),
    [dirty, setDirty] = useState(false),
    [status, setStatus] = useState(''),
    [view, setView] = useState<'editor' | 'preview' | 'history'>('editor'),
    [slash, setSlash] = useState(false),
    [drag, setDrag] = useState<number | null>(null);
  const [past, setPast] = useState<NodeInput[]>([]),
    [future, setFuture] = useState<NodeInput[]>([]);
  const flight = useRef(false);
  const catalogDrag = useRef<string | null>(null);
  const latestDraft = useRef(draft);
  const latestSelection = useRef(selection);
  latestDraft.current = draft;
  latestSelection.current = selection;
  const active = data.content.find((n) => n.id === selection);
  const pending = selection === 'new';
  const versions = useQuery<Revision[]>(
    view === 'history' && active ? '/api/admin/content/' + active.id + '/revisions' : null,
    data.activity.length,
  );
  const parentKind = nodeKinds[nodeKinds.indexOf(draft.kind) - 1];
  const parents = data.content.filter((n) => n.kind === parentKind);
  const list = data.content.filter(
    (n) =>
      (!filter || n.state === filter) &&
      (!kind || n.kind === kind) &&
      n.title.toLocaleLowerCase('id').includes(query.trim().toLocaleLowerCase('id')),
  );
  function open(node?: Content) {
    setSelection(node?.id ?? 'new');
    setDraft(
      node ? inputFor(node) : blank('lesson', data.content.find((n) => n.kind === 'chapter')?.id ?? null),
    );
    setRev(node?.rev);
    setDirty(false);
    setView('editor');
    setPast([]);
    setFuture([]);
    setError('');
    setStatus('');
    setSlash(false);
  }
  function edit(next: NodeInput) {
    setPast((p) => [...p.slice(-40), draft]);
    setFuture([]);
    setDraft(next);
    setDirty(true);
    setStatus('');
  }
  function move(index: number, dest: number) {
    if (dest < 0 || dest >= draft.blocks.length || dest === index) return;
    const blocks = [...draft.blocks];
    const [b] = blocks.splice(index, 1);
    blocks.splice(dest, 0, b);
    edit({ ...draft, blocks: blocks.map((v, i) => ({ ...v, order: i })) });
  }
  async function save(auto = false) {
    if (flight.current || !selection) return;
    const parsed = nodeInput.safeParse(draft);
    if (!parsed.success) {
      if (!auto) setError(parsed.error.issues.map((e) => e.path.join('.') + ' ' + e.message).join(' · '));
      return;
    }
    flight.current = true;
    setStatus('Menyimpan…');
    setError('');
    try {
      const result = pending
        ? await api<Content>('/api/admin/content', 'POST', parsed.data)
        : await api<Content>('/api/admin/content/' + selection, 'PATCH', {
            content: parsed.data,
            revision: rev,
          });
      if (latestSelection.current === selection) {
        setSelection(result.id);
        setRev(result.rev);
        setDirty(latestDraft.current !== draft);
        setStatus(latestDraft.current === draft ? 'Tersimpan' : '');
      }
      changed();
    } catch (e) {
      setError((e as Error).message);
      setStatus('');
    } finally {
      flight.current = false;
    }
  }
  useEffect(() => {
    if (!dirty || pending || active?.state === 'published' || !selection || flight.current) return;
    const timeout = setTimeout(() => void save(true), 1300);
    return () => clearTimeout(timeout);
  }, [draft, dirty, pending, selection, rev, active?.state]);
  async function action(action: 'publish' | 'archive' | 'restore', ids: string[]) {
    setError('');
    if (!ids.length || !window.confirm('Lanjutkan tindakan pada ' + ids.length + ' konten?')) return;
    try {
      const updated = await api<Content[]>('/api/admin/content/bulk', 'POST', { ids, action, confirm: true });
      const node = updated.find((n) => n.id === selection);
      if (node) open(node);
      setChecked([]);
      changed();
      notify('Status konten diperbarui.');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const insert = (type: Block['type']) => {
    edit({ ...draft, blocks: [...draft.blocks, initialBlock(type, draft.blocks.length)] });
    setSlash(false);
  };
  if (!selection)
    return (
      <>
        <div className="admin-heading">
          <div>
            <h1>Konten</h1>
            <p>Kelola materi, hierarki, dan publikasi.</p>
          </div>
          <button className="btn primary" onClick={() => open()}>
            <Plus size={18} /> Tambah konten
          </button>
        </div>
        <div className="filters">
          <SearchField value={query} onChange={setQuery} placeholder="Cari judul konten" />
          <select aria-label="Jenis konten" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">Semua jenis</option>
            {nodeKinds.map((k) => (
              <option value={k} key={k}>
                {kindNames[k]}
              </option>
            ))}
          </select>
          <select aria-label="Status konten" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">Semua status</option>
            {Object.entries(stateNames).map(([k, v]) => (
              <option value={k} key={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        {checked.length > 0 && (
          <div className="actions bulk">
            <span>{checked.length} dipilih</span>
            <button className="btn secondary" onClick={() => action('publish', checked)}>
              Terbitkan
            </button>
            <button className="btn secondary" onClick={() => action('archive', checked)}>
              Arsipkan
            </button>
            <button className="btn secondary" onClick={() => action('restore', checked)}>
              Pulihkan ke draf
            </button>
          </div>
        )}
        {error && <ErrorBox>{error}</ErrorBox>}
        {list.length ? (
          <div className="panel overflow">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Pilih</th>
                  <th>Judul</th>
                  <th>Jenis</th>
                  <th>Induk</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {list.map((n) => (
                  <tr
                    key={n.id}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={async (e) => {
                      e.preventDefault();
                      const moving = catalogDrag.current;
                      catalogDrag.current = null;
                      if (!moving || moving === n.id) return;
                      try {
                        await api('/api/admin/content/order', 'POST', { moving, target: n.id });
                        changed();
                        notify('Urutan konten tersimpan.');
                      } catch (e) {
                        setError((e as Error).message);
                      }
                    }}
                  >
                    <td>
                      <span
                        className="row-grip"
                        draggable
                        title="Tarik untuk mengurutkan konten"
                        onDragStart={(e) => {
                          catalogDrag.current = n.id;
                          e.dataTransfer.setData('text/plain', n.id);
                        }}
                      >
                        <GripVertical size={14} />
                      </span>
                      <input
                        type="checkbox"
                        aria-label={'Pilih ' + n.title}
                        checked={checked.includes(n.id)}
                        onChange={(e) =>
                          setChecked(
                            e.target.checked ? [...checked, n.id] : checked.filter((k) => k !== n.id),
                          )
                        }
                      />
                    </td>
                    <td>
                      <button className="text-btn" onClick={() => open(n)}>
                        {n.title}
                      </button>
                      {n.publishRequested && <span className="sample-label">Perlu ditinjau</span>}
                    </td>
                    <td>{kindNames[n.kind]}</td>
                    <td>{data.content.find((p) => p.id === n.parentId)?.title ?? '—'}</td>
                    <td>
                      <span className={cx('state', n.state)}>{stateNames[n.state]}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="Konten belum tersedia" description="Tambahkan jenjang baru atau ubah pencarian." />
        )}
      </>
    );
  return (
    <>
      <div className="admin-heading">
        <div>
          <button
            className="text-btn"
            onClick={() => {
              if (!dirty || window.confirm('Tinggalkan perubahan yang belum disimpan?')) setSelection(null);
            }}
          >
            ← Kembali ke daftar konten
          </button>
          <h1>{pending ? 'Tambah konten' : draft.title}</h1>
          {active && <span className={cx('state', active.state)}>{stateNames[active.state]}</span>}
        </div>
        <div className="actions">
          <span role="status" className="muted">
            {status}
          </span>
          <button className="btn primary" onClick={() => save()} disabled={status === 'Menyimpan…'}>
            <Save size={17} /> Simpan
          </button>
        </div>
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="actions admin-editor-actions">
        <button
          className={cx('btn secondary', view === 'editor' && 'is-active')}
          onClick={() => setView('editor')}
        >
          Editor
        </button>
        {draft.kind === 'lesson' && (
          <>
            <button
              className={cx('btn secondary', view === 'preview' && 'is-active')}
              onClick={() => setView('preview')}
            >
              <Eye size={17} /> Pratinjau
            </button>
            {active && (
              <button
                className={cx('btn secondary', view === 'history' && 'is-active')}
                onClick={() => setView('history')}
              >
                <History size={17} /> Riwayat versi
              </button>
            )}
          </>
        )}
        {active && (
          <button
            className="btn secondary"
            onClick={async () => {
              try {
                const node = await api<Content>('/api/admin/content/' + active.id + '/duplicate', 'POST');
                changed();
                open(node);
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            <Copy size={17} /> Duplikat
          </button>
        )}
        {active && active.state === 'draft' && (
          <button className="btn secondary" disabled={dirty} onClick={() => action('publish', [active.id])}>
            Terbitkan
          </button>
        )}
        {active && active.state !== 'archived' && (
          <button className="btn secondary" onClick={() => action('archive', [active.id])}>
            Arsipkan
          </button>
        )}
        {active?.state === 'archived' && (
          <button className="btn secondary" onClick={() => action('restore', [active.id])}>
            Pulihkan ke draf
          </button>
        )}
        {active?.kind === 'lesson' && (active.publishRequested || active.state === 'published') && (
          <button
            className="btn secondary"
            disabled={dirty}
            onClick={async () => {
              try {
                const action = active.state === 'published' ? 'archive' : 'publish';
                if (
                  !window.confirm(
                    action === 'publish'
                      ? 'Izinkan agen menerbitkan materi ini satu kali?'
                      : 'Izinkan agen mengarsipkan materi ini satu kali?',
                  )
                )
                  return;
                const { code } = await api<{ code: string }>(
                  '/api/admin/content/' + active.id + '/approval',
                  'POST',
                  { action, confirm: true },
                );
                setStatus('Kode MCP: ' + code);
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            Kode persetujuan MCP
          </button>
        )}
      </div>
      {view === 'preview' ? (
        <article className="panel preview-panel">
          <h1>{draft.title}</h1>
          <p>{draft.description}</p>
          <Blocks items={draft.blocks.filter((b) => nodeInput.shape.blocks.safeParse([b]).success)} />
        </article>
      ) : view === 'history' ? (
        <div className="panel rows">
          {versions.loading ? (
            <Loading />
          ) : versions.error ? (
            <ErrorBox>{versions.error}</ErrorBox>
          ) : versions.value?.length ? (
            versions.value.map((v) => (
              <div className="quick-item" key={v.id}>
                <span>
                  <strong>Versi {v.version}</strong>
                  <small>{new Date(v.createdAt).toLocaleString('id-ID')}</small>
                </span>
                <button
                  className="btn secondary"
                  onClick={async () => {
                    if (!window.confirm('Pulihkan versi ini?')) return;
                    try {
                      const r = await api<Content>(
                        '/api/admin/content/' + v.lessonId + '/revisions',
                        'POST',
                        { revisionId: v.id, confirm: true },
                      );
                      open(r);
                      changed();
                      notify('Versi dipulihkan.');
                    } catch (e) {
                      setError((e as Error).message);
                    }
                  }}
                >
                  Pulihkan
                </button>
              </div>
            ))
          ) : (
            <Empty title="Belum ada revisi" description="Riwayat tersedia setelah materi disimpan." />
          )}
        </div>
      ) : (
        <>
          <div className="panel form-stack panel-pad">
            <div className="form-grid">
              <label>
                Jenis
                <select
                  disabled={!pending}
                  value={draft.kind}
                  onChange={(e) => {
                    const kind = e.target.value as Content['kind'];
                    edit({
                      ...draft,
                      kind,
                      parentId:
                        kind === 'level'
                          ? null
                          : (data.content.find((n) => n.kind === nodeKinds[nodeKinds.indexOf(kind) - 1])
                              ?.id ?? null),
                      blocks: kind === 'lesson' ? draft.blocks : [],
                    });
                  }}
                >
                  {nodeKinds.map((k) => (
                    <option value={k} key={k}>
                      {kindNames[k]}
                    </option>
                  ))}
                </select>
              </label>
              {parentKind && (
                <label>
                  Induk
                  <select
                    value={draft.parentId ?? ''}
                    onChange={(e) => edit({ ...draft, parentId: e.target.value || null })}
                  >
                    <option value="">Pilih induk</option>
                    {parents.map((n) => (
                      <option value={n.id} key={n.id}>
                        {n.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <label>
              Judul
              <input value={draft.title} onChange={(e) => edit({ ...draft, title: e.target.value })} />
            </label>
            <label>
              Deskripsi
              <textarea
                rows={2}
                value={draft.description}
                onChange={(e) => edit({ ...draft, description: e.target.value })}
              />
            </label>
            <div className="form-grid">
              <label>
                Urutan
                <input
                  type="number"
                  min={0}
                  value={draft.order}
                  onChange={(e) => edit({ ...draft, order: Number(e.target.value) })}
                />
              </label>
              <label>
                Durasi (menit)
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={draft.minutes}
                  onChange={(e) => edit({ ...draft, minutes: Number(e.target.value) })}
                />
              </label>
              <label>
                Warna
                <select
                  value={draft.theme}
                  onChange={(e) => edit({ ...draft, theme: e.target.value as NodeInput['theme'] })}
                >
                  {['purple', 'blue', 'green', 'pink', 'orange'].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          {draft.kind === 'lesson' && (
            <section
              className="section"
              onKeyDown={(e) => {
                if (e.key === '/' && e.target === e.currentTarget) {
                  e.preventDefault();
                  setSlash(true);
                }
              }}
              tabIndex={0}
            >
              <div className="section-head">
                <h2>Blok materi</h2>
                <div className="actions">
                  <button
                    className="icon-btn"
                    aria-label="Urungkan perubahan"
                    disabled={!past.length}
                    onClick={() => {
                      setFuture((f) => [draft, ...f]);
                      setDraft(past.at(-1)!);
                      setPast((p) => p.slice(0, -1));
                      setDirty(true);
                    }}
                  >
                    <Undo2 size={19} />
                  </button>
                  <button
                    className="icon-btn"
                    aria-label="Ulangi perubahan"
                    disabled={!future.length}
                    onClick={() => {
                      setPast((p) => [...p, draft]);
                      setDraft(future[0]);
                      setFuture((f) => f.slice(1));
                      setDirty(true);
                    }}
                  >
                    <Redo2 size={19} />
                  </button>
                  <button className="btn secondary" onClick={() => setSlash(!slash)}>
                    <Plus size={17} /> Tambah blok
                  </button>
                </div>
              </div>
              {slash && (
                <div className="panel slash-menu">
                  {blockTypes.map((t) => (
                    <button key={t} onClick={() => insert(t)}>
                      {blockLabels[t]}
                    </button>
                  ))}
                </div>
              )}
              {draft.blocks.map((b, i) => (
                <div
                  className="panel edit-block"
                  key={b.id}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (drag !== null) move(drag, i);
                    setDrag(null);
                  }}
                >
                  <div className="block-toolbar">
                    <span
                      draggable
                      title="Tarik untuk mengurutkan"
                      role="img"
                      aria-label="Tarik untuk mengurutkan"
                      onDragStart={(e) => {
                        setDrag(i);
                        e.dataTransfer.setData('text/plain', b.id);
                      }}
                    >
                      <GripVertical size={17} />
                    </span>
                    <strong>{blockLabels[b.type]}</strong>
                    <button
                      className="icon-btn"
                      aria-label="Naikkan blok"
                      disabled={i === 0}
                      onClick={() => move(i, i - 1)}
                    >
                      <ArrowUp size={16} />
                    </button>
                    <button
                      className="icon-btn"
                      aria-label="Turunkan blok"
                      disabled={i === draft.blocks.length - 1}
                      onClick={() => move(i, i + 1)}
                    >
                      <ArrowDown size={16} />
                    </button>
                    <button
                      className="icon-btn"
                      aria-label="Hapus blok"
                      onClick={() =>
                        edit({
                          ...draft,
                          blocks: draft.blocks
                            .filter((x) => x.id !== b.id)
                            .map((x, i) => ({ ...x, order: i })),
                        })
                      }
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  <BlockFields
                    data={data}
                    block={b}
                    update={(props) =>
                      edit({
                        ...draft,
                        blocks: draft.blocks.map((x) => (x.id === b.id ? { ...x, props } : x)),
                      })
                    }
                  />
                </div>
              ))}
              {!draft.blocks.length && !slash && (
                <Empty
                  title="Belum ada blok"
                  description="Tambahkan blok atau tekan / saat area editor terfokus."
                />
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}

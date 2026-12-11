import { useState } from 'react';
import type { FormEvent } from 'react';
import { Download, FileUp, FolderOpen, Image, Upload } from 'lucide-react';
import { api, asset } from './api';
import type { Media } from '../shared/model';
import { uid } from '../shared/model';
import type { Content, NodeInput, Question, Quiz } from '../shared/model';
import { Empty, ErrorBox, SearchField } from './ui';
import type { DashboardData } from './admin-types';
type Props = { data: DashboardData; changed: () => void; notify: (s: string) => void };
function download(name: string, value: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function contentPair(x: Content) {
  const { id, state, updatedAt, by, source, publishRequested, rev, ...content } = x;
  return { id, content };
}
function quizPair(x: Quiz) {
  const { id, state, ...quiz } = x;
  return { id, quiz };
}
function questionPair(x: Question) {
  const { id, ...question } = x;
  return { id, question };
}
function csvRows(text: string) {
  const rows: string[][] = [];
  let row: string[] = [],
    field = '',
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i],
      next = text[i + 1];
    if (c === '"' && quoted && next === '"') {
      field += '"';
      i++;
    } else if (c === '"') quoted = !quoted;
    else if (!quoted && c === ',') {
      row.push(field);
      field = '';
    } else if (!quoted && (c === '\r' || c === '\n')) {
      if (c === '\r' && next === '\n') i++;
      row.push(field);
      if (row.some((v) => v.trim())) rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (quoted) throw new Error('Kutipan CSV belum ditutup.');
  row.push(field);
  if (row.some((v) => v.trim())) rows.push(row);
  const header = rows.shift()?.map((v) => v.trim().replace(/^\uFEFF/, '')) ?? [];
  const required = ['title', 'prompt', 'type', 'chapterId', 'indicator', 'answer', 'explanation'];
  if (required.some((k) => !header.includes(k)) || new Set(header).size !== header.length)
    throw new Error('Header CSV tidak sesuai. Unduh contoh CSV.');
  return rows.map((row, i) => {
    if (row.length !== header.length) throw new Error('Jumlah kolom tidak cocok pada baris ' + (i + 2) + '.');
    const item = Object.fromEntries(header.map((h, j) => [h, row[j]]));
    const optional = (key: string, fallback: unknown) => (item[key] ? JSON.parse(item[key]) : fallback);
    const answer = ['short', 'blank', 'single', 'boolean', 'assertion', 'image', 'equation'].includes(
      item.type,
    )
      ? item.answer
      : JSON.parse(item.answer);
    return {
      title: item.title,
      prompt: item.prompt,
      type: item.type,
      chapterId: item.chapterId,
      indicator: item.indicator,
      answer,
      explanation: item.explanation,
      choices: optional('choices', []),
      tags: optional('tags', []),
      weight: optional('weight', 1),
      tolerance: optional('tolerance', 0),
      sources: optional('sources', []),
      difficulty: item.difficulty || 'sedang',
      hint: item.hint || undefined,
      image: item.image || undefined,
    };
  });
}
export function Imports({ data, changed, notify }: Props) {
  const [mode, setMode] = useState<'markdown' | 'lesson' | 'csv' | 'backup'>('markdown'),
    [file, setFile] = useState<File | null>(null),
    [text, setText] = useState(''),
    [title, setTitle] = useState(''),
    [chapter, setChapter] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const chapters = data.content.filter((n) => n.kind === 'chapter');
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (file && file.size > 1_000_000) throw new Error('Berkas impor harus di bawah 1 MB.');
      const contents = file ? await file.text() : text;
      if (!contents.trim()) throw new Error('Masukkan isi atau pilih berkas terlebih dahulu.');
      if (mode === 'csv') await api('/api/admin/questions', 'POST', csvRows(contents));
      else if (mode === 'backup') await api('/api/admin/backup', 'POST', JSON.parse(contents));
      else {
        const lesson: NodeInput =
          mode === 'lesson'
            ? { ...JSON.parse(contents), kind: 'lesson', sample: false }
            : {
                kind: 'lesson',
                parentId: chapter,
                title,
                description: '',
                theme: 'purple',
                minutes: 10,
                order: 0,
                sample: false,
                blocks: [{ id: uid(), type: 'markdown', version: 1, order: 0, props: { text: contents } }],
              };
        await api('/api/admin/content', 'POST', lesson);
      }
      changed();
      notify('Impor selesai. Konten baru tersimpan sebagai draf.');
      setFile(null);
      setText('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="admin-heading">
        <div>
          <h1>Impor & Ekspor</h1>
          <p>Impor materi atau bank soal, dan simpan salinan terstruktur.</p>
        </div>
        <button
          className="btn secondary"
          onClick={() =>
            download('belajarnyok-backup-v1.json', {
              version: 1,
              content: data.content.map(contentPair),
              questions: data.questions.map(questionPair),
              quizzes: data.quizzes.map(quizPair),
            })
          }
        >
          <Download size={17} /> Ekspor JSON
        </button>
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      <form className="panel panel-pad form-stack" onSubmit={submit}>
        <label>
          Format impor
          <select
            value={mode}
            onChange={(e) => {
              setMode(e.target.value as typeof mode);
              setError('');
            }}
          >
            <option value="markdown">Markdown</option>
            <option value="lesson">JSON materi terstruktur</option>
            <option value="csv">CSV bank soal</option>
            <option value="backup">Cadangan katalog JSON</option>
          </select>
        </label>
        {mode === 'markdown' && (
          <div className="form-grid">
            <label>
              Judul materi
              <input required value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label>
              Bab
              <select required value={chapter} onChange={(e) => setChapter(e.target.value)}>
                <option value="">Pilih bab</option>
                {chapters.map((n) => (
                  <option value={n.id} key={n.id}>
                    {n.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        {mode === 'csv' && (
          <p className="muted">
            Kolom wajib · title, prompt, type, chapterId, indicator, answer, explanation. Opsi ditulis sebagai
            JSON pada kolom choices. Ambil ID bab dari cadangan JSON.
          </p>
        )}
        {mode === 'backup' && (
          <p className="muted">
            Pemulihan menyalin katalog, soal, dan kuis sebagai rekaman baru. Akun, berkas media, dan progres
            siswa tidak termasuk dalam ekspor.
          </p>
        )}
        <label>
          Pilih berkas
          <input
            key={mode + (file ? 'loaded' : 'empty')}
            type="file"
            accept={mode === 'csv' ? '.csv' : mode === 'markdown' ? '.md,.txt' : '.json'}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          {file && <small>{file.name}</small>}
        </label>
        <label>
          Atau tempel isi
          <textarea className="code-input" value={text} onChange={(e) => setText(e.target.value)} rows={8} />
        </label>
        <button className="btn primary" disabled={busy}>
          <FileUp size={18} /> {busy ? 'Mengimpor…' : 'Impor'}
        </button>
      </form>
    </>
  );
}
export function MediaLibrary({ data, changed, notify }: Props) {
  const [query, setQuery] = useState(''),
    [selected, setSelected] = useState<Media | null>(null),
    [upload, setUpload] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const items = data.media.filter((m) =>
    (m.name + ' ' + m.folder + ' ' + m.alt).toLowerCase().includes(query.toLowerCase()),
  );
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api('/api/admin/media', 'POST', new FormData(e.currentTarget));
      setUpload(false);
      changed();
      notify('Media berhasil diunggah.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!selected) return;
    try {
      await api('/api/admin/media/' + selected.id, 'PATCH', {
        name: selected.name,
        folder: selected.folder,
        alt: selected.alt,
      });
      setSelected(null);
      changed();
      notify('Metadata media tersimpan.');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <>
      <div className="admin-heading">
        <div>
          <h1>Media</h1>
          <p>
            {data.media.length} berkas ·{' '}
            {(data.media.reduce((a, m) => a + m.size, 0) / 1024 / 1024).toFixed(2)} MiB tersimpan
          </p>
        </div>
        <button className="btn primary" onClick={() => setUpload(!upload)}>
          <Upload size={17} /> Unggah media
        </button>
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      {upload && (
        <form className="panel panel-pad form-stack" onSubmit={submit}>
          <label>
            Berkas media
            <input
              name="file"
              required
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf,audio/mpeg,video/mp4"
            />
          </label>
          <div className="form-grid">
            <label>
              Teks alternatif
              <input name="alt" maxLength={600} />
            </label>
            <label>
              Folder
              <input name="folder" maxLength={120} />
            </label>
          </div>
          <button className="btn primary" disabled={busy}>
            <Upload size={17} /> {busy ? 'Mengunggah…' : 'Unggah berkas'}
          </button>
        </form>
      )}
      {selected && (
        <form className="panel panel-pad form-stack" onSubmit={save}>
          <h2>Metadata media</h2>
          <label>
            Nama
            <input
              required
              value={selected.name}
              onChange={(e) => setSelected({ ...selected, name: e.target.value })}
            />
          </label>
          <label>
            Folder
            <input
              value={selected.folder}
              onChange={(e) => setSelected({ ...selected, folder: e.target.value })}
            />
          </label>
          <label>
            Teks alternatif
            <input value={selected.alt} onChange={(e) => setSelected({ ...selected, alt: e.target.value })} />
          </label>
          <label>
            URL media
            <input value={selected.url} readOnly />
          </label>
          <div className="actions">
            <button className="btn primary">Simpan metadata</button>
            <button type="button" className="btn secondary" onClick={() => setSelected(null)}>
              Batal
            </button>
          </div>
        </form>
      )}
      <div className="filters">
        <SearchField value={query} onChange={setQuery} placeholder="Cari media atau folder" />
      </div>
      {items.length ? (
        <div className="media-grid">
          {items.map((m) => (
            <div className="panel media-tile" key={m.id}>
              {m.mime.startsWith('image/') ? (
                <img src={asset(m.url)} alt={m.alt} loading="lazy" />
              ) : (
                <div>
                  <Image size={32} />
                </div>
              )}
              <strong>{m.name}</strong>
              <small>
                <FolderOpen size={15} /> {m.folder || 'Tanpa folder'} · {Math.ceil(m.size / 1024)} KiB
              </small>
              <div className="actions">
                <button className="btn secondary" onClick={() => setSelected(m)}>
                  Edit metadata
                </button>
                <a href={asset(m.url)} target="_blank" rel="noreferrer">
                  Buka
                </a>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Empty
          title="Belum ada berkas"
          description="Unggah gambar, dokumen, audio, atau video hingga 5 MiB."
        />
      )}
    </>
  );
}

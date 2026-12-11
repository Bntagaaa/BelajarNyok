import { useState } from 'react';
import type { FormEvent } from 'react';
import { ClipboardList, Copy, Eye, Plus, Save } from 'lucide-react';
import { api } from './api';
import type { Question, Quiz, State } from '../shared/model';
import { questionTypes, questionInput, quizInput } from '../shared/model';
import { InlineMath } from './blocks';
import { ErrorBox, Empty, SearchField, cx } from './ui';
import { stateNames } from './admin-types';
import type { DashboardData } from './admin-types';
type Props = { data: DashboardData; changed: () => void; notify: (s: string) => void };
const questionNames: Record<Question['type'], string> = {
  single: 'Pilihan ganda',
  multiple: 'Pilihan ganda kompleks',
  boolean: 'Benar atau salah',
  statements: 'Beberapa pernyataan',
  assertion: 'Sebab-akibat',
  matching: 'Menjodohkan',
  short: 'Jawaban pendek',
  number: 'Numerik',
  blank: 'Isian',
  ordering: 'Pengurutan',
  image: 'Berbasis gambar',
  equation: 'Persamaan matematika',
};
function deQuestion(v: Question) {
  const { id, ...value } = v;
  return value;
}
function deQuiz(v: Quiz) {
  const { id, state, ...value } = v;
  return value;
}
export function Questions({ data, changed, notify }: Props) {
  const chapters = data.content.filter((n) => n.kind === 'chapter');
  const blank = () => ({
    title: '',
    prompt: '',
    chapterId: chapters[0]?.id ?? '',
    type: 'single' as Question['type'],
    indicator: '',
    difficulty: 'sedang' as Question['difficulty'],
    tags: [],
    weight: 1,
    explanation: '',
    hint: '',
    choices: [
      { id: 'a', label: '' },
      { id: 'b', label: '' },
    ],
    answer: 'a' as Question['answer'],
    tolerance: 0,
    image: undefined,
    sources: [],
  });
  const [selected, setSelected] = useState<string | null>(null),
    [query, setQuery] = useState(''),
    [type, setType] = useState(''),
    [difficulty, setDifficulty] = useState(''),
    [q, setQ] = useState<Omit<Question, 'id'>>(blank),
    [error, setError] = useState(''),
    [preview, setPreview] = useState(false),
    [answerRaw, setAnswerRaw] = useState(''),
    [saving, setSaving] = useState(false);
  const edit = (v: Partial<typeof q>) => setQ((p) => ({ ...p, ...v }));
  const usesChoices = !['short', 'blank', 'number'].includes(q.type),
    structured = ['multiple', 'ordering', 'matching', 'statements'].includes(q.type);
  const list = data.questions.filter(
    (n) =>
      (!type || n.type === type) &&
      (!difficulty || n.difficulty === difficulty) &&
      (n.title + ' ' + n.indicator).toLowerCase().includes(query.toLowerCase()),
  );
  function open(v?: Question, copy = false) {
    setSelected(v && !copy ? v.id : 'new');
    setQ(v ? { ...deQuestion(v), title: copy ? v.title + ' (salinan)' : v.title } : blank());
    setAnswerRaw(v ? JSON.stringify(v.answer) : '');
    setPreview(false);
    setError('');
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      let answer: Question['answer'] = q.answer;
      if (structured) {
        try {
          answer = JSON.parse(answerRaw);
        } catch {
          throw new Error('Format JSON kunci jawaban belum valid.');
        }
      }
      const parsed = questionInput.safeParse({
        ...q,
        answer,
        choices: usesChoices ? q.choices : [],
        image: q.image || undefined,
        sources: q.sources.map((s) => s.trim()).filter(Boolean),
        tags: q.tags.map((t) => t.trim()).filter(Boolean),
      });
      if (!parsed.success) throw new Error(parsed.error.issues.map((v) => v.message).join(' · '));
      const [saved] = await api<Question[]>(
        '/api/admin/questions' + (selected === 'new' ? '' : '/' + selected),
        selected === 'new' ? 'POST' : 'PATCH',
        parsed.data,
      );
      open(saved);
      changed();
      notify('Soal tersimpan.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  if (!selected)
    return (
      <>
        <div className="admin-heading">
          <div>
            <h1>Bank Soal</h1>
            <p>Kelola soal, kunci, pembahasan, dan indikator.</p>
          </div>
          <button className="btn primary" onClick={() => open()}>
            <Plus size={17} /> Tambah soal
          </button>
        </div>
        <div className="filters">
          <SearchField value={query} onChange={setQuery} placeholder="Cari soal atau indikator" />
          <select aria-label="Jenis soal" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Semua jenis</option>
            {questionTypes.map((t) => (
              <option key={t} value={t}>
                {questionNames[t]}
              </option>
            ))}
          </select>
          <select aria-label="Kesulitan" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
            <option value="">Semua kesulitan</option>
            {['mudah', 'sedang', 'sulit'].map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </div>
        {list.length ? (
          <div className="panel overflow">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Soal</th>
                  <th>Jenis</th>
                  <th>Indikator</th>
                  <th>Kesulitan</th>
                  <th>Tindakan</th>
                </tr>
              </thead>
              <tbody>
                {list.map((n) => (
                  <tr key={n.id}>
                    <td>
                      <button className="text-btn" onClick={() => open(n)}>
                        {n.title}
                      </button>
                    </td>
                    <td>{questionNames[n.type]}</td>
                    <td>{n.indicator}</td>
                    <td>{n.difficulty}</td>
                    <td>
                      <button
                        className="icon-btn"
                        aria-label={'Duplikat ' + n.title}
                        onClick={() => open(n, true)}
                      >
                        <Copy size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="Belum ada soal" description="Tambahkan soal baru atau ubah filter." />
        )}
      </>
    );
  return (
    <>
      <div className="admin-heading">
        <div>
          <button className="text-btn" onClick={() => setSelected(null)}>
            ← Kembali ke bank soal
          </button>
          <h1>{selected === 'new' ? 'Tambah soal' : 'Sunting soal'}</h1>
        </div>
        <button className="btn secondary" onClick={() => setPreview(!preview)}>
          <Eye size={17} /> {preview ? 'Kembali ke editor' : 'Pratinjau'}
        </button>
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      {preview ? (
        <div className="panel panel-pad">
          <h2>
            <InlineMath text={q.prompt} />
          </h2>
          <ol>
            {q.choices.map((c) => (
              <li key={c.id}>
                <InlineMath text={c.label} />
              </li>
            ))}
          </ol>
          <p>
            Pembahasan · <InlineMath text={q.explanation} />
          </p>
        </div>
      ) : (
        <form className="panel panel-pad form-stack" onSubmit={save}>
          <div className="form-grid">
            <label>
              Jenis soal
              <select
                value={q.type}
                onChange={(e) => {
                  const type = e.target.value as Question['type'];
                  const choices =
                    type === 'boolean'
                      ? [
                          { id: 'true', label: 'Benar' },
                          { id: 'false', label: 'Salah' },
                        ]
                      : q.choices;
                  edit({ type, choices, answer: type === 'number' ? 0 : (choices[0]?.id ?? '') });
                  setAnswerRaw('');
                }}
              >
                {questionTypes.map((t) => (
                  <option key={t} value={t}>
                    {questionNames[t]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Bab
              <select value={q.chapterId} onChange={(e) => edit({ chapterId: e.target.value })} required>
                <option value="">Pilih bab</option>
                {chapters.map((ch) => (
                  <option value={ch.id} key={ch.id}>
                    {ch.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Kesulitan
              <select
                value={q.difficulty}
                onChange={(e) => edit({ difficulty: e.target.value as Question['difficulty'] })}
              >
                {['mudah', 'sedang', 'sulit'].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Judul soal
            <input required value={q.title} onChange={(e) => edit({ title: e.target.value })} />
          </label>
          <label>
            Pertanyaan
            <textarea required value={q.prompt} onChange={(e) => edit({ prompt: e.target.value })} rows={3} />
          </label>
          <div className="form-grid">
            <label>
              Indikator pembelajaran
              <input required value={q.indicator} onChange={(e) => edit({ indicator: e.target.value })} />
            </label>
            <label>
              Bobot
              <input
                type="number"
                min=".01"
                max="100"
                step="any"
                value={q.weight}
                onChange={(e) => edit({ weight: Number(e.target.value) })}
              />
            </label>
            <label>
              Tag (pisahkan dengan koma)
              <input value={q.tags.join(',')} onChange={(e) => edit({ tags: e.target.value.split(',') })} />
            </label>
          </div>
          {usesChoices && (
            <div className="form-stack">
              <strong>Opsi jawaban</strong>
              {q.choices.map((choice, i) => (
                <div className="choice-row" key={choice.id}>
                  <span className="code">{choice.id}</span>
                  <input
                    aria-label={'Teks opsi ' + (i + 1)}
                    value={choice.label}
                    onChange={(e) =>
                      edit({
                        choices: q.choices.map((c, k) => (k === i ? { ...c, label: e.target.value } : c)),
                      })
                    }
                  />
                  <button
                    className="btn secondary"
                    type="button"
                    onClick={() => edit({ choices: q.choices.filter((_, k) => k !== i) })}
                  >
                    Hapus
                  </button>
                </div>
              ))}
              <button
                className="btn secondary"
                type="button"
                onClick={() =>
                  edit({ choices: [...q.choices, { id: 'opsi-' + Date.now().toString(36), label: '' }] })
                }
              >
                <Plus size={16} /> Tambah opsi
              </button>
            </div>
          )}
          {structured ? (
            <label>
              Kunci jawaban (JSON)
              <textarea
                className="code-input"
                rows={3}
                placeholder={
                  q.type === 'matching' || q.type === 'statements' ? '{"a":"b","b":"a"}' : '["a","b"]'
                }
                value={answerRaw}
                onChange={(e) => setAnswerRaw(e.target.value)}
              />
              <small>Gunakan ID opsi. Untuk pernyataan, isi nilai dengan “true” atau “false”.</small>
            </label>
          ) : usesChoices ? (
            <label>
              Kunci jawaban
              <select value={String(q.answer)} onChange={(e) => edit({ answer: e.target.value })}>
                {q.choices.map((c) => (
                  <option value={c.id} key={c.id}>
                    {c.id} · {c.label}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              Kunci jawaban
              <input
                type={q.type === 'number' ? 'number' : 'text'}
                step="any"
                value={String(q.answer)}
                onChange={(e) =>
                  edit({ answer: q.type === 'number' ? Number(e.target.value) : e.target.value })
                }
              />
            </label>
          )}
          {q.type === 'number' && (
            <label>
              Toleransi angka
              <input
                type="number"
                min="0"
                step="any"
                value={q.tolerance}
                onChange={(e) => edit({ tolerance: Number(e.target.value) })}
              />
            </label>
          )}
          <label>
            URL gambar
            <input type="text" value={q.image ?? ''} onChange={(e) => edit({ image: e.target.value })} />
          </label>
          <label>
            Petunjuk
            <input value={q.hint ?? ''} onChange={(e) => edit({ hint: e.target.value })} />
          </label>
          <label>
            Pembahasan
            <textarea
              required
              rows={3}
              value={q.explanation}
              onChange={(e) => edit({ explanation: e.target.value })}
            />
          </label>
          <label>
            Daftar URL referensi (satu per baris)
            <textarea
              rows={2}
              value={q.sources.join('\n')}
              onChange={(e) => edit({ sources: e.target.value.split('\n') })}
            />
          </label>
          <button className="btn primary" disabled={saving}>
            <Save size={17} /> Simpan soal
          </button>
        </form>
      )}
    </>
  );
}
export function Quizzes({ data, changed, notify }: Props) {
  const chapters = data.content.filter((n) => n.kind === 'chapter');
  const blank = () => ({
    title: '',
    description: '',
    chapterId: chapters[0]?.id ?? '',
    questionIds: [],
    count: undefined,
    duration: 30,
    randomQuestions: true,
    randomOptions: false,
    partial: false,
    threshold: 75,
    opensAt: null,
    closesAt: null,
  });
  const [id, setId] = useState<string | null>(null),
    [q, setQ] = useState<Omit<Quiz, 'id' | 'state'>>(blank),
    [error, setError] = useState(''),
    [preview, setPreview] = useState(false),
    [query, setQuery] = useState(''),
    [saving, setSaving] = useState(false),
    [newPrompt, setNewPrompt] = useState(''),
    [newAnswer, setNewAnswer] = useState(''),
    [newExplanation, setNewExplanation] = useState(''),
    [showAdd, setShowAdd] = useState(false);
  const current = data.quizzes.find((v) => v.id === id);
  const questions = data.questions.filter((v) => v.chapterId === q.chapterId);
  function open(v?: Quiz) {
    setId(v?.id ?? 'new');
    setQ(v ? deQuiz(v) : blank());
    setPreview(false);
    setShowAdd(false);
    setNewPrompt('');
    setNewAnswer('');
    setNewExplanation('');
    setError('');
  }
  const edit = (v: Partial<typeof q>) => setQ((prev) => ({ ...prev, ...v }));
  async function save(state?: State) {
    if (state && !window.confirm('Konfirmasi tindakan untuk kuis ini?')) return;
    setError('');
    setSaving(true);
    try {
      const parsed = quizInput.safeParse(q);
      if (!parsed.success) throw new Error(parsed.error.issues.map((v) => v.message).join(' · '));
      const saved = await api<Quiz>(
        '/api/admin/quizzes' + (id === 'new' ? '' : '/' + id),
        id === 'new' ? 'POST' : 'PATCH',
        { quiz: parsed.data, state, confirm: !!state },
      );
      open(saved);
      changed();
      notify('Kuis tersimpan.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  async function addQuestion() {
    setError('');
    try {
      const [saved] = await api<Question[]>('/api/admin/questions', 'POST', {
        title: newPrompt.slice(0, 180),
        prompt: newPrompt,
        type: 'short',
        answer: newAnswer,
        explanation: newExplanation,
        indicator: q.title || 'Pemahaman konsep',
        chapterId: q.chapterId,
      });
      edit({ questionIds: [...q.questionIds, saved.id] });
      setNewPrompt('');
      setNewAnswer('');
      setNewExplanation('');
      setShowAdd(false);
      changed();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  if (!id)
    return (
      <>
        <div className="admin-heading">
          <div>
            <h1>Kuis</h1>
            <p>Rangkai soal dan atur latihan maupun simulasi ujian.</p>
          </div>
          <button className="btn primary" onClick={() => open()}>
            <Plus size={17} /> Buat kuis
          </button>
        </div>
        <div className="filters">
          <SearchField value={query} onChange={setQuery} placeholder="Cari kuis" />
        </div>
        <div className="panel rows">
          {data.quizzes
            .filter((q) => q.title.toLowerCase().includes(query.toLowerCase()))
            .map((q) => (
              <button key={q.id} className="quick-item" onClick={() => open(q)}>
                <span className="quick-icon purple">
                  <ClipboardList size={19} />
                </span>
                <span>
                  <strong>{q.title}</strong>
                  <small>
                    {q.questionIds.length} soal · {q.duration} menit
                  </small>
                </span>
                <span className={cx('state', q.state)}>{stateNames[q.state]}</span>
              </button>
            ))}
        </div>
      </>
    );
  const toLocal = (value: string | null) =>
    value
      ? new Date(Date.parse(value) - new Date(value).getTimezoneOffset() * 60000).toISOString().slice(0, 16)
      : '';
  return (
    <>
      <div className="admin-heading">
        <div>
          <button className="text-btn" onClick={() => setId(null)}>
            ← Kembali ke kuis
          </button>
          <h1>{id === 'new' ? 'Buat kuis' : q.title}</h1>
        </div>
        <div className="actions">
          <button className="btn secondary" onClick={() => setPreview(!preview)}>
            <Eye size={17} /> {preview ? 'Editor' : 'Pratinjau'}
          </button>
          {current?.state === 'draft' && (
            <button className="btn secondary" disabled={saving} onClick={() => save('published')}>
              Terbitkan
            </button>
          )}
          {current?.state === 'published' && (
            <button className="btn secondary" disabled={saving} onClick={() => save('archived')}>
              Arsipkan
            </button>
          )}
          {current?.state === 'archived' && (
            <button className="btn secondary" disabled={saving} onClick={() => save('draft')}>
              Pulihkan
            </button>
          )}
          <button className="btn primary" disabled={saving} onClick={() => save()}>
            <Save size={17} /> Simpan
          </button>
        </div>
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      {preview ? (
        <div className="panel panel-pad">
          <h2>{q.title}</h2>
          <p>{q.description}</p>
          <ol>
            {q.questionIds.map((id) => {
              const n = data.questions.find((v) => v.id === id);
              return (
                <li key={id}>
                  <InlineMath text={n?.prompt ?? id} />
                </li>
              );
            })}
          </ol>
        </div>
      ) : (
        <div className="panel panel-pad form-stack">
          <label>
            Judul kuis
            <input value={q.title} onChange={(e) => edit({ title: e.target.value })} />
          </label>
          <label>
            Deskripsi
            <textarea
              value={q.description}
              rows={2}
              onChange={(e) => edit({ description: e.target.value })}
            />
          </label>
          <div className="form-grid">
            <label>
              Bab
              <select
                value={q.chapterId}
                onChange={(e) => edit({ chapterId: e.target.value, questionIds: [] })}
              >
                {chapters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Jumlah soal
              <input
                type="number"
                min={1}
                value={q.count ?? ''}
                placeholder="Semua soal dipilih"
                onChange={(e) => edit({ count: e.target.value ? Number(e.target.value) : undefined })}
              />
            </label>
            <label>
              Durasi ujian (menit)
              <input
                type="number"
                min={1}
                max={240}
                value={q.duration}
                onChange={(e) => edit({ duration: Number(e.target.value) })}
              />
            </label>
            <label>
              Ambang ketuntasan (%)
              <input
                type="number"
                min={0}
                max={100}
                value={q.threshold}
                onChange={(e) => edit({ threshold: Number(e.target.value) })}
              />
            </label>
            <label>
              Dibuka pada
              <input
                type="datetime-local"
                value={toLocal(q.opensAt)}
                onChange={(e) =>
                  edit({ opensAt: e.target.value ? new Date(e.target.value).toISOString() : null })
                }
              />
            </label>
            <label>
              Ditutup pada
              <input
                type="datetime-local"
                value={toLocal(q.closesAt)}
                onChange={(e) =>
                  edit({ closesAt: e.target.value ? new Date(e.target.value).toISOString() : null })
                }
              />
            </label>
          </div>
          <div className="checkboxes">
            {(
              [
                ['randomQuestions', 'Acak soal dalam simulasi'],
                ['randomOptions', 'Acak opsi dalam simulasi'],
                ['partial', 'Aktifkan nilai parsial'],
              ] as const
            ).map(([k, label]) => (
              <label key={k}>
                <input type="checkbox" checked={q[k]} onChange={(e) => edit({ [k]: e.target.checked })} />
                {label}
              </label>
            ))}
          </div>
          <h2>Soal dari bank</h2>
          <div className="checkboxes">
            {questions.map((v) => (
              <label key={v.id}>
                <input
                  type="checkbox"
                  checked={q.questionIds.includes(v.id)}
                  onChange={(e) =>
                    edit({
                      questionIds: e.target.checked
                        ? [...q.questionIds, v.id]
                        : q.questionIds.filter((id) => id !== v.id),
                    })
                  }
                />
                {v.title}
              </label>
            ))}
          </div>
          {showAdd ? (
            <div className="panel panel-pad form-stack">
              <label>
                Pertanyaan baru
                <input value={newPrompt} onChange={(e) => setNewPrompt(e.target.value)} />
              </label>
              <label>
                Jawaban singkat
                <input value={newAnswer} onChange={(e) => setNewAnswer(e.target.value)} />
              </label>
              <label>
                Pembahasan
                <input value={newExplanation} onChange={(e) => setNewExplanation(e.target.value)} />
              </label>
              <button
                className="btn secondary"
                disabled={!newPrompt || !newAnswer || !newExplanation}
                onClick={addQuestion}
              >
                Simpan dan pilih soal
              </button>
            </div>
          ) : (
            <button className="btn secondary" onClick={() => setShowAdd(true)}>
              <Plus size={17} /> Tulis soal langsung
            </button>
          )}
        </div>
      )}
    </>
  );
}

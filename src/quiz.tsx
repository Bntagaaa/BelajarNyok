import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ClipboardList,
  Clock3,
  Flag,
  Lightbulb,
  RotateCcw,
  Target,
  Trophy,
} from 'lucide-react';
import type { Attempt, Mode, PublicQuestion, ResponseValue } from '../shared/model';
import { api } from './api';
import type { QuizCard } from './api';
import { useApp } from './app-context';
import { cx, ErrorBox, Loading, ProgressBar, useQuery } from './ui';
import { InlineMath } from './blocks';
import { asset } from './api';

function AnswerInput({
  q,
  value,
  onChange,
  disabled,
}: {
  q: PublicQuestion;
  value?: ResponseValue;
  onChange: (v: ResponseValue) => void;
  disabled: boolean;
}) {
  if (['single', 'image', 'assertion', 'boolean', 'equation', 'multiple'].includes(q.type)) {
    return (
      <div className="answer-options">
        {q.choices.map((c, i) => {
          const multi = q.type === 'multiple',
            active = multi ? Array.isArray(value) && value.includes(c.id) : value === c.id;
          return (
            <label key={c.id} className={cx('option', active && 'chosen')}>
              <input
                name={q.id}
                type={multi ? 'checkbox' : 'radio'}
                disabled={disabled}
                checked={active}
                onChange={() =>
                  onChange(
                    multi
                      ? active
                        ? (value as string[]).filter((v) => v !== c.id)
                        : [...(Array.isArray(value) ? value : []), c.id]
                      : c.id,
                  )
                }
              />
              <span className="option-letter">{String.fromCharCode(65 + i)}</span>
              <span>
                <InlineMath text={c.label} />
              </span>
            </label>
          );
        })}
      </div>
    );
  }
  if (q.type === 'matching' || q.type === 'statements') {
    const answers = typeof value === 'object' && !Array.isArray(value) ? value : {};
    const options =
      q.type === 'statements'
        ? [
            { id: 'true', label: 'Benar' },
            { id: 'false', label: 'Salah' },
          ]
        : q.choices;
    return (
      <div className="form-stack">
        {q.choices.map((c) => (
          <label key={c.id}>
            {c.label}
            <select
              value={Object.hasOwn(answers, c.id) ? answers[c.id] : ''}
              disabled={disabled}
              onChange={(e) => onChange({ ...answers, [c.id]: e.target.value })}
            >
              <option value="" disabled>
                Pilih jawaban
              </option>
              {options.map((o) => (
                <option value={o.id} key={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    );
  }
  if (q.type === 'ordering') {
    const ids = Array.isArray(value) ? value : q.choices.map((c) => c.id);
    function shift(index: number, direction: number) {
      const copy = [...ids];
      [copy[index], copy[index + direction]] = [copy[index + direction], copy[index]];
      onChange(copy);
    }
    return (
      <div className="answer-options">
        {ids.map((id, i) => (
          <div className="option" key={id}>
            <span className="option-letter">{i + 1}</span>
            <span className="grow">{q.choices.find((c) => c.id === id)?.label}</span>
            <button
              aria-label={'Naikkan pilihan ' + (i + 1)}
              className="icon-btn"
              disabled={disabled || i === 0}
              onClick={() => shift(i, -1)}
            >
              <ArrowUp size={16} />
            </button>
            <button
              aria-label={'Turunkan pilihan ' + (i + 1)}
              className="icon-btn"
              disabled={disabled || i === ids.length - 1}
              onClick={() => shift(i, 1)}
            >
              <ArrowDown size={16} />
            </button>
          </div>
        ))}
        {!value && (
          <button className="btn secondary" disabled={disabled} onClick={() => onChange(ids)}>
            Gunakan urutan ini
          </button>
        )}
      </div>
    );
  }
  return (
    <label className="answer-text">
      Jawaban
      <input
        aria-label="Jawaban"
        disabled={disabled}
        inputMode={q.type === 'number' ? 'decimal' : undefined}
        maxLength={1000}
        placeholder={q.type === 'number' ? 'Masukkan angka' : 'Tulis jawabanmu'}
        value={typeof value === 'string' || typeof value === 'number' ? value : ''}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
const modes: Record<Mode, string> = { practice: 'Latihan', exam: 'Simulasi ujian', remedial: 'Remedial' };
export default function Quiz() {
  const { id = '' } = useParams(),
    [params, setParams] = useSearchParams(),
    app = useApp();
  const aid = params.get('percobaan');
  const details = useQuery<QuizCard>('/api/quizzes/' + id);
  const attemptQuery = useQuery<Attempt>(aid ? '/api/attempts/' + aid : null);
  const [attempt, setAttempt] = useState<Attempt | null>(null),
    [index, setIndex] = useState(0),
    [answer, setAnswer] = useState<ResponseValue | undefined>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [hint, setHint] = useState(false),
    [remaining, setRemaining] = useState(0),
    [showConfirm, setShowConfirm] = useState(false);
  const auto = useRef<string | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const live = attempt?.id === aid ? attempt : null;
  const question = live?.questions[index];
  const feedback = question ? live?.feedback[question.id] : undefined;
  useEffect(() => {
    if (attemptQuery.value?.id === aid)
      setAttempt((previous) =>
        previous?.id === aid && previous.rev > attemptQuery.value!.rev ? previous : attemptQuery.value,
      );
  }, [aid, attemptQuery.value]);
  useEffect(() => {
    setIndex(0);
    setHint(false);
    setShowConfirm(false);
    setError('');
  }, [aid]);
  useEffect(() => {
    setAnswer(question ? live?.answers[question.id] : undefined);
    setHint(false);
  }, [question?.id, aid]);
  useEffect(() => {
    if (!live?.expiresAt || live.submittedAt) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((Date.parse(live.expiresAt!) - Date.now()) / 1000));
      setRemaining(left);
      if (!left && auto.current !== live.id) {
        auto.current = live.id;
        void submit(live.id);
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [live?.id, live?.expiresAt, live?.submittedAt]);
  useEffect(() => {
    if (live?.mode !== 'exam' || live.submittedAt || !question || answer === undefined) return;
    if (!['number', 'short', 'blank'].includes(question.type) || live.answers[question.id] === answer) return;
    const timer = setTimeout(() => void save(question.id, answer).catch(() => {}), 450);
    return () => clearTimeout(timer);
  }, [answer, question?.id, live?.id, live?.submittedAt]);
  function update(next: Attempt) {
    setAttempt((prev) => (prev?.id === next.id && prev.rev > next.rev ? prev : next));
  }
  async function start(mode: Mode, previousId?: string) {
    setBusy(true);
    setError('');
    try {
      if (!(await app.requireLearner())) return;
      const next = await api<Attempt>('/api/quizzes/' + id + '/attempt', 'POST', {
        mode,
        ...(previousId ? { previousId } : {}),
      });
      setAttempt(next);
      setParams({ percobaan: next.id });
      app.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function save(questionId: string, value?: ResponseValue, flag?: boolean) {
    if (!live) return Promise.resolve();
    const current = live.id;
    const work = queue.current
      .catch(() => {})
      .then(async () => {
        const next = await api<Attempt>('/api/attempts/' + current + '/answer', 'PUT', {
          questionId,
          value,
          flag,
        });
        update(next);
      });
    queue.current = work;
    return work.catch((e) => {
      setError(e.message);
      throw e;
    });
  }
  function edit(value: ResponseValue) {
    setAnswer(value);
    if (question && live?.mode === 'exam' && !['number', 'short', 'blank'].includes(question.type))
      void save(question.id, value).catch(() => {});
  }
  async function submit(attemptId: string) {
    setBusy(true);
    setError('');
    try {
      if (
        live?.mode === 'exam' &&
        question &&
        answer !== undefined &&
        ['short', 'number', 'blank'].includes(question.type)
      )
        await save(question.id, answer);
      await queue.current;
      update(await api<Attempt>('/api/attempts/' + attemptId + '/submit', 'POST'));
      setShowConfirm(false);
      app.refresh();
    } catch (e) {
      auto.current = null;
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function goto(i: number) {
    if (
      live?.mode === 'exam' &&
      question &&
      answer !== undefined &&
      ['short', 'number', 'blank'].includes(question.type)
    ) {
      try {
        await save(question.id, answer);
      } catch {
        return;
      }
    }
    setIndex(i);
  }
  if ((details.loading && !details.value && !aid) || (aid && !live && attemptQuery.loading))
    return <Loading />;
  const quiz = details.value;
  const opensLater = quiz?.opensAt && Date.parse(quiz.opensAt) > Date.now();
  if (!quiz && !live)
    return <ErrorBox>{details.error || attemptQuery.error || 'Kuis tidak tersedia.'}</ErrorBox>;
  return (
    <div className="page quiz-page">
      <Link className="back" to="/kuis">
        <ArrowLeft size={17} /> Latihan & Kuis
      </Link>
      <h1>{live?.title ?? quiz?.title}</h1>
      {!live && (
        <p className="page-intro">
          {quiz?.description}
          {opensLater && ' · Dibuka ' + new Date(quiz.opensAt!).toLocaleString('id-ID')}
        </p>
      )}
      {(error || attemptQuery.error) && <ErrorBox>{error || attemptQuery.error}</ErrorBox>}
      {!live && quiz && (
        <div className="quiz-grid">
          <article className="panel quiz-tile">
            <span className="quick-icon green">
              <Target size={22} />
            </span>
            <h2>Mode latihan</h2>
            <p>
              Kerjakan {quiz.count} soal dengan umpan balik setelah setiap jawaban. Kamu dapat mengulang soal.
            </p>
            <button className="btn primary" disabled={busy || !!opensLater} onClick={() => start('practice')}>
              Mulai latihan <ArrowRight size={17} />
            </button>
          </article>
          <article className="panel quiz-tile">
            <span className="quick-icon purple">
              <Clock3 size={22} />
            </span>
            <h2>Simulasi ujian</h2>
            <p>
              Kerjakan {quiz.count} soal dalam {quiz.duration} menit. Pembahasan muncul setelah dikumpulkan.
            </p>
            <button className="btn secondary" disabled={busy || !!opensLater} onClick={() => start('exam')}>
              Mulai simulasi <ArrowRight size={17} />
            </button>
          </article>
        </div>
      )}
      {live?.submittedAt && (
        <>
          <section className="panel result-panel">
            <span className="quick-icon green">
              <Trophy size={23} />
            </span>
            <div>
              <h2>Hasil {modes[live.mode].toLowerCase()}</h2>
              <p>
                {live.score! >= live.threshold
                  ? 'Target ketuntasan tercapai.'
                  : 'Terus berlatih untuk mencapai target.'}{' '}
                Target {live.threshold}%.
              </p>
            </div>
            <strong>{live.score}%</strong>
          </section>
          {live.weak.length > 0 && (
            <section className="panel quiz-tile">
              <h2>Indikator yang perlu diulang</h2>
              <ul>
                {live.weak.map((v) => (
                  <li key={v}>{v}</li>
                ))}
              </ul>
              <button className="btn primary" disabled={busy} onClick={() => start('remedial', live.id)}>
                <RotateCcw size={17} /> Mulai remedial
              </button>
            </section>
          )}
          <section className="section">
            <h2>Pembahasan</h2>
            <div className="panel rows">
              {live.questions.map((q, i) => (
                <div className="review-item" key={q.id}>
                  <strong>
                    {i + 1}. <InlineMath text={q.prompt} />
                  </strong>
                  <p>
                    {live.feedback[q.id]?.correct ? 'Benar' : 'Perlu ditinjau'} ·{' '}
                    {live.feedback[q.id]?.explanation}
                  </p>
                </div>
              ))}
            </div>
          </section>
          <button className="btn secondary" disabled={busy} onClick={() => start('practice')}>
            <RotateCcw size={17} /> Latihan ulang
          </button>
        </>
      )}
      {live && !live.submittedAt && question && (
        <div className="exam-layout">
          <section className="panel question-panel">
            <div className="question-top">
              <span className="sample-label">{modes[live.mode]}</span>
              <span>
                Soal {index + 1} dari {live.questions.length}
              </span>
              {live.expiresAt && (
                <strong aria-label="Sisa waktu">
                  <Clock3 size={17} /> {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}
                </strong>
              )}
            </div>
            <ProgressBar
              value={Math.round((Object.keys(live.answers).length / live.questions.length) * 100)}
            />
            <h2>
              <InlineMath text={question.prompt} />
            </h2>
            {question.image && (
              <img className="quiz-image" src={asset(question.image)} alt="Diagram pada soal" />
            )}
            <AnswerInput q={question} value={answer} onChange={edit} disabled={busy} />
            {hint && question.hint && <div className="block-note">{question.hint}</div>}
            {feedback && live.mode !== 'exam' && (
              <div className={cx('quiz-feedback', feedback.correct ? 'correct' : 'incorrect')} role="status">
                <strong>{feedback.correct ? 'Jawaban benar' : 'Coba lagi'}</strong>
                <p>{feedback.explanation}</p>
              </div>
            )}
            <div className="exam-actions">
              {index > 0 && (
                <button className="btn secondary" disabled={busy} onClick={() => goto(index - 1)}>
                  <ArrowLeft size={16} /> Sebelumnya
                </button>
              )}
              {question.hint && live.mode !== 'exam' && (
                <button className="btn secondary" onClick={() => setHint(!hint)}>
                  <Lightbulb size={17} /> Petunjuk
                </button>
              )}
              {live.mode === 'exam' ? (
                <button
                  className="btn secondary"
                  aria-pressed={live.flags.includes(question.id)}
                  onClick={() =>
                    void save(question.id, undefined, !live.flags.includes(question.id)).catch(() => {})
                  }
                >
                  <Flag size={16} /> Tandai
                </button>
              ) : (
                <button
                  className="btn primary"
                  disabled={answer === undefined || busy}
                  onClick={() => {
                    setBusy(true);
                    void save(question.id, answer)
                      .catch(() => {})
                      .finally(() => setBusy(false));
                  }}
                >
                  <Check size={17} /> Periksa jawaban
                </button>
              )}
              {index < live.questions.length - 1 && (
                <button className="btn secondary" disabled={busy} onClick={() => goto(index + 1)}>
                  Berikutnya <ArrowRight size={16} />
                </button>
              )}
            </div>
          </section>
          <aside className="panel question-nav">
            <h2>
              <ClipboardList size={18} /> Daftar soal
            </h2>
            <div className="question-numbers">
              {live.questions.map((q, i) => (
                <button
                  key={q.id}
                  className={cx(
                    index === i && 'active',
                    Object.hasOwn(live.answers, q.id) && 'answered',
                    live.flags.includes(q.id) && 'flagged',
                  )}
                  aria-label={'Soal ' + (i + 1)}
                  aria-current={index === i ? 'step' : undefined}
                  onClick={() => goto(i)}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            {showConfirm ? (
              <div className="form-stack">
                <p>
                  Kumpulkan {Object.keys(live.answers).length} dari {live.questions.length} jawaban?
                </p>
                <button className="btn primary" disabled={busy} onClick={() => submit(live.id)}>
                  Ya, kumpulkan
                </button>
                <button className="btn secondary" onClick={() => setShowConfirm(false)}>
                  Kembali
                </button>
              </div>
            ) : (
              <button className="btn primary full" disabled={busy} onClick={() => setShowConfirm(true)}>
                Kumpulkan jawaban
              </button>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Check, ChevronDown, ExternalLink, Lightbulb, RotateCcw } from 'lucide-react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import type { Block } from '../shared/model';
import { blockLabels } from '../shared/model';
import { asset } from './api';
import { Loading } from './ui';
const Visualization = lazy(() => import('./visualization'));
const MiniChart = lazy(() => import('./visualization').then((m) => ({ default: m.MiniChart })));

export function MathText({ text, display = false }: { text: string; display?: boolean }) {
  const rendered = katex.renderToString(text, {
    throwOnError: false,
    trust: false,
    displayMode: display,
    maxExpand: 400,
    maxSize: 20,
  });
  return <span className={display ? 'equation' : ''} dangerouslySetInnerHTML={{ __html: rendered }} />;
}
export function InlineMath({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/(\$[^$\n]+\$)/g)
        .map((t, i) =>
          t.startsWith('$') && t.endsWith('$') ? <MathText text={t.slice(1, -1)} key={i} /> : t,
        )}
    </>
  );
}
function Flashcard({ front, back, onReview }: { front: string; back: string; onReview?: () => void }) {
  const [flipped, setFlipped] = useState(false);
  return (
    <div className="flashcard">
      <span>
        <RotateCcw size={16} /> Kartu belajar
      </span>
      <p>{flipped ? back : front}</p>
      <div className="actions">
        <button className="btn secondary" onClick={() => setFlipped(!flipped)}>
          {flipped ? 'Lihat pertanyaan' : 'Balik kartu'}
        </button>
        {flipped && onReview && (
          <button className="btn primary" onClick={onReview}>
            <Check size={16} /> Sudah dipelajari
          </button>
        )}
      </div>
    </div>
  );
}
export function Blocks({ items, onReview }: { items: Block[]; onReview?: (id: string) => void }) {
  return (
    <div className="content-blocks">
      {[...items]
        .sort((a, b) => a.order - b.order)
        .map((item) => (
          <div className={'block block-' + item.type} id={'blok-' + item.id} key={item.id}>
            <BlockView item={item} onReview={onReview ? () => onReview(item.id) : undefined} />
          </div>
        ))}
    </div>
  );
}
function BlockView({ item, onReview }: { item: Block; onReview?: () => void }) {
  const { type, props: p } = item;
  const text = p.text ?? p.title ?? '';
  if (type === 'heading') return <h2>{text}</h2>;
  if (type === 'paragraph')
    return (
      <p className="preserve">
        <InlineMath text={text} />
      </p>
    );
  if (type === 'rich_text' || type === 'markdown')
    return (
      <div
        className="rich"
        dangerouslySetInnerHTML={{
          __html: DOMPurify.sanitize(type === 'markdown' ? marked.parse(text, { async: false }) : text, {
            USE_PROFILES: { html: true },
            FORBID_ATTR: ['style'],
            FORBID_TAGS: ['form', 'input', 'button', 'iframe', 'style'],
          }),
        }}
      />
    );
  if (type === 'equation') return <MathText text={text} display />;
  if (type === 'divider') return <hr />;
  if (type === 'image')
    return (
      <figure>
        <img src={asset(p.url!)} alt={p.alt ?? ''} loading="lazy" />
        {p.title && <figcaption>{p.title}</figcaption>}
      </figure>
    );
  if (type === 'video') {
    const youtube = p.url?.match(
      /^https:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})(?:[&?]|$)/,
    )?.[1];
    return youtube ? (
      <iframe
        className="video"
        src={'https://www.youtube-nocookie.com/embed/' + youtube}
        title={p.title ?? 'Video materi'}
        loading="lazy"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    ) : (
      <video
        className="video"
        controls
        preload="metadata"
        src={asset(p.url!)}
        aria-label={p.title ?? 'Video materi'}
      />
    );
  }
  if (type === 'audio')
    return <audio controls preload="none" src={asset(p.url!)} aria-label={p.title ?? 'Audio materi'} />;
  if (type === 'source' || type === 'attachment')
    return (
      <a className="source-link" href={asset(p.url!)} target="_blank" rel="noreferrer">
        <ExternalLink size={17} />
        {p.title ?? p.url}
      </a>
    );
  if (type === 'table')
    return (
      <div className="overflow">
        <table>
          {p.title && <caption>{p.title}</caption>}
          <thead>
            <tr>
              {p.rows?.[0]?.map((v, i) => (
                <th key={i}>{v}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {p.rows?.slice(1).map((row, i) => (
              <tr key={i}>
                {row.map((v, k) => (
                  <td key={k}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  if (type === 'chart' && p.points)
    return (
      <Suspense fallback={<Loading />}>
        <MiniChart points={p.points} />
      </Suspense>
    );
  if (p.config)
    return (
      <Suspense fallback={<Loading />}>
        <Visualization config={p.config} />
      </Suspense>
    );
  if (type === 'quiz')
    return (
      <Link className="embedded-quiz" to={'/kuis/' + p.quizId}>
        <BookOpen size={21} />
        <strong>{p.title ?? 'Buka kuis'}</strong>
        <ArrowRight size={20} />
      </Link>
    );
  if (type === 'flashcard') return <Flashcard front={text} back={p.answer ?? ''} onReview={onReview} />;
  if (type === 'accordion' || type === 'toggle')
    return (
      <details>
        <summary>
          {p.title ?? blockLabels[type]} <ChevronDown size={15} />
        </summary>
        <p className="preserve">
          <InlineMath text={p.text ?? ''} />
        </p>
      </details>
    );
  return (
    <aside className="block-note">
      <span>
        <Lightbulb size={17} /> {blockLabels[type]}
      </span>
      {p.title && <h3>{p.title}</h3>}
      {p.text && (
        <p className="preserve">
          <InlineMath text={p.text} />
        </p>
      )}
    </aside>
  );
}

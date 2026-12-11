import { useEffect, useState } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import {
  ArrowRight,
  Atom,
  BookOpen,
  Calculator,
  CircleAlert,
  Dna,
  FlaskConical,
  Landmark,
  Library,
  LoaderCircle,
  Search,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from './api';
import type { NodeCard } from './api';
export const cx = (...v: (string | false | undefined | null)[]) => v.filter(Boolean).join(' ');
export function useQuery<T>(url: string | null, refresh = 0) {
  const [value, setValue] = useState<T | null>(null),
    [loading, setLoading] = useState(!!url),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    if (!url) {
      setLoading(false);
      setValue(null);
      return;
    }
    setLoading(true);
    setError('');
    api<T>(url, 'GET', undefined, controller.signal)
      .then((v) => {
        if (active) setValue(v);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [url, refresh]);
  return { value, loading, error };
}
export const Loading = () => (
  <div className="loading" role="status">
    <LoaderCircle size={20} className="spin" /> Memuat halaman…
    <div className="skeleton" />
  </div>
);
export const ErrorBox = ({ children }: { children: ReactNode }) => (
  <div className="errorbox" role="alert">
    <CircleAlert size={17} />
    <span>{children}</span>
  </div>
);
export function Empty({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="subject-icon green">
        <BookOpen size={23} />
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}
export const SearchField = ({
  value,
  onChange,
  placeholder = 'Cari…',
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) => (
  <label className="search-field">
    <Search size={18} />
    <input
      aria-label={placeholder}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  </label>
);
export function Section({
  title,
  text,
  to,
  link,
  children,
}: {
  title: string;
  text?: string;
  to?: string;
  link?: string;
  children: ReactNode;
}) {
  return (
    <section className="section">
      <div className="section-head">
        <div>
          <h2>{title}</h2>
          {text && <p>{text}</p>}
        </div>
        {to && (
          <Link to={to} className="section-link">
            {link ?? 'Lihat semua'} <ArrowRight size={16} />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
const iconMap = { matematika: Calculator, fisika: Atom, kimia: FlaskConical, biologi: Dna, ppkn: Landmark };
export function SubjectIcon({
  subject,
  small = false,
}: {
  subject: Pick<NodeCard, 'id' | 'theme' | 'title'>;
  small?: boolean;
}) {
  const Icon =
    iconMap[subject.id as keyof typeof iconMap] ??
    iconMap[subject.title.toLowerCase() as keyof typeof iconMap] ??
    Library;
  return (
    <div className={cx('subject-icon', subject.theme, small && 'small')}>
      <Icon size={small ? 18 : 23} strokeWidth={1.85} />
    </div>
  );
}
export function SubjectTile({
  subject,
  count,
  done = 0,
}: {
  subject: NodeCard;
  count: number;
  done?: number;
}) {
  return (
    <Link to={'/pelajaran/' + subject.id} className="subject-tile">
      <SubjectIcon subject={subject} />
      <h3>{subject.title}</h3>
      <span>{count} materi</span>
      <div className="subject-foot">
        <div className="bar">
          <i className={subject.theme} style={{ width: (count ? (done / count) * 100 : 0) + '%' }} />
        </div>
        <ArrowRight size={15} />
      </div>
    </Link>
  );
}
export function ProgressBar({ value, ...props }: { value: number } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className="bar"
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Progres"
      {...props}
    >
      <i style={{ width: Math.min(100, value) + '%' }} />
    </div>
  );
}

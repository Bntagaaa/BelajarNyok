import type {
  Audit,
  Content,
  Media,
  Profile,
  Progress,
  Question,
  Quiz,
  Revision,
  Attempt,
} from '../shared/model.ts';

export type Credential = { id: string; hash: string; profileId: string };
export type Session = { id: string; profileId: string; expires: number };
export type AttemptRecord = Attempt & { key: Question[]; partial: boolean; quizSnapshot: Quiz };
export type OAuthRecord = {
  id: string;
  kind: 'client' | 'consent' | 'code' | 'access' | 'refresh';
  expires: number;
  clientId?: string;
  authMethod?: 'none' | 'client_secret_post' | 'client_secret_basic';
  secretHash?: string;
  redirects?: string[];
  name?: string;
  redirect?: string;
  challenge?: string;
  resource?: string;
  scope?: string;
  state?: string;
  userId?: string;
  family?: string;
};
export type Data = {
  content: Content;
  questions: Question;
  quizzes: Quiz;
  profiles: Profile;
  progress: Progress;
  attempts: AttemptRecord;
  bookmarks: { id: string; userId: string; lessonId: string };
  cards: { id: string; userId: string; lessonId: string; blockId: string; reviewedAt: string };
  revisions: Revision;
  media: Media;
  audit: Audit;
  credentials: Credential;
  sessions: Session;
  oauth: OAuthRecord;
  idempotency: { id: string; hash: string; result: unknown };
  rate: { id: string; count: number; expires: number };
};
export type Table = keyof Data;
export type Filter = {
  ids?: string[];
  before?: { field: string; value: string };
  eq?: Record<string, string | number | boolean | null>;
  limit?: number;
  offset?: number;
  sort?: string;
  desc?: boolean;
};
export type Change = { table: Table; id: string; data?: Data[Table]; expected?: Data[Table] | null };
export type BlobStore = {
  put: (id: string, data: Uint8Array, mime: string) => Promise<void>;
  get: (id: string) => Promise<Response | null>;
  remove: (id: string) => Promise<void>;
};
export interface Store {
  get<K extends Table>(table: K, id: string): Promise<Data[K] | null>;
  list<K extends Table>(table: K, filter?: Filter): Promise<Data[K][]>;
  commit(changes: Change[]): Promise<void>;
}
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export type Env = {
  store: Store;
  blobs: BlobStore;
  origin: string;
  frontend: string;
  supabaseUrl?: string;
  anonKey?: string;
  demo?: boolean;
  production?: boolean;
};
export function put<K extends Table>(table: K, data: Data[K], expected?: Data[K] | null): Change {
  return { table, id: data.id, data, expected };
}
export function remove<K extends Table>(table: K, record: Data[K]): Change {
  return { table, id: record.id, expected: record };
}
export async function required<K extends Table>(store: Store, table: K, id: string): Promise<Data[K]> {
  const record = await store.get(table, id);
  if (!record) throw new ApiError(404, 'Data tidak ditemukan.');
  return record;
}
export const TOKEN = () => crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '');
export async function digest(value: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

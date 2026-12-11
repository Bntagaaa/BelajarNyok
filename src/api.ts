import type { Content, Profile, Progress, Attempt } from '../shared/model';
import type { SupabaseClient } from '@supabase/supabase-js';
export type NodeCard = Omit<Content, 'blocks'>;
export type QuizCard = {
  id: string;
  chapterId: string;
  title: string;
  description: string;
  count: number;
  duration: number;
  threshold: number;
  opensAt: string | null;
  closesAt: string | null;
};
export type Stats = {
  mastery: { chapterId: string; indicator: string; score: number }[];
  progress: Progress[];
  attempts: Pick<
    Attempt,
    'id' | 'title' | 'quizId' | 'mode' | 'score' | 'submittedAt' | 'startedAt' | 'weak' | 'threshold'
  >[];
  bookmarks: string[];
  cards: { blockId: string; lessonId: string }[];
};
export type Config = { demo: boolean; supabaseUrl?: string; anonKey?: string };
const base = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
let configPromise: Promise<Config> | null = null;
let supabasePromise: Promise<SupabaseClient> | null = null;
const sessionKey = 'bny-session';
export const getConfig = () =>
  (configPromise ??= fetch(base + '/api/config').then(async (r) => {
    if (!r.ok) throw new Error('Konfigurasi belum tersedia.');
    return r.json();
  }));
export function supabase(config: Config) {
  return (supabasePromise ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(config.supabaseUrl!, config.anonKey!, { auth: { flowType: 'pkce' } }),
  ));
}
export function asset(url: string) {
  return url.startsWith('/api/') ? base + url : url;
}
async function access() {
  const config = await getConfig();
  if (config.demo) return localStorage.getItem(sessionKey);
  return (await (await supabase(config)).auth.getSession()).data.session?.access_token ?? null;
}
export async function api<T>(
  url: string,
  method = 'GET',
  payload?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const token = await access();
  const headers = new Headers();
  if (token) headers.set('Authorization', 'Bearer ' + token);
  if (payload !== undefined && !(payload instanceof FormData))
    headers.set('Content-Type', 'application/json');
  const r = await fetch(base + url, {
    method,
    signal,
    headers,
    body: payload === undefined ? undefined : payload instanceof FormData ? payload : JSON.stringify(payload),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.error_description ?? data?.error ?? 'Layanan sementara tidak tersedia.');
  return data as T;
}
export async function signIn(
  mode: 'guest' | 'login' | 'register' | 'google',
  data?: { email: string; password: string; name?: string },
  next = '/',
) {
  const config = await getConfig();
  if (config.demo) {
    const result = await api<{ token: string; profile: Profile }>('/api/auth/' + mode, 'POST', data);
    localStorage.setItem(sessionKey, result.token);
    return result.profile;
  }
  const { auth } = await supabase(config);
  const redirectTo = window.location.origin + (/^\/(?![\/\\])/.test(next) ? next : '/');
  if (mode === 'google') {
    const { error } = await auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
    if (error) throw error;
    return null;
  }
  if (!data || mode === 'guest') throw new Error('Masuk untuk menyimpan progres.');
  const result =
    mode === 'register'
      ? await auth.signUp({
          email: data.email,
          password: data.password,
          options: { data: { full_name: data.name }, emailRedirectTo: redirectTo },
        })
      : await auth.signInWithPassword(data);
  if (result.error) throw result.error;
  return result.data.session ? api<Profile>('/api/me') : null;
}
export async function signOut() {
  const config = await getConfig();
  if (config.demo) {
    await api('/api/auth/logout', 'POST');
    localStorage.removeItem(sessionKey);
  } else await (await supabase(config)).auth.signOut();
}

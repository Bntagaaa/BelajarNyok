import { api } from './api.ts';
import { submitExpired } from './domain.ts';
import { ApiError } from './store.ts';
import type { Env, Store, Data, Table, Filter } from './store.ts';

type Bindings = {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  FRONTEND_ORIGIN: string;
  PUBLIC_ORIGIN: string;
};
const mediaPath = '/storage/v1/object/belajarnyok-media/';
function bindings(vars: Bindings) {
  const {
    SUPABASE_URL: url,
    SUPABASE_ANON_KEY: anonKey,
    SUPABASE_SERVICE_ROLE_KEY: key,
    FRONTEND_ORIGIN: frontend,
    PUBLIC_ORIGIN: origin,
  } = vars;
  if (!url || !key || !anonKey || !frontend || !origin) return null;
  const headers = { Authorization: 'Bearer ' + key, apikey: key };
  async function rpc<T>(name: string, payload: unknown): Promise<T> {
    const r = await fetch(url + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!r.ok) {
      if (r.status === 409) throw new ApiError(409, 'Data telah berubah. Muat ulang dan coba lagi.');
      console.error('Supabase RPC error', name, r.status);
      throw new ApiError(503, 'Penyimpanan sementara tidak tersedia.');
    }
    return (r.status === 204 ? null : await r.json()) as T;
  }
  const store: Store = {
    get<K extends Table>(table: K, id: string) {
      return rpc<Data[K] | null>('bny_get', { collection: table, record_id: id });
    },
    list<K extends Table>(table: K, filter: Filter = {}) {
      return rpc<Data[K][]>('bny_list', { collection: table, filters: filter });
    },
    async commit(changes) {
      await rpc('bny_commit', { changes: changes.map((c) => ({ ...c, guard: c.expected !== undefined })) });
    },
  };
  const env: Env = {
    origin,
    frontend,
    store,
    supabaseUrl: url,
    anonKey,
    production: true,
    blobs: {
      async put(id, data, mime) {
        const r = await fetch(url + mediaPath + id, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': mime },
          body: data as BodyInit,
        });
        if (!r.ok) throw new ApiError(503, 'Penyimpanan berkas sementara tidak tersedia.');
      },
      async get(id) {
        const r = await fetch(url + mediaPath + id, { headers });
        return r.ok ? r : null;
      },
      async remove(id) {
        await fetch(url + mediaPath + id, { method: 'DELETE', headers });
      },
    },
  };
  return { env, rpc };
}
export default {
  async fetch(request: Request, vars: Bindings) {
    const runtime = bindings(vars);
    return runtime
      ? api(request, runtime.env)
      : new Response('Runtime configuration missing.', { status: 503 });
  },
  async scheduled(event: { cron: string }, vars: Bindings) {
    const runtime = bindings(vars);
    if (!runtime) return;
    if (event.cron === '0 * * * *') await runtime.rpc('bny_cleanup', {});
    else await submitExpired(runtime.env);
  },
};

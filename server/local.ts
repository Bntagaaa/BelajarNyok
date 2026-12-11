import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, stat, writeFile, unlink } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { join, resolve, extname } from 'node:path';
import { Readable } from 'node:stream';
import { api } from './api.ts';
import { seed } from './seed.ts';
import { submitExpired } from './domain.ts';
import { seedAdmin } from './auth.ts';
import { ApiError } from './store.ts';
import type { Table, Data, Store, Env, Change, Filter } from './store.ts';

const port = Number(process.env.PORT ?? 3000);
const origin = process.env.BELAJARNYOK_ORIGIN ?? 'http://localhost:' + port;
const dir = resolve(process.env.BELAJARNYOK_DATA ?? '.local');
await mkdir(join(dir, 'media'), { recursive: true, mode: 0o700 });
const db = new DatabaseSync(join(dir, 'data.sqlite'));
db.exec(
  'PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS records (collection TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(collection,id));',
);
const one = db.prepare('SELECT data FROM records WHERE collection=? AND id=?');
const upsert = db.prepare(
  'INSERT INTO records VALUES(?,?,?) ON CONFLICT(collection,id) DO UPDATE SET data=excluded.data',
);
const drop = db.prepare('DELETE FROM records WHERE collection=? AND id=?');
const get = <K extends Table>(table: K, id: string) => {
  const row = one.get(table, id);
  return row ? (JSON.parse(String(row.data)) as Data[K]) : null;
};
const safeField = (field: string) => {
  if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(field)) throw new Error('Invalid field');
  return '$.' + field;
};
const store: Store = {
  async get(table, id) {
    return get(table, id);
  },
  async list<K extends Table>(table: K, f: Filter = {}): Promise<Data[K][]> {
    const terms = Object.entries(f.eq ?? {});
    const where =
      terms
        .map(([, value]) =>
          value === null ? ' AND json_extract(data,?) IS ?' : ' AND json_extract(data,?) = ?',
        )
        .join('') +
      (f.ids ? ' AND id IN (SELECT value FROM json_each(?))' : '') +
      (f.before ? ' AND json_extract(data,?) < ?' : '');
    const sort = f.sort ? 'json_extract(data,?) ' + (f.desc ? 'DESC' : 'ASC') + ', ' : '';
    const params = terms.flatMap(([key, val]) => [
      safeField(key),
      typeof val === 'boolean' ? Number(val) : val,
    ]);
    const rows = db
      .prepare(
        'SELECT data FROM records WHERE collection=?' + where + ' ORDER BY ' + sort + 'id LIMIT ? OFFSET ?',
      )
      .all(
        table,
        ...params,
        ...(f.ids ? [JSON.stringify(f.ids)] : []),
        ...(f.before ? [safeField(f.before.field), f.before.value] : []),
        ...(f.sort ? [safeField(f.sort)] : []),
        Math.min(f.limit ?? 100, 1000),
        f.offset ?? 0,
      );
    return rows.map((row) => JSON.parse(String(row.data)));
  },
  async commit(changes: Change[]) {
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const c of changes) {
        if (c.expected !== undefined && JSON.stringify(get(c.table, c.id)) !== JSON.stringify(c.expected))
          throw new ApiError(409, 'Data telah berubah. Muat ulang dan coba lagi.');
        if (c.data === undefined) drop.run(c.table, c.id);
        else upsert.run(c.table, c.id, JSON.stringify(c.data));
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  },
};
const env: Env = {
  store,
  origin,
  frontend: origin,
  demo: true,
  blobs: {
    async put(id, bytes) {
      await writeFile(join(dir, 'media', id), bytes, { mode: 0o600 });
    },
    async get(id) {
      try {
        return new Response((await readFile(join(dir, 'media', id))) as BodyInit);
      } catch {
        return null;
      }
    },
    async remove(id) {
      await unlink(join(dir, 'media', id));
    },
  },
};
await seed(store);
if (process.env.BELAJARNYOK_DEMO_ADMIN_PASSWORD)
  await seedAdmin(
    env,
    process.env.BELAJARNYOK_DEMO_ADMIN_EMAIL ?? 'admin@belajarnyok.test',
    process.env.BELAJARNYOK_DEMO_ADMIN_PASSWORD,
  );
setInterval(() => {
  const filter = db.prepare(
    "DELETE FROM records WHERE collection IN ('rate','sessions','oauth') AND CAST(json_extract(data,'$.expires') AS INTEGER) < ?",
  );
  filter.run(Date.now() - 86400000);
}, 3600000).unref();

setInterval(() => void submitExpired(env).catch(console.error), 30000).unref();

const production = process.argv.includes('--production');
const vite = production
  ? null
  : await (
      await import('vite')
    ).createServer({ server: { middlewareMode: true, allowedHosts: true }, appType: 'spa' });
const mimes: Record<string, string> = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.html': 'text/html; charset=utf-8',
};
const staticRoot = resolve('dist');
const staticHeaders = production
  ? Object.fromEntries(
      (await readFile(join(staticRoot, '_headers'), 'utf8'))
        .split('\n')
        .filter((line) => line.startsWith('  '))
        .map((line) => {
          const delimiter = line.indexOf(':');
          return [line.slice(0, delimiter).trim(), line.slice(delimiter + 1).trim()];
        }),
    )
  : {};
const http = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', origin);
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname === '/mcp' ||
    url.pathname.startsWith('/oauth/') ||
    url.pathname.startsWith('/.well-known/')
  ) {
    try {
      const method = req.method ?? 'GET';
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers))
        if (v) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
      const result = await api(
        new Request(url, {
          method,
          headers,
          ...(['GET', 'HEAD', 'OPTIONS'].includes(method)
            ? {}
            : { body: Readable.toWeb(req) as BodyInit, duplex: 'half' }),
        } as RequestInit),
        env,
      );
      res.writeHead(result.status, Object.fromEntries(result.headers));
      if (result.body) Readable.fromWeb(result.body as Parameters<typeof Readable.fromWeb>[0]).pipe(res);
      else res.end();
    } catch (e) {
      console.error(e);
      res.writeHead(500).end();
    }
    return;
  }
  if (vite) {
    vite.middlewares(req, res);
    return;
  }
  let filename = resolve(staticRoot, '.' + url.pathname);
  if (!filename.startsWith(staticRoot + '/') || !(await stat(filename).catch(() => null))?.isFile())
    filename = join(staticRoot, 'index.html');
  res.writeHead(200, {
    'Content-Type': mimes[extname(filename)] ?? 'application/octet-stream',
    ...staticHeaders,
    'Cache-Control': url.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  createReadStream(filename)
    .on('error', () => res.end())
    .pipe(res);
});
http.listen(port, '0.0.0.0', () => console.log('BelajarNyok listening on ' + port));

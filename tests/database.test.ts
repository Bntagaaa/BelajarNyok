import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
const db = new PGlite();
describe('Supabase migration on PostgreSQL', () => {
  beforeAll(async () => {
    await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
    await db.exec(await readFile('supabase/migrations/202612110001_core.sql', 'utf8'));
  }, 30000);
  afterAll(() => db.close());
  const commit = (v: unknown) => db.query('select public.bny_commit($1::jsonb)', [JSON.stringify(v)]);
  it('applies the migration and denies reads to student database credentials', async () => {
    const r = await db.query<{ rpc: boolean; rls: boolean; table_read: boolean }>(`select
    has_function_privilege('authenticated','public.bny_get(text,text)','execute') rpc,
    (select relrowsecurity from pg_class where oid='bny.questions'::regclass) rls,
    has_table_privilege('authenticated','bny.questions','select') table_read`);
    expect(r.rows[0]).toEqual({ rpc: false, rls: true, table_read: false });
  });
  it('commits records atomically, preserves FK links and rejects stale overwrites', async () => {
    const parent = { id: 'sma', kind: 'level', order: 0 },
      child = { id: 'xi', kind: 'grade', parentId: 'sma', order: 1 };
    await commit([
      { table: 'content', id: 'xi', data: child, guard: true, expected: null },
      { table: 'content', id: 'sma', data: parent, guard: true, expected: null },
    ]);
    await expect(
      commit([{ table: 'content', id: 'sma', guard: true, expected: null, data: { ...parent, order: 3 } }]),
    ).rejects.toThrow('Record changed');
    await expect(
      commit([{ table: 'content', id: 'no', data: { id: 'no', parentId: 'missing' } }]),
    ).rejects.toThrow(/violates foreign key/);
    const result = await db.query<{ data: unknown[] }>("select public.bny_list('content',$1::jsonb) data", [
      JSON.stringify({ eq: { parentId: 'sma' }, sort: 'order' }),
    ]);
    expect(result.rows[0]?.data).toEqual([child]);
  });
  it('combines ID filters, null equality, and deadline ordering for scheduled submissions', async () => {
    await commit([
      {
        table: 'audit',
        id: 'past',
        data: { id: 'past', expiresAt: '2026-01-01T00:00:00Z', submittedAt: null },
      },
      {
        table: 'audit',
        id: 'future',
        data: { id: 'future', expiresAt: '2026-12-30T00:00:00Z', submittedAt: null },
      },
      {
        table: 'audit',
        id: 'submitted',
        data: { id: 'submitted', expiresAt: '2026-01-01T00:00:00Z', submittedAt: '2026-01-01T00:01:00Z' },
      },
    ]);
    const result = await db.query<{ data: { id: string }[] }>(
      "select public.bny_list('audit',$1::jsonb) data",
      [
        JSON.stringify({
          ids: ['past', 'future', 'submitted'],
          eq: { submittedAt: null },
          before: { field: 'expiresAt', value: '2026-11-01T00:00:00Z' },
          sort: 'expiresAt',
        }),
      ],
    );
    expect(result.rows[0]?.data.map((record) => record.id)).toEqual(['past']);
  });
});

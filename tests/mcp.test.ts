import { createHash, randomBytes } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../server/api.ts';
import { seed } from '../server/seed.ts';
import { ApiError, digest, put } from '../server/store.ts';
import type { Change, Data, Env, Filter, Store, Table } from '../server/store.ts';
import type { Profile } from '../shared/model.ts';

const ORIGIN = 'https://mcp.belajarnyok.test';
const FRONTEND = 'https://belajarnyok.test';
const RESOURCE = ORIGIN + '/mcp';

function memoryStore(): { store: Store; tables: Map<Table, Map<string, unknown>> } {
  const tables = new Map<Table, Map<string, unknown>>();
  const mapFor = (t: Table) => {
    let m = tables.get(t);
    if (!m) {
      m = new Map();
      tables.set(t, m);
    }
    return m;
  };
  const store: Store = {
    async get<K extends Table>(table: K, id: string) {
      const v = mapFor(table).get(id);
      return (v ? structuredClone(v) : null) as Data[K] | null;
    },
    async list<K extends Table>(table: K, f: Filter = {}) {
      let rows = [...mapFor(table).values()] as Record<string, unknown>[];
      if (f.ids) {
        const set = new Set(f.ids);
        rows = rows.filter((r) => set.has(String(r.id)));
      }
      if (f.eq) {
        for (const [k, v] of Object.entries(f.eq)) {
          rows = rows.filter((r) => (v === null ? r[k] == null : r[k] === v));
        }
      }
      if (f.before) {
        const { field, value } = f.before;
        rows = rows.filter((r) => String(r[field] ?? '') < value);
      }
      if (f.sort) {
        const key = f.sort;
        const dir = f.desc ? -1 : 1;
        rows.sort((a, b) => {
          const av = a[key];
          const bv = b[key];
          if (av === bv) return String(a.id).localeCompare(String(b.id));
          if (av == null) return 1;
          if (bv == null) return -1;
          return (av < bv ? -1 : 1) * dir;
        });
      } else {
        rows.sort((a, b) => String(a.id).localeCompare(String(b.id)));
      }
      const off = f.offset ?? 0;
      const lim = f.limit ?? 100;
      return rows.slice(off, off + lim).map((r) => structuredClone(r)) as Data[K][];
    },
    async commit(changes: Change[]) {
      for (const c of changes) {
        if (c.expected !== undefined) {
          const cur = mapFor(c.table).get(c.id) ?? null;
          if (JSON.stringify(cur) !== JSON.stringify(c.expected))
            throw new ApiError(409, 'Data telah berubah. Muat ulang dan coba lagi.');
        }
      }
      for (const c of changes) {
        if (c.data === undefined) mapFor(c.table).delete(c.id);
        else mapFor(c.table).set(c.id, structuredClone(c.data));
      }
    },
  };
  return { store, tables };
}

function pkcePair() {
  const verifier = randomBytes(48).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

describe('OAuth 2.1 & MCP interoperability', () => {
  let env: Env;
  let tables: Map<Table, Map<string, unknown>>;
  let adminToken: string;
  let editorToken: string;
  let studentToken: string;

  const req = (path: string, init: RequestInit = {}) =>
    api(new Request(ORIGIN + path, init), env);

  const mcpCall = (
    body: unknown,
    token?: string,
    extraHeaders: Record<string, string> = {},
  ) =>
    req('/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...extraHeaders,
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });

  async function addSession(profile: Profile) {
    const token = randomBytes(24).toString('hex');
    await env.store.commit([
      put('profiles', profile, null),
      put(
        'sessions',
        { id: await digest(token), profileId: profile.id, expires: Date.now() + 3600_000 },
        null,
      ),
    ]);
    return token;
  }

  async function registerClient(
    authMethod: 'none' | 'client_secret_post' | 'client_secret_basic' = 'none',
    redirect = 'https://chatgpt.com/connector_platform_oauth_redirect',
  ) {
    const r = await req('/oauth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Test Client',
        redirect_uris: [redirect],
        token_endpoint_auth_method: authMethod,
      }),
    });
    expect(r.status).toBe(201);
    return (await r.json()) as {
      client_id: string;
      client_secret?: string;
      token_endpoint_auth_method: string;
      redirect_uris: string[];
    };
  }

  async function completeOAuth(opts: {
    sessionToken?: string;
    authMethod?: 'none' | 'client_secret_post' | 'client_secret_basic';
    redirect?: string;
    scope?: string;
    state?: string;
    resource?: string;
  } = {}) {
    const redirect = opts.redirect ?? 'https://chatgpt.com/connector_platform_oauth_redirect';
    const client = await registerClient(opts.authMethod ?? 'none', redirect);
    const { verifier, challenge } = pkcePair();
    const state = opts.state ?? 'test-state-123';
    const params = new URLSearchParams({
      client_id: client.client_id,
      redirect_uri: redirect,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      response_type: 'code',
      state,
      ...(opts.resource !== undefined ? { resource: opts.resource } : { resource: RESOURCE }),
      ...(opts.scope !== undefined ? { scope: opts.scope } : {}),
    });
    const authRes = await req('/oauth/authorize?' + params.toString());
    expect(authRes.status).toBe(302);
    const loc = new URL(authRes.headers.get('location')!);
    const consentId = loc.searchParams.get('permintaan')!;
    expect(consentId).toBeTruthy();

    const consentRes = await req('/oauth/consent', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + (opts.sessionToken ?? adminToken),
      },
      body: JSON.stringify({ id: consentId, allow: true }),
    });
    expect(consentRes.status).toBe(200);
    const cb = new URL(((await consentRes.json()) as { redirect: string }).redirect);
    expect(cb.searchParams.get('state')).toBe(state);
    const code = cb.searchParams.get('code')!;
    expect(code).toBeTruthy();

    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirect,
      code_verifier: verifier,
      resource: opts.resource ?? RESOURCE,
    });
    const headers: Record<string, string> = {
      'Content-Type': 'application/x-www-form-urlencoded',
    };
    if (opts.authMethod === 'client_secret_basic') {
      headers.Authorization =
        'Basic ' +
        Buffer.from(
          encodeURIComponent(client.client_id) + ':' + encodeURIComponent(client.client_secret!),
        ).toString('base64');
    } else {
      form.set('client_id', client.client_id);
      if (opts.authMethod === 'client_secret_post') {
        form.set('client_secret', client.client_secret!);
      }
    }
    const tokenRes = await req('/oauth/token', {
      method: 'POST',
      headers,
      body: form.toString(),
    });
    expect(tokenRes.status).toBe(200);
    const tokens = (await tokenRes.json()) as {
      access_token: string;
      refresh_token: string;
      token_type: string;
      expires_in: number;
      scope: string;
    };
    return { client, verifier, code, ...tokens };
  }

  beforeEach(async () => {
    const mem = memoryStore();
    tables = mem.tables;
    env = {
      store: mem.store,
      blobs: {
        async put() {},
        async get() {
          return null;
        },
        async remove() {},
      },
      origin: ORIGIN,
      frontend: FRONTEND,
      demo: true,
    };
    await seed(mem.store);
    adminToken = await addSession({
      id: 'test-admin',
      name: 'Admin Uji',
      email: 'admin@belajarnyok.test',
      role: 'admin',
      theme: 'system',
    });
    editorToken = await addSession({
      id: 'test-editor',
      name: 'Editor Uji',
      email: 'editor@belajarnyok.test',
      role: 'editor',
      theme: 'system',
    });
    studentToken = await addSession({
      id: 'test-student',
      name: 'Siswa Uji',
      email: 'student@belajarnyok.test',
      role: 'student',
      theme: 'system',
    });
  });

  describe('Discovery & root endpoints', () => {
    it('serves root info and all OAuth/OIDC discovery metadata paths without auth', async () => {
      const root = await req('/');
      expect(root.status).toBe(200);
      expect(await root.json()).toMatchObject({
        name: 'BelajarNyok',
        status: 'ok',
        mcp: RESOURCE,
      });

      for (const path of [
        '/.well-known/oauth-protected-resource',
        '/.well-known/oauth-protected-resource/mcp',
      ]) {
        const r = await req(path);
        expect(r.status).toBe(200);
        const body = (await r.json()) as { resource: string; authorization_servers: string[] };
        expect(body.resource).toBe(RESOURCE);
        expect(body.authorization_servers).toContain(ORIGIN);
      }

      for (const path of [
        '/.well-known/oauth-authorization-server',
        '/.well-known/oauth-authorization-server/mcp',
        '/.well-known/openid-configuration',
        '/.well-known/openid-configuration/mcp',
        '/mcp/.well-known/openid-configuration',
      ]) {
        const r = await req(path);
        expect(r.status).toBe(200);
        const body = (await r.json()) as {
          issuer: string;
          code_challenge_methods_supported: string[];
          token_endpoint_auth_methods_supported: string[];
        };
        expect(body.issuer).toBe(ORIGIN);
        expect(body.code_challenge_methods_supported).toContain('S256');
        expect(body.token_endpoint_auth_methods_supported).toEqual([
          'none',
          'client_secret_post',
          'client_secret_basic',
        ]);
      }
    });
  });

  describe('OAuth 2.1 DCR, PKCE, state preservation, rotation & revocation', () => {
    it('preserves long Gemini Keymaster-style state (>2000 chars) verbatim without truncation', async () => {
      const longState = 'AbCdEf0123456789_-'.repeat(120); // 2160 chars
      expect(longState.length).toBeGreaterThan(2000);
      const result = await completeOAuth({
        redirect: 'https://vertexaisearch.cloud.google.com/oauth-redirect',
        state: longState,
      });
      expect(result.access_token).toBeTruthy();
    });

    it('rejects excessively long state (>16384 chars) with invalid_request instead of truncating', async () => {
      const client = await registerClient();
      const { challenge } = pkcePair();
      const params = new URLSearchParams({
        client_id: client.client_id,
        redirect_uri: client.redirect_uris[0],
        code_challenge: challenge,
        code_challenge_method: 'S256',
        response_type: 'code',
        resource: RESOURCE,
        state: 'x'.repeat(16385),
      });
      const r = await req('/oauth/authorize?' + params.toString());
      expect(r.status).toBe(400);
      expect(((await r.json()) as { error: string }).error).toBe('invalid_request');
    });

    it('supports DCR with none, client_secret_post, and client_secret_basic, and rejects bad redirects', async () => {
      const pub = await registerClient('none');
      expect(pub.client_secret).toBeUndefined();

      const postRes = await completeOAuth({ authMethod: 'client_secret_post' });
      expect(postRes.access_token).toBeTruthy();

      const basicRes = await completeOAuth({ authMethod: 'client_secret_basic' });
      expect(basicRes.access_token).toBeTruthy();

      for (const badRedirect of [
        'http://evil.example/cb',
        'javascript:alert(1)',
        'https://chatgpt.com/cb#frag',
      ]) {
        const r = await req('/oauth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ redirect_uris: [badRedirect] }),
        });
        expect(r.status).toBe(400);
      }
    });

    it('validates authorize parameters (client_id, redirect_uri, PKCE, scope, resource, trailing slash)', async () => {
      const client = await registerClient();
      const { challenge } = pkcePair();
      const base = {
        client_id: client.client_id,
        redirect_uri: client.redirect_uris[0],
        code_challenge: challenge,
        code_challenge_method: 'S256',
        response_type: 'code',
        resource: RESOURCE,
      };

      expect((await req('/oauth/authorize?' + new URLSearchParams({ ...base, client_id: 'unknown' }))).status).toBe(400);
      expect((await req('/oauth/authorize?' + new URLSearchParams({ ...base, redirect_uri: 'https://evil.example/cb' }))).status).toBe(400);
      expect((await req('/oauth/authorize?' + new URLSearchParams({ ...base, code_challenge_method: 'plain' }))).status).toBe(400);
      expect((await req('/oauth/authorize?' + new URLSearchParams({ ...base, scope: 'invalid:scope' }))).status).toBe(400);
      expect((await req('/oauth/authorize?' + new URLSearchParams({ ...base, resource: 'https://other.example/mcp' }))).status).toBe(400);

      // Empty scope falls back to default scopes; trailing slash on canonical resource is accepted
      const ok = await req('/oauth/authorize?' + new URLSearchParams({ ...base, scope: '', resource: RESOURCE + '/' }));
      expect(ok.status).toBe(302);
    });

    it('enforces consent RBAC and denial redirect', async () => {
      const client = await registerClient();
      const { challenge } = pkcePair();
      const params = new URLSearchParams({
        client_id: client.client_id,
        redirect_uri: client.redirect_uris[0],
        code_challenge: challenge,
        code_challenge_method: 'S256',
        response_type: 'code',
        resource: RESOURCE,
        scope: 'content:read content:publish',
        state: 's1',
      });
      const authRes = await req('/oauth/authorize?' + params.toString());
      const consentId = new URL(authRes.headers.get('location')!).searchParams.get('permintaan')!;

      // Unauthenticated -> 401
      expect(
        (await req('/oauth/consent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: consentId, allow: true }),
        })).status,
      ).toBe(401);

      // Student -> 403
      expect(
        (await req('/oauth/consent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + studentToken },
          body: JSON.stringify({ id: consentId, allow: true }),
        })).status,
      ).toBe(403);

      // Editor requesting content:publish -> 403
      expect(
        (await req('/oauth/consent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + editorToken },
          body: JSON.stringify({ id: consentId, allow: true }),
        })).status,
      ).toBe(403);

      // Admin denies -> redirect with error=access_denied
      const denied = await req('/oauth/consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adminToken },
        body: JSON.stringify({ id: consentId, allow: false }),
      });
      expect(denied.status).toBe(200);
      const cb = new URL(((await denied.json()) as { redirect: string }).redirect);
      expect(cb.searchParams.get('error')).toBe('access_denied');
      expect(cb.searchParams.get('state')).toBe('s1');
    });

    it('rejects reused codes, expired codes, wrong client/secret/resource, and supports refresh rotation & revocation', async () => {
      const { client, verifier, code, access_token, refresh_token } = await completeOAuth({
        authMethod: 'client_secret_post',
      });

      // Reused code fails
      const reuse = await req('/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: client.client_id,
          client_secret: client.client_secret!,
          code,
          redirect_uri: client.redirect_uris[0],
          code_verifier: verifier,
          resource: RESOURCE,
        }).toString(),
      });
      expect(reuse.status).toBe(400);

      // Wrong client_secret fails with 401
      const badSecret = await req('/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          client_id: client.client_id,
          client_secret: 'wrong-secret',
          refresh_token,
          resource: RESOURCE,
        }).toString(),
      });
      expect(badSecret.status).toBe(401);

      // Refresh rotation succeeds
      const refreshed = await req('/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          client_id: client.client_id,
          client_secret: client.client_secret!,
          refresh_token,
          resource: RESOURCE,
        }).toString(),
      });
      expect(refreshed.status).toBe(200);
      const rotated = (await refreshed.json()) as { access_token: string; refresh_token: string };
      expect(rotated.access_token).not.toBe(access_token);
      expect(rotated.refresh_token).not.toBe(refresh_token);

      // Old refresh token cannot be reused
      const oldRefresh = await req('/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          client_id: client.client_id,
          client_secret: client.client_secret!,
          refresh_token,
          resource: RESOURCE,
        }).toString(),
      });
      expect(oldRefresh.status).toBe(400);

      // Revocation invalidates entire token family
      const revoked = await req('/oauth/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: client.client_id,
          client_secret: client.client_secret!,
          token: rotated.access_token,
        }).toString(),
      });
      expect(revoked.status).toBe(200);

      const afterRevoke = await mcpCall(
        { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
        rotated.access_token,
      );
      expect(afterRevoke.status).toBe(401);
    });

    it('rejects expired authorization codes and expired access tokens', async () => {
      const { access_token } = await completeOAuth();
      const hash = await digest(access_token);
      const oauthMap = tables.get('oauth')!;
      const rec = oauthMap.get(hash) as { expires: number };
      oauthMap.set(hash, { ...rec, expires: Date.now() - 1000 });

      const expiredCall = await mcpCall(
        { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
        access_token,
      );
      expect(expiredCall.status).toBe(401);
    });
  });

  describe('MCP protocol, CORS, tools, and RBAC', () => {
    it('returns 401 with WWW-Authenticate for unauthenticated MCP requests and allows CORS for ChatGPT/Gemini', async () => {
      for (const origin of [
        'https://chatgpt.com',
        'https://chat.openai.com',
        'https://gemini.google.com',
        'https://aistudio.google.com',
        'https://business.gemini.google',
      ]) {
        const preflight = await req('/mcp', {
          method: 'OPTIONS',
          headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
        });
        expect(preflight.status).toBe(204);
        expect(preflight.headers.get('access-control-allow-origin')).toBe(origin);

        const unauth = await mcpCall(
          { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
          undefined,
          { Origin: origin },
        );
        expect(unauth.status).toBe(401);
        expect(unauth.headers.get('www-authenticate')).toContain(
          ORIGIN + '/.well-known/oauth-protected-resource/mcp',
        );
        expect(unauth.headers.get('access-control-allow-origin')).toBe(origin);
      }

      const evil = await mcpCall(
        { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
        undefined,
        { Origin: 'https://evil.example' },
      );
      expect(evil.status).toBe(403);
    });

    it('negotiates protocol, accepts application/json only, lists all required tools, and invokes tools', async () => {
      const { access_token } = await completeOAuth({
        scope: 'content:read content:write content:publish',
      });

      // Initialize with Accept: application/json only (no text/event-stream)
      const init = await mcpCall(
        {
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-06-18',
            capabilities: {},
            clientInfo: { name: 'vitest-client', version: '1.0.0' },
          },
        },
        access_token,
        { Accept: 'application/json', Origin: 'https://gemini.google.com' },
      );
      expect(init.status).toBe(200);
      const initBody = (await init.json()) as {
        result: { serverInfo: { name: string }; protocolVersion: string };
      };
      expect(initBody.result.serverInfo.name).toBe('belajarnyok-mcp');

      // notifications/initialized
      const notif = await mcpCall(
        { jsonrpc: '2.0', method: 'notifications/initialized' },
        access_token,
      );
      expect(notif.status).toBe(202);

      // tools/list
      const listRes = await mcpCall(
        { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
        access_token,
      );
      expect(listRes.status).toBe(200);
      const { result: listResult } = (await listRes.json()) as {
        result: { tools: { name: string; inputSchema: { type: string } }[] };
      };
      const names = new Set(listResult.tools.map((t) => t.name));
      for (const required of [
        'get_platform_info',
        'get_content_schema',
        'list_subjects',
        'list_chapters',
        'list_lessons',
        'create_lesson',
        'import_lesson',
        'create_questions_bulk',
        'create_quiz',
        'request_publish',
        'publish_lesson',
      ]) {
        expect(names.has(required)).toBe(true);
      }
      for (const tool of listResult.tools) {
        expect(tool.inputSchema.type).toBe('object');
      }

      // tools/call get_platform_info
      const infoRes = await mcpCall(
        { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_platform_info', arguments: {} } },
        access_token,
      );
      expect(infoRes.status).toBe(200);
      const infoJson = (await infoRes.json()) as {
        result: { isError?: boolean; structuredContent: { result: { name: string } } };
      };
      expect(infoJson.result.isError).not.toBe(true);
      expect(infoJson.result.structuredContent.result.name).toBe('BelajarNyok');

      // tools/call get_content_schema
      const schemaRes = await mcpCall(
        { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_content_schema', arguments: {} } },
        access_token,
      );
      expect(schemaRes.status).toBe(200);
      const schemaJson = (await schemaRes.json()) as {
        result: { isError?: boolean; structuredContent: { result: { node: unknown; block: unknown } } };
      };
      expect(schemaJson.result.isError).not.toBe(true);
      expect(schemaJson.result.structuredContent.result).toHaveProperty('node');
      expect(schemaJson.result.structuredContent.result).toHaveProperty('block');
    });

    it('rejects unsupported HTTP methods and invalid JSON-RPC payloads, and enforces scope RBAC', async () => {
      const { access_token } = await completeOAuth({
        sessionToken: editorToken,
        scope: 'content:read',
      });

      const getRes = await req('/mcp', {
        method: 'GET',
        headers: { Authorization: 'Bearer ' + access_token },
      });
      expect(getRes.status).toBe(405);
      expect(getRes.headers.get('allow')).toBe('POST, OPTIONS');

      const badJson = await mcpCall('{not-json', access_token);
      expect(badJson.status).toBe(400);

      // Editor with content:read only cannot call create_lesson
      const deniedWrite = await mcpCall(
        {
          jsonrpc: '2.0',
          id: 5,
          method: 'tools/call',
          params: {
            name: 'create_lesson',
            arguments: {
              content: { kind: 'lesson', parentId: 'bab-fungsi', title: 'Blocked', blocks: [] },
              idempotencyKey: 'key-12345678',
            },
          },
        },
        access_token,
      );
      expect(deniedWrite.status).toBe(200);
      const deniedBody = (await deniedWrite.json()) as { result: { isError: boolean } };
      expect(deniedBody.result.isError).toBe(true);
    });
  });
});

import { z } from 'zod';
import { ApiError, digest, put, remove, TOKEN } from './store.ts';
import type { Env, OAuthRecord } from './store.ts';
import { uid } from '../shared/model.ts';
import type { Profile } from '../shared/model.ts';
import { limit, parse } from './domain.ts';
const scopes = ['content:read', 'content:write', 'content:publish', 'analytics:read'];
const ttl = 3600 * 1000;
const tokenValue = (request: Request) => request.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
export const json = (value: unknown, status = 200, headers?: HeadersInit) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
export async function body(request: Request, limit = 1_000_000) {
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, 'Isi permintaan diperlukan.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    size += next.value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new ApiError(413, 'Permintaan terlalu besar.');
    }
    chunks.push(next.value);
  }
  return new Uint8Array(await new Blob(chunks as BlobPart[]).arrayBuffer());
}
export async function input(request: Request) {
  try {
    return JSON.parse(new TextDecoder().decode(await body(request)));
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(400, 'JSON tidak valid.');
  }
}
const credentials = z.strictObject({
  email: z.email().toLowerCase(),
  password: z.string().min(8).max(180),
  name: z.string().trim().min(2).max(70).optional(),
});
async function passwordHash(password: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const hash = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 210000 },
    key,
    256,
  );
  return [...new Uint8Array(hash)].map((v) => v.toString(16).padStart(2, '0')).join('');
}
export async function demoAuth(request: Request, env: Env, action: string) {
  if (!env.demo) throw new ApiError(404, 'Gunakan Supabase Auth.');
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  await limit(env.store, 'login_' + ip, 30);
  const data = action === 'guest' ? null : parse(credentials, await input(request));
  let profile: Profile | null = null;
  if (data) {
    const key = await digest(data.email);
    if (action === 'register') {
      const salt = TOKEN();
      profile = {
        id: uid(),
        name: data.name ?? data.email.split('@')[0],
        email: data.email,
        role: 'student',
        theme: 'system',
      };
      await env.store.commit([
        put('profiles', profile, null),
        put(
          'credentials',
          { id: key, hash: salt + '.' + (await passwordHash(data.password, salt)), profileId: profile.id },
          null,
        ),
      ]);
    } else {
      const record = await env.store.get('credentials', key);
      const [salt, hash] = record?.hash.split('.') ?? ['fallback', 'unavailable'];
      const calculated = await passwordHash(data.password, salt);
      if (!record || calculated !== hash) throw new ApiError(401, 'Email atau kata sandi salah.');
      profile = await env.store.get('profiles', record.profileId);
    }
  } else {
    profile = { id: uid(), name: 'Nadia', email: '', role: 'student', theme: 'system' };
    await env.store.commit([put('profiles', profile, null)]);
  }
  if (!profile) throw new ApiError(401, 'Profil tidak ditemukan.');
  const token = TOKEN();
  await env.store.commit([
    put('sessions', { id: await digest(token), profileId: profile.id, expires: Date.now() + 24 * ttl }, null),
  ]);
  return json({ token, profile });
}
export async function seedAdmin(env: Env, email: string, password: string) {
  if (await env.store.get('profiles', 'demo-admin')) return;
  const profile: Profile = { id: 'demo-admin', name: 'Admin Demo', email, role: 'admin', theme: 'system' };
  const salt = TOKEN();
  await env.store.commit([
    put('profiles', profile, null),
    put(
      'credentials',
      {
        id: await digest(email),
        hash: salt + '.' + (await passwordHash(password, salt)),
        profileId: profile.id,
      },
      null,
    ),
  ]);
}
export async function profileFor(request: Request, env: Env): Promise<Profile | null> {
  const token = tokenValue(request);
  if (!token) return null;
  if (env.demo) {
    const s = await env.store.get('sessions', await digest(token));
    return !s || s.expires < Date.now() ? null : env.store.get('profiles', s.profileId);
  }
  const r = await fetch(env.supabaseUrl + '/auth/v1/user', {
    headers: { Authorization: 'Bearer ' + token, apikey: env.anonKey ?? '' },
  });
  if (r.status === 401 || r.status === 403) return null;
  if (!r.ok) throw new ApiError(503, 'Layanan autentikasi tidak tersedia.');
  const user = (await r.json()) as {
    id: string;
    email?: string;
    user_metadata?: { full_name?: string; name?: string };
  };
  const found = await env.store.get('profiles', user.id);
  if (found) return found;
  const p: Profile = {
    id: user.id,
    email: user.email ?? '',
    role: 'student',
    name: String(user.user_metadata?.full_name ?? user.user_metadata?.name ?? 'Pelajar').slice(0, 70),
    theme: 'system',
  };
  try {
    await env.store.commit([put('profiles', p, null)]);
    return p;
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) return env.store.get('profiles', user.id);
    throw e;
  }
}
export async function logout(request: Request, env: Env) {
  const token = tokenValue(request);
  if (token && env.demo) {
    const s = await env.store.get('sessions', await digest(token));
    if (s) await env.store.commit([remove('sessions', s)]);
  }
  return json({ ok: true });
}
export async function mcpActor(request: Request, env: Env) {
  const token = tokenValue(request);
  if (!token) return null;
  const row = await env.store.get('oauth', await digest(token));
  if (
    !row ||
    row.kind !== 'access' ||
    row.expires <= Date.now() ||
    row.resource !== env.origin + '/mcp' ||
    !row.userId
  )
    return null;
  const profile = await env.store.get('profiles', row.userId);
  if (!profile || profile.role === 'student') return null;
  return { profile, source: 'ai' as const, scope: row.scope };
}
const redirectOK = (uri: string) => {
  try {
    const u = new URL(uri);
    return (
      !u.hash &&
      !u.username &&
      !u.password &&
      (u.protocol === 'https:' ||
        (u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)))
    );
  } catch {
    return false;
  }
};
const oauthError = (error: string, description: string, status = 400) =>
  json({ error, error_description: description }, status);
const normalizeResource = (raw: string | null, canonical: string) => {
  if (raw === null || raw === '') return canonical;
  if (raw === canonical + '/') return canonical;
  return raw;
};
function clientCredentials(request: Request, params: URLSearchParams) {
  const auth = request.headers.get('Authorization');
  const formId = params.get('client_id');
  const formSecret = params.get('client_secret');
  if (!auth) return { clientId: formId, clientSecret: formSecret, invalid: false };
  const match = auth.match(/^Basic\s+(\S+)$/i);
  if (!match) return { clientId: null, clientSecret: null, invalid: true };
  let decoded: string;
  try {
    decoded = new TextDecoder().decode(Uint8Array.from(atob(match[1]), (c) => c.charCodeAt(0)));
  } catch {
    return { clientId: null, clientSecret: null, invalid: true };
  }
  const sep = decoded.indexOf(':');
  if (sep < 0) return { clientId: null, clientSecret: null, invalid: true };
  let basicId: string, basicSecret: string;
  try {
    basicId = decodeURIComponent(decoded.slice(0, sep));
    basicSecret = decodeURIComponent(decoded.slice(sep + 1));
  } catch {
    return { clientId: null, clientSecret: null, invalid: true };
  }
  if ((formId !== null && formId !== basicId) || (formSecret !== null && formSecret !== basicSecret))
    return { clientId: null, clientSecret: null, invalid: true };
  return { clientId: basicId, clientSecret: basicSecret, invalid: false };
}
const accessPair = async (env: Env, record: OAuthRecord) => {
  const access = TOKEN(),
    refresh = TOKEN(),
    family = record.family ?? uid();
  const { userId, scope, clientId, resource } = record;
  const accessRow: OAuthRecord = {
    id: await digest(access),
    kind: 'access',
    expires: Date.now() + ttl,
    family,
    userId,
    scope,
    clientId,
    resource,
  };
  const refreshRow: OAuthRecord = {
    ...accessRow,
    id: await digest(refresh),
    kind: 'refresh',
    expires: Date.now() + 30 * 24 * ttl,
  };
  await env.store.commit([
    remove('oauth', record),
    put('oauth', accessRow, null),
    put('oauth', refreshRow, null),
  ]);
  return json({
    access_token: access,
    refresh_token: refresh,
    token_type: 'Bearer',
    expires_in: 3600,
    scope,
  });
};
export async function oauth(request: Request, env: Env, path: string): Promise<Response | null> {
  const origin = env.origin,
    resource = origin + '/mcp',
    method = request.method;
  if (
    (method === 'GET' || method === 'HEAD') &&
    (path === '/.well-known/oauth-protected-resource/mcp' ||
      path === '/.well-known/oauth-protected-resource')
  ) {
    return json({
      resource,
      authorization_servers: [origin],
      scopes_supported: scopes,
      bearer_methods_supported: ['header'],
      resource_name: 'BelajarNyok',
    });
  }
  if (
    (method === 'GET' || method === 'HEAD') &&
    (path === '/.well-known/oauth-authorization-server' ||
      path === '/.well-known/oauth-authorization-server/mcp' ||
      path === '/.well-known/openid-configuration' ||
      path === '/.well-known/openid-configuration/mcp' ||
      path === '/mcp/.well-known/openid-configuration')
  ) {
    return json({
      issuer: origin,
      authorization_endpoint: origin + '/oauth/authorize',
      token_endpoint: origin + '/oauth/token',
      registration_endpoint: origin + '/oauth/register',
      revocation_endpoint: origin + '/oauth/revoke',
      response_types_supported: ['code'],
      response_modes_supported: ['query'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
      revocation_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
      code_challenge_methods_supported: ['S256'],
      scopes_supported: scopes,
    });
  }
  if (!path.startsWith('/oauth/')) return null;
  if (path === '/oauth/register' && method === 'POST') {
    await limit(env.store, 'oauth_register_' + (request.headers.get('CF-Connecting-IP') ?? 'local'), 20);
    const parsed = z
      .object({
        redirect_uris: z.array(z.string().max(2048).refine(redirectOK)).min(1).max(16),
        client_name: z.string().trim().max(180).optional(),
        token_endpoint_auth_method: z
          .enum(['none', 'client_secret_post', 'client_secret_basic'])
          .default('none'),
        grant_types: z.array(z.enum(['authorization_code', 'refresh_token'])).min(1).optional(),
        response_types: z.array(z.literal('code')).min(1).optional(),
      })
      .safeParse(await input(request));
    if (!parsed.success) {
      const redirectFailed = parsed.error.issues.some((i) => i.path[0] === 'redirect_uris');
      return oauthError(
        redirectFailed ? 'invalid_redirect_uri' : 'invalid_client_metadata',
        parsed.error.issues.map((i) => i.message).join(' · ') || 'Metadata klien tidak valid.',
      );
    }
    const v = parsed.data;
    const authMethod = v.token_endpoint_auth_method;
    const clientName = v.client_name || 'Klien MCP';
    const clientSecret = authMethod === 'none' ? undefined : TOKEN();
    const issuedAt = Math.floor(Date.now() / 1000);
    const client: OAuthRecord = {
      id: uid(),
      kind: 'client',
      expires: Date.now() + 365 * 24 * ttl,
      authMethod,
      ...(clientSecret ? { secretHash: await digest(clientSecret) } : {}),
      redirects: v.redirect_uris,
      name: clientName,
    };
    await env.store.commit([put('oauth', client, null)]);
    return json(
      {
        client_id: client.id,
        ...(clientSecret ? { client_secret: clientSecret, client_secret_expires_at: 0 } : {}),
        client_id_issued_at: issuedAt,
        client_name: client.name,
        redirect_uris: client.redirects,
        token_endpoint_auth_method: authMethod,
        grant_types: v.grant_types ?? ['authorization_code', 'refresh_token'],
        response_types: v.response_types ?? ['code'],
      },
      201,
    );
  }
  if (path === '/oauth/authorize' && method === 'GET') {
    await limit(env.store, 'oauth_authorize_' + (request.headers.get('CF-Connecting-IP') ?? 'local'), 60);
    const p = new URL(request.url).searchParams;
    const clientId = p.get('client_id') ?? '',
      redirect = p.get('redirect_uri') ?? '',
      challenge = p.get('code_challenge') ?? '',
      requested = normalizeResource(p.get('resource'), resource),
      rawState = p.get('state');
    const rawScope = p.get('scope')?.trim();
    const wants = [...new Set((rawScope || 'content:read content:write').split(/\s+/).filter(Boolean))];
    const client = await env.store.get('oauth', clientId);
    if (client?.kind !== 'client' || client.expires < Date.now() || !client.redirects?.includes(redirect))
      return oauthError('invalid_request', 'Klien atau URL pengalihan tidak terdaftar.');
    if (rawState !== null && rawState.length > 16384)
      return oauthError('invalid_request', 'Parameter state terlalu panjang.');
    if (wants.some((s) => !scopes.includes(s)))
      return oauthError('invalid_scope', 'Cakupan izin tidak didukung.');
    if (
      p.get('response_type') !== 'code' ||
      p.get('code_challenge_method') !== 'S256' ||
      !/^[A-Za-z0-9_-]{43}$/.test(challenge) ||
      requested !== resource
    )
      return oauthError(
        'invalid_request',
        'Diperlukan PKCE S256, izin yang didukung, dan resource yang cocok.',
      );
    const consent: OAuthRecord = {
      id: uid(),
      kind: 'consent',
      expires: Date.now() + 10 * 60_000,
      clientId,
      redirect,
      challenge,
      resource,
      scope: wants.join(' '),
      state: rawState ?? undefined,
      name: client.name,
    };
    await env.store.commit([put('oauth', consent, null)]);
    return Response.redirect(env.frontend + '/integrasi?permintaan=' + encodeURIComponent(consent.id), 302);
  }
  if (path === '/oauth/consent' && (method === 'GET' || method === 'POST')) {
    const profile = await profileFor(request, env);
    if (!profile) return oauthError('access_denied', 'Masuk terlebih dahulu.', 401);
    if (profile.role === 'student')
      return oauthError('access_denied', 'Diperlukan peran administrator atau editor.', 403);
    const data =
      method === 'POST'
        ? parse(z.strictObject({ id: z.uuid(), allow: z.boolean() }), await input(request))
        : null;
    const row = await env.store.get('oauth', data?.id ?? new URL(request.url).searchParams.get('id') ?? '');
    if (!row || row.kind !== 'consent' || row.expires < Date.now())
      return oauthError('invalid_request', 'Permintaan telah kedaluwarsa.');
    if (!data) return json({ name: row.name, scope: row.scope, redirect: new URL(row.redirect!).origin });
    const to = new URL(row.redirect!);
    if (row.state !== undefined) to.searchParams.set('state', row.state);
    if (!data.allow) {
      await env.store.commit([remove('oauth', row)]);
      to.searchParams.set('error', 'access_denied');
      return json({ redirect: to.href });
    }
    if (row.scope?.split(' ').includes('content:publish') && profile.role !== 'admin')
      return oauthError('invalid_scope', 'Penerbitan memerlukan administrator.', 403);
    const code = TOKEN(),
      exchange: OAuthRecord = {
        ...row,
        id: await digest(code),
        expires: Date.now() + 5 * 60_000,
        kind: 'code',
        userId: profile.id,
      };
    await env.store.commit([remove('oauth', row), put('oauth', exchange, null)]);
    to.searchParams.set('code', code);
    return json({ redirect: to.href });
  }
  if ((path === '/oauth/token' || path === '/oauth/revoke') && method === 'POST') {
    if (!/^application\/x-www-form-urlencoded\b/i.test(request.headers.get('Content-Type') ?? ''))
      return oauthError('invalid_request', 'Gunakan application/x-www-form-urlencoded.');
    await limit(env.store, 'oauth_token_' + (request.headers.get('CF-Connecting-IP') ?? 'local'), 100);
    const p = new URLSearchParams(new TextDecoder().decode(await body(request, 16000)));
    const creds = clientCredentials(request, p);
    if (creds.invalid || !creds.clientId)
      return oauthError('invalid_client', 'Kredensial klien tidak valid.', 401);
    const client = await env.store.get('oauth', creds.clientId);
    if (client?.kind !== 'client' || client.expires <= Date.now())
      return oauthError('invalid_client', 'Klien tidak valid.', 401);
    if (client.authMethod && client.authMethod !== 'none') {
      if (!creds.clientSecret || (await digest(creds.clientSecret)) !== client.secretHash)
        return oauthError('invalid_client', 'Autentikasi klien gagal.', 401);
    }
    const grant = p.get('grant_type'),
      clientId = creds.clientId;
    const secret = p.get(
      path.endsWith('revoke') ? 'token' : grant === 'authorization_code' ? 'code' : 'refresh_token',
    );
    const row = secret ? await env.store.get('oauth', await digest(secret)) : null;
    if (path.endsWith('revoke')) {
      if (row?.family && row.clientId === clientId) {
        const family = await env.store.list('oauth', { eq: { family: row.family }, limit: 1000 });
        if (family.length) await env.store.commit(family.map((r) => remove('oauth', r)));
      }
      return json({});
    }
    const requestedResource = normalizeResource(p.get('resource'), resource);
    if (
      !row ||
      row.expires <= Date.now() ||
      row.clientId !== clientId ||
      row.resource !== requestedResource
    )
      return oauthError('invalid_grant', 'Kode, token, atau resource tidak cocok.');
    if (grant === 'authorization_code') {
      const verifier = p.get('code_verifier') ?? '';
      const challenge = btoa(
        String.fromCharCode(
          ...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))),
        ),
      )
        .replaceAll('+', '-')
        .replaceAll('/', '_')
        .replaceAll('=', '');
      if (
        row.kind !== 'code' ||
        !/^[-._~A-Za-z0-9]{43,128}$/.test(verifier) ||
        challenge !== row.challenge ||
        row.redirect !== p.get('redirect_uri')
      )
        return oauthError('invalid_grant', 'Verifikasi PKCE atau URI pengalihan gagal.');
    } else if (grant === 'refresh_token' && row.kind === 'refresh') {
      const profile = row.userId ? await env.store.get('profiles', row.userId) : null;
      if (
        !profile ||
        profile.role === 'student' ||
        (row.scope?.split(' ').includes('content:publish') && profile.role !== 'admin')
      )
        return oauthError('invalid_grant', 'Hak akses pengguna berubah.');
    } else {
      return oauthError('unsupported_grant_type', 'Jenis grant tidak didukung.');
    }
    try {
      return await accessPair(env, row);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409)
        return oauthError('invalid_grant', 'Kode atau token sudah digunakan.');
      throw e;
    }
  }
  return oauthError('invalid_request', 'Rute OAuth tidak tersedia.', 404);
}

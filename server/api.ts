import { z } from 'zod';
import { id, nodeInput, now, states, uid } from '../shared/model.ts';
import { ApiError, digest, put, remove, required, TOKEN } from './store.ts';
import type { Env } from './store.ts';
import { body, demoAuth, input, json, logout, oauth, profileFor } from './auth.ts';
import {
  allow,
  audit,
  catalog,
  changeAttempt,
  contentAction,
  editable,
  exposed,
  limit,
  parse,
  profileStats,
  quizCard,
  responseSchema,
  saveContent,
  saveMedia,
  saveQuestions,
  saveQuiz,
  startAttempt,
  updateProgress,
  visible,
} from './domain.ts';
import type { Actor } from './domain.ts';
import { handleMcp, isAllowedMcpOrigin } from './mcp.ts';
import { seed } from './seed.ts';
import { importBackup } from './import.ts';

async function route(request: Request, env: Env) {
  const u = new URL(request.url);
  const path = u.pathname,
    method = request.method;
  const [a, b, c, d] = path.split('/').slice(2);
  const eq = (p: string, m = 'GET') => path === p && method === m;
  if (path === '/' && (method === 'GET' || method === 'HEAD'))
    return json({
      name: 'BelajarNyok',
      status: 'ok',
      mcp: env.origin + '/mcp',
      metadata: env.origin + '/.well-known/oauth-protected-resource/mcp',
    });
  if (path === '/mcp') return handleMcp(request, env);
  const response = await oauth(request, env, path);
  if (response) return response;
  if (eq('/api/config'))
    return json({ demo: !!env.demo, supabaseUrl: env.supabaseUrl, anonKey: env.anonKey });
  if (path.startsWith('/api/auth/') && method === 'POST') {
    if (['guest', 'register', 'login'].includes(b)) return demoAuth(request, env, b);
    if (b === 'logout') return logout(request, env);
  }
  if (eq('/api/catalog')) return json(await catalog(env.store));
  if (a === 'lessons' && b && !c && method === 'GET') {
    const item = await required(env.store, 'content', b);
    if (item.kind !== 'lesson' || !(await visible(env.store, item)))
      throw new ApiError(404, 'Materi tidak tersedia.');
    return json(item);
  }
  if (eq('/api/quizzes')) {
    const [list, nodes] = await Promise.all([
      env.store.list('quizzes', { eq: { state: 'published' }, limit: 100 }),
      catalog(env.store),
    ]);
    const available = new Set(nodes.map((n) => n.id));
    return json(
      list.filter((q) => (!q.closesAt || q.closesAt > now()) && available.has(q.chapterId)).map(quizCard),
    );
  }
  if (a === 'quizzes' && b && !c && method === 'GET') {
    const q = await required(env.store, 'quizzes', b);
    if (
      q.state !== 'published' ||
      (q.closesAt && q.closesAt <= now()) ||
      !(await visible(env.store, await env.store.get('content', q.chapterId)))
    )
      throw new ApiError(404, 'Kuis belum tersedia.');
    return json(quizCard(q));
  }
  if (a === 'media' && b && !c && method === 'GET') {
    const meta = await required(env.store, 'media', b);
    const blob = await env.blobs.get(b);
    if (!blob) throw new ApiError(404, 'Berkas belum tersedia.');
    return new Response(blob.body, {
      headers: {
        'Content-Type': meta.mime,
        'Cache-Control': 'public, max-age=86400',
        'Content-Disposition': meta.mime === 'application/pdf' ? 'attachment' : 'inline',
      },
    });
  }
  const profile = await profileFor(request, env);
  if (eq('/api/me')) return json(profile);
  if (!profile) throw new ApiError(401, 'Masuk untuk melanjutkan.');
  const actor: Actor = { profile, source: 'human' };
  if (method !== 'GET') await limit(env.store, 'api_' + profile.id, 240);
  if (eq('/api/profile', 'PATCH')) {
    const data = parse(
      z.strictObject({ name: z.string().trim().min(2).max(70), theme: z.enum(['light', 'dark', 'system']) }),
      await input(request),
    );
    const next = { ...profile, ...data };
    await env.store.commit([put('profiles', next, profile)]);
    return json(next);
  }
  if (eq('/api/stats')) return json(await profileStats(env.store, profile.id));
  if (a === 'progress' && b && !c && method === 'PUT') {
    const v = parse(
      z.strictObject({ position: z.number().int().min(0).max(1000000), completed: z.boolean() }),
      await input(request),
    );
    return json(await updateProgress(env, profile, b, v.position, v.completed));
  }
  if ((a === 'bookmarks' || a === 'cards') && b && method === 'PUT') {
    const item = await required(env.store, 'content', b);
    if (item.kind !== 'lesson' || !(await visible(env.store, item)))
      throw new ApiError(404, 'Materi tidak tersedia.');
    const index = profile.id + '_' + b + (a === 'cards' ? '_' + c : '');
    if (a === 'cards') {
      if (!item.blocks.some((block) => block.id === c && block.type === 'flashcard'))
        throw new ApiError(404, 'Kartu tidak ditemukan.');
      await env.store.commit([
        put('cards', { id: index, userId: profile.id, lessonId: b, blockId: c, reviewedAt: now() }),
      ]);
      return json({ ok: true });
    }
    const data = parse(z.strictObject({ saved: z.boolean() }), await input(request));
    const existing = await env.store.get('bookmarks', index);
    if (data.saved && !existing)
      await env.store.commit([put('bookmarks', { id: index, userId: profile.id, lessonId: b }, null)]);
    if (!data.saved && existing) await env.store.commit([remove('bookmarks', existing)]);
    return json({ saved: data.saved });
  }
  if (a === 'quizzes' && b && c === 'attempt' && method === 'POST') {
    const data = parse(
      z.strictObject({ mode: z.enum(['practice', 'exam', 'remedial']), previousId: id.optional() }),
      await input(request),
    );
    return json(exposed(await startAttempt(env, profile, b, data.mode, data.previousId)), 201);
  }
  if (a === 'attempts' && b && !d) {
    if (!c && method === 'GET') return json(exposed(await changeAttempt(env, profile, b, 'read')));
    if (c === 'submit' && method === 'POST')
      return json(exposed(await changeAttempt(env, profile, b, 'submit')));
    if (c === 'answer' && method === 'PUT') {
      const data = parse(
        z.strictObject({ questionId: id, value: responseSchema.optional(), flag: z.boolean().optional() }),
        await input(request),
      );
      return json(exposed(await changeAttempt(env, profile, b, 'answer', data)));
    }
  }
  if (a !== 'admin') throw new ApiError(404, 'Halaman tidak ditemukan.');
  allow(actor, 'content:read');
  if (eq('/api/admin/dashboard')) {
    const [content, questions, quizzes, users, activity, media] = await Promise.all([
      env.store.list('content', { limit: 1000, sort: 'order' }),
      env.store.list('questions', { limit: 1000 }),
      env.store.list('quizzes', { limit: 500 }),
      env.store.list('profiles', { limit: 1000 }),
      env.store.list('audit', { limit: 40, sort: 'at', desc: true }),
      env.store.list('media', { limit: 500 }),
    ]);
    return json({ content, questions, quizzes, userCount: users.length, activity, media });
  }
  if (b === 'content') {
    if (c === 'order' && method === 'POST') {
      allow(actor, 'content:write');
      const v = parse(z.strictObject({ moving: id, target: id }), await input(request));
      const [moving, target] = await Promise.all([
        required(env.store, 'content', v.moving),
        required(env.store, 'content', v.target),
      ]);
      if (moving.kind !== target.kind || moving.parentId !== target.parentId)
        throw new ApiError(422, 'Urutkan konten dengan jenis dan induk yang sama.');
      if (moving.id === target.id) return json({ ok: true });
      const siblings = (
        await env.store.list('content', { eq: { kind: moving.kind }, sort: 'order', limit: 1000 })
      ).filter((n) => n.parentId === moving.parentId);
      const start = siblings.findIndex((n) => n.id === moving.id),
        end = siblings.findIndex((n) => n.id === target.id);
      if (start < 0 || end < 0 || siblings.length > 350)
        throw new ApiError(422, 'Susunan tidak dapat diproses.');
      const [item] = siblings.splice(start, 1);
      siblings.splice(end, 0, item);
      const updates = siblings.flatMap((n, i) =>
        n.order === i ? [] : [put('content', { ...n, order: i, rev: n.rev + 1, updatedAt: now() }, n)],
      );
      if (actor.profile.role !== 'admin' && siblings.some((n, i) => n.state === 'published' && n.order !== i))
        throw new ApiError(403, 'Pengurutan konten terbit memerlukan administrator.');
      await env.store.commit([...updates, audit(actor, 'content.reorder', moving.id)]);
      return json({ ok: true });
    }
    if (!c && method === 'POST') return json(await saveContent(env, actor, await input(request)), 201);
    if (c === 'bulk' && method === 'POST') {
      const v = parse(
        z.strictObject({
          ids: z
            .array(id)
            .min(1)
            .max(100)
            .refine((v) => new Set(v).size === v.length),
          action: z.enum(['publish', 'archive', 'restore', 'request']),
          confirm: z.boolean(),
        }),
        await input(request),
      );
      return json(await contentAction(env, actor, v.ids, v.action, v.confirm));
    }
    if (c && method === 'PATCH') {
      const v = parse(
        z.strictObject({ content: nodeInput, revision: z.number().int().positive() }),
        await input(request),
      );
      return json(await saveContent(env, actor, v.content, c, v.revision));
    }
    if (c && d === 'duplicate' && method === 'POST') {
      const node = await required(env.store, 'content', c);
      return json(
        await saveContent(env, actor, {
          ...editable(node),
          title: node.title.slice(0, 169) + ' (salinan)',
          sample: false,
        }),
        201,
      );
    }
    if (c && d === 'revisions' && method === 'GET')
      return json(
        await env.store.list('revisions', { eq: { lessonId: c }, limit: 100, sort: 'version', desc: true }),
      );
    if (c && d === 'revisions' && method === 'POST') {
      const v = parse(z.strictObject({ revisionId: id, confirm: z.literal(true) }), await input(request));
      const r = await required(env.store, 'revisions', v.revisionId);
      if (r.lessonId !== c) throw new ApiError(422, 'Versi tidak cocok.');
      return json(await saveContent(env, actor, editable(r.content), c));
    }
    if (c && d === 'approval' && method === 'POST') {
      allow(actor, 'content:publish');
      const { action } = parse(
        z.strictObject({ action: z.enum(['publish', 'archive']), confirm: z.literal(true) }),
        await input(request),
      );
      const lesson = await required(env.store, 'content', c);
      if (lesson.kind !== 'lesson' || (action === 'publish' && !lesson.publishRequested))
        throw new ApiError(422, 'Materi belum diajukan untuk ditinjau.');
      const code = TOKEN();
      await env.store.commit([
        put(
          'idempotency',
          {
            id: await digest(code),
            hash: action + '|' + lesson.id + '|' + lesson.rev,
            result: Date.now() + 10 * 60_000,
          },
          null,
        ),
        audit(actor, 'content.approve', c),
      ]);
      return json({ code, expiresIn: 600 });
    }
  }
  if (b === 'questions' && (method === 'POST' || method === 'PATCH')) {
    const data = await input(request);
    return json(
      await saveQuestions(env, actor, Array.isArray(data) ? data : [data], c),
      method === 'POST' ? 201 : 200,
    );
  }
  if (b === 'quizzes' && (method === 'POST' || method === 'PATCH')) {
    const data = parse(
      z.strictObject({
        quiz: z.unknown(),
        state: z.enum(states).optional(),
        confirm: z.boolean().default(false),
      }),
      await input(request),
    );
    return json(
      await saveQuiz(env, actor, data.quiz, c, data.state, data.confirm),
      method === 'POST' ? 201 : 200,
    );
  }
  if (b === 'media' && method === 'POST') {
    if (!request.headers.get('Content-Type')?.includes('multipart/form-data'))
      throw new ApiError(415, 'Unggah dengan multipart/form-data.');
    const staged = new Response((await body(request, 5 * 1024 * 1024 + 30000)) as BodyInit, {
      headers: { 'Content-Type': request.headers.get('Content-Type')! },
    });
    const form = await staged.formData();
    const file = form.get('file');
    if (!(file instanceof File)) throw new ApiError(422, 'Pilih berkas.');
    return json(
      await saveMedia(
        env,
        actor,
        file.name,
        String(form.get('alt') ?? ''),
        String(form.get('folder') ?? ''),
        new Uint8Array(await file.arrayBuffer()),
      ),
      201,
    );
  }
  if (b === 'media' && c && method === 'PATCH') {
    allow(actor, 'content:write');
    const data = parse(
      z.strictObject({
        alt: z.string().max(600),
        folder: z.string().max(120),
        name: z.string().min(1).max(180),
      }),
      await input(request),
    );
    const previous = await required(env.store, 'media', c);
    const next = { ...previous, ...data };
    await env.store.commit([put('media', next, previous), audit(actor, 'media.update', c)]);
    return json(next);
  }
  if (eq('/api/admin/backup', 'POST')) return json(await importBackup(env, actor, await input(request)), 201);
  if (eq('/api/admin/seed', 'POST')) {
    allow(actor, 'content:publish');
    await seed(env.store);
    return json({ ok: true });
  }
  throw new ApiError(404, 'Halaman tidak ditemukan.');
}
export async function api(request: Request, env: Env) {
  const origin = request.headers.get('Origin');
  const pathname = new URL(request.url).pathname;
  const isMcpCorsPath =
    pathname === '/mcp' ||
    pathname.startsWith('/.well-known/') ||
    (pathname.startsWith('/oauth/') && pathname !== '/oauth/consent');
  const headers = new Headers({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    Vary: 'Origin',
  });
  if (
    origin &&
    (isMcpCorsPath ? isAllowedMcpOrigin(origin, env) : origin === env.frontend || origin === env.origin)
  ) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set(
      'Access-Control-Allow-Headers',
      isMcpCorsPath
        ? 'Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id, Last-Event-ID'
        : 'Authorization, Content-Type, MCP-Protocol-Version',
    );
    headers.set(
      'Access-Control-Allow-Methods',
      isMcpCorsPath ? 'GET, POST, DELETE, OPTIONS' : 'GET, POST, PATCH, PUT, OPTIONS',
    );
    headers.set(
      'Access-Control-Expose-Headers',
      isMcpCorsPath
        ? 'WWW-Authenticate, MCP-Protocol-Version, Mcp-Session-Id'
        : 'WWW-Authenticate, MCP-Protocol-Version',
    );
  }
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  let result: Response;
  try {
    result = await route(request, env);
  } catch (e) {
    const status = e instanceof ApiError ? e.status : 500;
    if (status === 500) console.error(e);
    result = json({ error: e instanceof ApiError ? e.message : 'Terjadi kesalahan server.' }, status);
  }
  for (const [k, v] of result.headers) headers.set(k, v);
  return new Response(result.body, { status: result.status, headers });
}

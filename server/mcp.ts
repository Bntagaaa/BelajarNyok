import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import {
  block,
  blockLabels,
  blocks,
  componentKeys,
  id,
  interactive,
  nodeInput,
  questionInput,
  quizInput,
  title,
  uid,
} from '../shared/model.ts';
import type { Content } from '../shared/model.ts';
import {
  audit,
  allow,
  catalog,
  contentAction,
  editable,
  limit,
  parse,
  profileStats,
  saveContent,
  saveMedia,
  saveQuestions,
  saveQuiz,
} from './domain.ts';
import type { Actor } from './domain.ts';
import { body, json, mcpActor } from './auth.ts';
import { ApiError, digest, put, remove, required } from './store.ts';
import type { Env } from './store.ts';

const item = z.strictObject({ id });
const page = z.strictObject({
  limit: z.number().int().min(1).max(100).default(30),
  offset: z.number().int().min(0).max(10000).default(0),
  parentId: id.optional(),
});
const edit = z.strictObject({ id, content: nodeInput, revision: z.number().int().positive().optional() });
const key = z.string().min(8).max(180);
const approval = z.strictObject({ id, confirm: z.literal(true), approvalCode: z.string().min(30).max(200) });
async function idempotent(env: Env, actor: Actor, tool: string, args: object, run: () => Promise<unknown>) {
  if (!('idempotencyKey' in args) || typeof args.idempotencyKey !== 'string') return run();
  const id = await digest(actor.profile.id + '|' + tool + '|' + args.idempotencyKey);
  const hash = await digest(JSON.stringify(args));
  const prior = await env.store.get('idempotency', id);
  if (prior) {
    if (prior.hash !== hash) throw new ApiError(409, 'Kunci idempotensi dimiliki oleh permintaan berbeda.');
    if (prior.result === null) throw new ApiError(409, 'Permintaan sedang berjalan atau perlu diperiksa.');
    return prior.result;
  }
  const pending = { id, hash, result: null };
  await env.store.commit([put('idempotency', pending, null)]);
  let result: unknown;
  try {
    result = await run();
  } catch (e) {
    if (e instanceof ApiError && e.status < 500) await env.store.commit([remove('idempotency', pending)]);
    throw e;
  }
  await env.store.commit([put('idempotency', { id, hash, result }, pending)]);
  return result;
}
const MCP_CLIENT_ORIGINS = new Set([
  'https://chatgpt.com',
  'https://chat.openai.com',
  'https://gemini.google.com',
  'https://aistudio.google.com',
  'https://business.gemini.google',
]);
export function isAllowedMcpOrigin(origin: string, env: Env) {
  return origin === env.frontend || origin === env.origin || MCP_CLIENT_ORIGINS.has(origin);
}
export async function handleMcp(request: Request, env: Env) {
  const advertisedOrigin = request.headers.get('Origin');
  if (advertisedOrigin && !isAllowedMcpOrigin(advertisedOrigin, env))
    return json({ error: 'Origin tidak diizinkan.' }, 403);
  const actor = await mcpActor(request, env);
  if (!actor) {
    const hasAuth = request.headers.has('Authorization');
    const wwwAuth =
      (hasAuth ? 'Bearer error="invalid_token", ' : 'Bearer ') +
      'resource_metadata="' +
      env.origin +
      '/.well-known/oauth-protected-resource/mcp", scope="content:read content:write"';
    return json({ error: 'invalid_token' }, 401, { 'WWW-Authenticate': wwwAuth });
  }
  await limit(env.store, 'mcp_' + actor.profile.id, 120);
  if (request.method !== 'POST')
    return new Response(null, { status: 405, headers: { Allow: 'POST, OPTIONS' } });
  const server = new McpServer(
    { name: 'belajarnyok-mcp', version: '1.0.0' },
    {
      instructions:
        'Kelola konten BelajarNyok dalam Bahasa Indonesia. Perubahan AI dibuat sebagai draf. Minta peninjauan manusia sebelum menerbitkan.',
    },
  );
  const add = <T>(
    name: string,
    description: string,
    schema: z.ZodType<T>,
    scope: NonNullable<Parameters<typeof allow>[1]>,
    run: (value: T) => Promise<unknown> | unknown,
  ) => {
    server.registerTool(
      name,
      {
        description,
        inputSchema: schema as unknown as z.ZodObject,
        annotations: {
          readOnlyHint: scope.endsWith(':read'),
          destructiveHint: ['archive_lesson', 'restore_content_version', 'publish_lesson'].includes(name),
          openWorldHint: false,
        },
      },
      async (raw) => {
        try {
          allow(actor, scope);
          const value = parse(schema, raw);
          const result = await idempotent(env, actor, name, value as object, async () => run(value));
          await env.store.commit([audit(actor, 'mcp.' + name, 'mcp')]);
          return { structuredContent: { result }, content: [{ type: 'text', text: JSON.stringify(result) }] };
        } catch (e) {
          const status = e instanceof ApiError ? e.status : 500,
            message = e instanceof ApiError ? e.message : 'Terjadi kesalahan server.';
          return {
            isError: true,
            structuredContent: { status, error: message },
            content: [{ type: 'text', text: message }],
          };
        }
      },
    );
  };
  const read = 'content:read',
    write = 'content:write',
    publish = 'content:publish';
  const schema = () => ({
    node: z.toJSONSchema(nodeInput, { io: 'input', unrepresentable: 'any' }),
    block: z.toJSONSchema(block, { io: 'input', unrepresentable: 'any' }),
    question: z.toJSONSchema(questionInput, { io: 'input', unrepresentable: 'any' }),
    quiz: z.toJSONSchema(quizInput, { io: 'input', unrepresentable: 'any' }),
    interactive: z.toJSONSchema(interactive, { io: 'input', unrepresentable: 'any' }),
  });
  add(
    'get_platform_info',
    'Informasi platform, alur draf, bahasa, dan versi skema.',
    z.strictObject({}),
    read,
    () => ({ name: 'BelajarNyok', locale: 'id-ID', schemaVersion: 1, workflow: 'draft → review → publish' }),
  );
  add(
    'get_content_schema',
    'Ambil JSON Schema v1 untuk materi, blok, komponen, soal dan kuis.',
    z.strictObject({}),
    read,
    schema,
  );
  add(
    'list_supported_blocks',
    'Daftar jenis blok dan labelnya.',
    z.strictObject({}),
    read,
    () => blockLabels,
  );
  add(
    'list_interactive_components',
    'Daftar komponen interaktif terdaftar dan versinya.',
    z.strictObject({}),
    read,
    () => componentKeys.map((type) => ({ type, version: 1 })),
  );
  for (const type of ['subject', 'chapter', 'lesson'] as const) {
    add(
      'list_' + (type === 'lesson' ? 'lessons' : type + 's'),
      'Daftar ' + type + ' dengan paginasi, opsional berdasarkan induk.',
      page,
      read,
      (v) =>
        env.store.list('content', {
          eq: { kind: type, ...(v.parentId ? { parentId: v.parentId } : {}) },
          offset: v.offset,
          limit: v.limit,
          sort: 'order',
        }),
    );
    add('get_' + type, 'Ambil ' + type + ' berdasarkan ID.', item, read, async (v) => {
      const found = await required(env.store, 'content', v.id);
      if (found.kind !== type) throw new ApiError(404, 'Jenis konten berbeda.');
      return found;
    });
    add(
      'create_' + type,
      'Buat ' + type + ' sebagai draf dengan induk yang valid.',
      z.strictObject({ content: nodeInput, idempotencyKey: key }),
      write,
      (v) => saveContent(env, actor, { ...v.content, kind: type, sample: false }),
    );
    add(
      'update_' + type,
      'Perbarui draf ' + type + ' melalui skema konten lengkap.',
      edit,
      write,
      async (v) => {
        if ((await required(env.store, 'content', v.id)).kind !== type)
          throw new ApiError(404, 'Jenis konten berbeda.');
        return saveContent(env, actor, { ...v.content, kind: type }, v.id, v.revision);
      },
    );
  }
  add(
    'search_content',
    'Cari judul dan deskripsi pada katalog konten kerja.',
    z.strictObject({
      query: z.string().min(1).max(150),
      limit: z.number().int().min(1).max(100).default(30),
      offset: z.number().int().min(0).default(0),
    }),
    read,
    async (v) => {
      const q = v.query.toLocaleLowerCase('id');
      return (await env.store.list('content', { limit: 1000 }))
        .filter((n) => (n.title + ' ' + n.description).toLocaleLowerCase('id').includes(q))
        .slice(v.offset, v.offset + v.limit);
    },
  );
  add('list_quizzes', 'Daftar kuis dengan filter bab dan paginasi.', page, read, (v) =>
    env.store.list('quizzes', {
      eq: v.parentId ? { chapterId: v.parentId } : undefined,
      limit: v.limit,
      offset: v.offset,
    }),
  );
  add('get_quiz', 'Ambil konfigurasi kuis dan soal untuk penyunting berizin.', item, read, async (v) => {
    const quiz = await required(env.store, 'quizzes', v.id);
    return { quiz, questions: await env.store.list('questions', { ids: quiz.questionIds, limit: 100 }) };
  });
  const mutateBlocks = async (v: { lessonId: string }, fn: (node: Content) => Content['blocks']) => {
    const lesson = await required(env.store, 'content', v.lessonId);
    if (lesson.kind !== 'lesson') throw new ApiError(422, 'Target harus berupa materi.');
    return saveContent(env, actor, { ...editable(lesson), blocks: fn(lesson) }, lesson.id, lesson.rev);
  };
  add(
    'create_content_blocks',
    'Tambahkan satu atau lebih blok tervalidasi ke draf.',
    z.strictObject({ lessonId: id, blocks, idempotencyKey: key }),
    write,
    (v) => mutateBlocks(v, (n) => [...n.blocks, ...v.blocks].map((b, i) => ({ ...b, order: i }))),
  );
  add(
    'update_content_block',
    'Ganti blok dengan ID yang sama pada draf.',
    z.strictObject({ lessonId: id, block }),
    write,
    (v) =>
      mutateBlocks(v, (n) => {
        if (!n.blocks.some((b) => b.id === v.block.id)) throw new ApiError(404, 'Blok tidak ditemukan.');
        return n.blocks.map((b) => (b.id === v.block.id ? { ...v.block, order: b.order } : b));
      }),
  );
  add(
    'reorder_content_blocks',
    'Susun ulang blok dengan daftar lengkap ID.',
    z.strictObject({ lessonId: id, orderedIds: z.array(id).max(150) }),
    write,
    (v) =>
      mutateBlocks(v, (n) => {
        const map = new Map(n.blocks.map((b) => [b.id, b]));
        if (
          v.orderedIds.length !== map.size ||
          new Set(v.orderedIds).size !== map.size ||
          !v.orderedIds.every((x) => map.has(x))
        )
          throw new ApiError(422, 'Daftar ID tidak cocok.');
        return v.orderedIds.map((id, order) => ({ ...map.get(id)!, order }));
      }),
  );
  add(
    'create_question',
    'Buat satu soal tervalidasi pada bank soal.',
    z.strictObject({ question: questionInput, idempotencyKey: key }),
    write,
    async (v) => (await saveQuestions(env, actor, [v.question]))[0],
  );
  add(
    'create_questions_bulk',
    'Buat hingga 100 soal secara atomik.',
    z.strictObject({ questions: z.array(questionInput).min(1).max(100), idempotencyKey: key }),
    write,
    (v) => saveQuestions(env, actor, v.questions),
  );
  add(
    'update_question',
    'Perbarui soal dengan skema lengkap.',
    z.strictObject({ id, question: questionInput }),
    write,
    async (v) => (await saveQuestions(env, actor, [v.question], v.id))[0],
  );
  add(
    'create_quiz',
    'Buat kuis draf dari ID soal di bab yang sama.',
    z.strictObject({ quiz: quizInput, idempotencyKey: key }),
    write,
    (v) => saveQuiz(env, actor, v.quiz),
  );
  add('update_quiz', 'Perbarui konfigurasi kuis draf.', z.strictObject({ id, quiz: quizInput }), write, (v) =>
    saveQuiz(env, actor, v.quiz, v.id),
  );
  add(
    'create_flashcards',
    'Tambahkan kartu tanya-jawab ke materi.',
    z.strictObject({
      lessonId: id,
      cards: z
        .array(z.strictObject({ front: title, back: z.string().min(1).max(600) }))
        .min(1)
        .max(100),
      idempotencyKey: key,
    }),
    write,
    (v) =>
      mutateBlocks(v, (n) => [
        ...n.blocks,
        ...v.cards.map((c, i) => ({
          id: uid(),
          type: 'flashcard' as const,
          version: 1 as const,
          order: n.blocks.length + i,
          props: { text: c.front, answer: c.back },
        })),
      ]),
  );
  add(
    'import_lesson',
    'Impor satu materi terstruktur sebagai draf.',
    z.strictObject({ content: nodeInput, idempotencyKey: key }),
    write,
    (v) => saveContent(env, actor, { ...v.content, kind: 'lesson', sample: false }),
  );
  add(
    'upload_media',
    'Unggah lampiran aman dalam base64 (hingga 512 KiB melalui MCP).',
    z.strictObject({
      name: title,
      alt: z.string().max(600).default(''),
      folder: z.string().max(120).default(''),
      base64: z.base64().max(700000),
      idempotencyKey: key,
    }),
    write,
    (v) =>
      saveMedia(
        env,
        actor,
        v.name,
        v.alt,
        v.folder,
        Uint8Array.from(atob(v.base64), (c) => c.charCodeAt(0)),
      ),
  );
  add('list_media', 'Daftar metadata berkas dan URL media.', page, read, (v) =>
    env.store.list('media', { limit: v.limit, offset: v.offset }),
  );
  add(
    'create_interactive_block',
    'Tambahkan simulasi versi terdaftar ke materi.',
    z.strictObject({ lessonId: id, config: interactive, idempotencyKey: key }),
    write,
    (v) =>
      mutateBlocks(v, (n) => [
        ...n.blocks,
        { id: uid(), type: 'simulation', version: 1, order: n.blocks.length, props: { config: v.config } },
      ]),
  );
  add(
    'validate_interactive_config',
    'Validasi konfigurasi komponen interaktif.',
    z.strictObject({ config: interactive }),
    read,
    () => ({ valid: true }),
  );
  add(
    'validate_content',
    'Validasi struktur hierarki dan blok konten.',
    z.strictObject({ content: nodeInput }),
    read,
    async (v) => {
      const parent = v.content.parentId ? await env.store.get('content', v.content.parentId) : null;
      const kinds = ['level', 'grade', 'semester', 'subject', 'chapter', 'lesson'];
      const expected = kinds[kinds.indexOf(v.content.kind) - 1];
      return { valid: expected ? parent?.kind === expected : !parent, expectedParentKind: expected ?? null };
    },
  );
  add(
    'validate_quiz',
    'Validasi struktur kuis dan hubungan semua soal dengan bab.',
    z.strictObject({ quiz: quizInput }),
    read,
    async (v) => {
      const qs = await env.store.list('questions', { ids: v.quiz.questionIds, limit: 100 });
      const valid = new Set(qs.filter((q) => q.chapterId === v.quiz.chapterId).map((q) => q.id));
      return {
        valid: valid.size === v.quiz.questionIds.length,
        invalidIds: v.quiz.questionIds.filter((id) => !valid.has(id)),
      };
    },
  );
  add(
    'get_content_versions',
    'Daftar revisi materi.',
    z.strictObject({
      id,
      limit: z.number().int().min(1).max(100).default(30),
      offset: z.number().int().min(0).default(0),
    }),
    read,
    (v) =>
      env.store.list('revisions', {
        eq: { lessonId: v.id },
        sort: 'version',
        desc: true,
        limit: v.limit,
        offset: v.offset,
      }),
  );
  add(
    'restore_content_version',
    'Pulihkan isi versi sebelumnya pada draf dengan konfirmasi.',
    z.strictObject({ id, revisionId: id, confirm: z.literal(true) }),
    write,
    async (v) => {
      const revision = await required(env.store, 'revisions', v.revisionId);
      if (revision.lessonId !== v.id) throw new ApiError(422, 'Revisi tidak cocok.');
      return saveContent(env, actor, editable(revision.content), v.id);
    },
  );
  add(
    'request_publish',
    'Ajukan draf untuk ditinjau melalui CMS.',
    item,
    write,
    async (v) => (await contentAction(env, actor, [v.id], 'request', true))[0],
  );
  for (const [name, action] of [
    ['publish_lesson', 'publish'],
    ['archive_lesson', 'archive'],
  ] as const) {
    add(
      name,
      'Jalankan tindakan setelah administrator memberi kode persetujuan dari CMS.',
      approval,
      publish,
      async (v) => {
        const lesson = await required(env.store, 'content', v.id);
        if (lesson.kind !== 'lesson') throw new ApiError(422, 'Target harus berupa materi.');
        const grant = await env.store.get('idempotency', await digest(v.approvalCode));
        if (
          !grant ||
          grant.hash !== action + '|' + lesson.id + '|' + lesson.rev ||
          Number(grant.result) < Date.now()
        )
          throw new ApiError(403, 'Kode persetujuan tidak valid atau materi telah berubah.');
        return (
          await contentAction(
            env,
            actor,
            [v.id],
            action,
            v.confirm,
            [remove('idempotency', grant)],
            lesson.rev,
          )
        )[0];
      },
    );
  }
  for (const name of [
    'get_learning_progress',
    'get_subject_mastery',
    'get_weak_learning_indicators',
  ] as const) {
    add(
      name,
      'Baca analitik pengguna yang ditunjuk dengan cakupan analytics:read.',
      z.strictObject({ userId: id }),
      'analytics:read',
      async (v) => {
        const stats = await profileStats(env.store, v.userId);
        if (name === 'get_learning_progress') return stats.progress;
        if (name === 'get_weak_learning_indicators') return stats.mastery.filter((m) => m.score < 75);
        const nodes = await catalog(env.store);
        return nodes
          .filter((n) => n.kind === 'subject')
          .map((n) => {
            const chapters = nodes.filter((c) => c.parentId === n.id).map((c) => c.id);
            const lessons = nodes.filter((l) => l.parentId && chapters.includes(l.parentId));
            const indicators = stats.mastery.filter((m) => chapters.includes(m.chapterId));
            return {
              id: n.id,
              title: n.title,
              total: lessons.length,
              completed: lessons.filter((l) => stats.progress.some((p) => p.lessonId === l.id && p.completed))
                .length,
              assessmentMastery: indicators.length
                ? Math.round(indicators.reduce((v, m) => v + m.score, 0) / indicators.length)
                : null,
              indicators,
            };
          });
      },
    );
  }
  server.registerResource(
    'content-schema',
    'belajarnyok://schemas/v1',
    { description: 'Skema JSON BelajarNyok versi 1', mimeType: 'application/json' },
    async (uri) => {
      allow(actor, read);
      return { contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(schema()) }] };
    },
  );
  server.registerPrompt(
    'author_lesson',
    { description: 'Alur menulis materi Bahasa Indonesia.', argsSchema: { topic: title } },
    ({ topic }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              'Tulis materi tentang ' +
              topic +
              ' dalam Bahasa Indonesia. Ambil skema dan hierarki konten. Sertakan tujuan, analogi, contoh, latihan, dan sumber. Simpan sebagai draf lalu ajukan untuk ditinjau.',
          },
        },
      ],
    }),
  );
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  const bytes = await body(request);
  const clonedHeaders = new Headers(request.headers);
  const accept = clonedHeaders.get('Accept') ?? '';
  if (!accept || accept.includes('*/*') || accept.includes('application/json'))
    clonedHeaders.set('Accept', 'application/json, text/event-stream');
  const copy = new Request(request.url, {
    method: 'POST',
    headers: clonedHeaders,
    body: bytes as BodyInit,
  });
  return transport.handleRequest(copy);
}

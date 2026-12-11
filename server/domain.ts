import { z } from 'zod';
import { block, id, nodeInput, nodeKinds, now, questionInput, quizInput, uid } from '../shared/model.ts';
import type {
  Attempt,
  Content,
  Mode,
  Profile,
  Progress,
  Question,
  Quiz,
  ResponseValue,
} from '../shared/model.ts';
import { grade, publicQuestion, shuffled } from '../shared/scoring.ts';
import { ApiError, put, required } from './store.ts';
import type { Change, Env, Store } from './store.ts';

export type Actor = { profile: Profile; source: 'human' | 'ai'; scope?: string };
export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new ApiError(
      422,
      result.error.issues
        .map((v) => [v.path.join('.'), v.message].filter(Boolean).join(' — '))
        .join(' · ')
        .slice(0, 1600),
    );
  return result.data;
}
export function allow(
  actor: Actor,
  scope: 'content:write' | 'content:read' | 'content:publish' | 'analytics:read',
) {
  if (
    actor.profile.role === 'student' ||
    (scope === 'content:publish' && actor.profile.role !== 'admin') ||
    (actor.source === 'ai' && !actor.scope?.split(' ').includes(scope))
  )
    throw new ApiError(403, 'Izin tidak mencukupi.');
}
export async function limit(store: Store, key: string, max: number, window = 60_000) {
  const current = Date.now();
  const id = key + '_' + Math.floor(current / window);
  for (let i = 0; i < 5; i++) {
    const record = await store.get('rate', id);
    if (record && record.count >= max)
      throw new ApiError(429, 'Terlalu banyak permintaan. Coba lagi sebentar.');
    try {
      await store.commit([
        put('rate', { id, count: (record?.count ?? 0) + 1, expires: current + window }, record),
      ]);
      return;
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409) throw error;
    }
  }
  throw new ApiError(429, 'Coba kembali sebentar.');
}
export function audit(actor: Actor, action: string, resource: string): Change {
  return put(
    'audit',
    { id: uid(), actor: actor.profile.id, action, resource, at: now(), source: actor.source },
    null,
  );
}
export async function visible(store: Store, item: Content | null): Promise<boolean> {
  if (!item || item.state !== 'published') return false;
  if (!item.parentId) return true;
  return visible(store, await store.get('content', item.parentId));
}
export async function catalog(store: Store) {
  const list = await store.list('content', { eq: { state: 'published' }, limit: 1000, sort: 'order' });
  const byId = new Map(list.map((n) => [n.id, n]));
  return list
    .filter((n) => {
      let parent = n.parentId;
      while (parent) {
        const record = byId.get(parent);
        if (!record) return false;
        parent = record.parentId;
      }
      return true;
    })
    .map(({ blocks, ...n }) => n);
}
export async function saveContent(
  env: Env,
  actor: Actor,
  input: unknown,
  recordId?: string,
  expectedRev?: number,
  extra: Change[] = [],
) {
  allow(actor, 'content:write');
  const data = parse(nodeInput, input);
  const previous = recordId ? await required(env.store, 'content', recordId) : null;
  if (previous && previous.kind !== data.kind) throw new ApiError(422, 'Jenis konten bersifat tetap.');
  if (previous?.state === 'published' && actor.profile.role !== 'admin')
    throw new ApiError(403, 'Perubahan konten terbit memerlukan administrator.');
  if (expectedRev !== undefined && previous?.rev !== expectedRev)
    throw new ApiError(409, 'Konten berubah. Muat ulang sebelum menyimpan.');
  if (actor.source === 'ai' && previous?.state === 'published')
    throw new ApiError(409, 'Duplikasikan konten terbit menjadi draf sebelum mengedit melalui MCP.');
  const level = nodeKinds.indexOf(data.kind);
  if (
    level === 0
      ? data.parentId !== null
      : !data.parentId || (await env.store.get('content', data.parentId))?.kind !== nodeKinds[level - 1]
  )
    throw new ApiError(422, 'Induk tidak sesuai dengan hierarki.');
  if (data.kind !== 'lesson' && data.blocks.length)
    throw new ApiError(422, 'Blok hanya tersedia pada materi.');
  const item: Content = {
    ...data,
    id: previous?.id ?? uid(),
    rev: (previous?.rev ?? 0) + 1,
    state: previous?.state ?? 'draft',
    by: actor.profile.id,
    updatedAt: now(),
    source: actor.source,
    ...(previous?.publishRequested ? { publishRequested: true } : {}),
  };
  const changes = [
    put('content', item, previous),
    audit(actor, previous ? 'content.update' : 'content.create', item.id),
    ...extra,
  ];
  if (item.kind === 'lesson')
    changes.push(
      put('revisions', {
        id: uid(),
        lessonId: item.id,
        version: item.rev,
        by: item.by,
        createdAt: item.updatedAt,
        content: item,
      }),
    );
  await env.store.commit(changes);
  return item;
}
export function editable(item: Content) {
  const { id, state, updatedAt, by, source, publishRequested, rev, ...input } = item;
  return input;
}
export async function contentAction(
  env: Env,
  actor: Actor,
  ids: string[],
  action: 'publish' | 'archive' | 'restore' | 'request',
  confirmed: boolean,
  extra: Change[] = [],
  revision?: number,
) {
  allow(actor, action === 'request' ? 'content:write' : 'content:publish');
  if (action !== 'request' && !confirmed) throw new ApiError(422, 'Konfirmasi tindakan diperlukan.');
  const fetched = await env.store.list('content', { ids, limit: ids.length });
  if (fetched.length !== ids.length) throw new ApiError(404, 'Konten tidak ditemukan.');
  const records = ids.map((id) => fetched.find((n) => n.id === id)!);
  const set = new Set(ids);
  const available = new Set(action === 'publish' ? (await catalog(env.store)).map((n) => n.id) : []);
  const linked = [
    ...new Set(records.flatMap((n) => n.blocks.filter((b) => b.type === 'quiz').map((b) => b.props.quizId!))),
  ];
  const quizzes =
    action === 'publish' && linked.length
      ? await env.store.list('quizzes', { ids: linked, limit: 1000 })
      : [];
  const out: Content[] = [];
  const changes: Change[] = [...extra];
  for (const item of records) {
    if (revision !== undefined && item.rev !== revision)
      throw new ApiError(409, 'Materi telah berubah sejak disetujui.');
    if (action === 'publish') {
      if (item.kind === 'lesson' && !item.blocks.length)
        throw new ApiError(422, 'Materi harus memiliki blok sebelum diterbitkan.');
      if (item.parentId && !set.has(item.parentId) && !available.has(item.parentId))
        throw new ApiError(422, 'Terbitkan induk terlebih dahulu.');
      for (const link of item.blocks.filter((b) => b.type === 'quiz')) {
        if (quizzes.find((q) => q.id === link.props.quizId)?.state !== 'published')
          throw new ApiError(422, 'Terbitkan semua kuis yang ditautkan sebelum menerbitkan materi.');
      }
    }
    if (action === 'request' && item.state !== 'draft')
      throw new ApiError(422, 'Hanya draf yang dapat diajukan.');
    const next: Content = {
      ...item,
      state:
        action === 'publish'
          ? 'published'
          : action === 'archive'
            ? 'archived'
            : action === 'restore'
              ? 'draft'
              : item.state,
      rev: item.rev + 1,
      publishRequested: action === 'request',
      updatedAt: now(),
    };
    changes.push(put('content', next, item), audit(actor, 'content.' + action, item.id));
    out.push(next);
  }
  await env.store.commit(changes);
  return out;
}
export async function saveQuestions(env: Env, actor: Actor, input: unknown, recordId?: string) {
  allow(actor, 'content:write');
  const values = parse(z.array(questionInput).min(1).max(100), input);
  const previous = recordId ? await required(env.store, 'questions', recordId) : null;
  if (previous && (actor.source === 'ai' || actor.profile.role !== 'admin')) {
    const quizzes = await env.store.list('quizzes', {
      eq: { state: 'published', chapterId: previous.chapterId },
      limit: 1000,
    });
    if (quizzes.some((q) => q.questionIds.includes(previous.id)))
      throw new ApiError(403, 'Soal pada kuis terbit memerlukan administrator.');
  }
  if (recordId && values.length !== 1) throw new ApiError(422, 'Pembaruan hanya menerima satu soal.');
  const chapterIds = [...new Set(values.map((v) => v.chapterId))];
  const chapters = await env.store.list('content', { ids: chapterIds, limit: 100 });
  if (chapters.length !== chapterIds.length || chapters.some((v) => v.kind !== 'chapter'))
    throw new ApiError(422, 'Bab soal tidak valid.');
  const records = values.map((v) => ({ ...v, id: previous?.id ?? uid() }));
  await env.store.commit([
    ...records.map((v) => put('questions', v, previous)),
    audit(actor, recordId ? 'question.update' : 'question.create', records.map((v) => v.id).join(',')),
  ]);
  return records;
}
export async function saveQuiz(
  env: Env,
  actor: Actor,
  input: unknown,
  recordId?: string,
  state?: Quiz['state'],
  confirmed = false,
) {
  allow(actor, state ? 'content:publish' : 'content:write');
  if (state && !confirmed) throw new ApiError(422, 'Konfirmasi tindakan diperlukan.');
  const data = parse(quizInput, input);
  const prev = recordId ? await required(env.store, 'quizzes', recordId) : null;
  if (prev?.state === 'published' && actor.profile.role !== 'admin')
    throw new ApiError(403, 'Perubahan kuis terbit memerlukan administrator.');
  if (actor.source === 'ai' && prev?.state === 'published')
    throw new ApiError(409, 'Kuis terbit tidak dapat diubah melalui MCP.');
  const questions = await env.store.list('questions', { ids: data.questionIds, limit: 100 });
  if (questions.length !== data.questionIds.length || questions.some((q) => q.chapterId !== data.chapterId))
    throw new ApiError(422, 'Pilih soal dari bab yang sama.');
  const item: Quiz = { ...data, id: prev?.id ?? uid(), state: state ?? prev?.state ?? 'draft' };
  await env.store.commit([
    put('quizzes', item, prev),
    audit(actor, state ? 'quiz.' + state : 'quiz.save', item.id),
  ]);
  return item;
}
export function quizVisible(q: Quiz) {
  return q.state === 'published' && (!q.opensAt || q.opensAt <= now()) && (!q.closesAt || q.closesAt > now());
}
export const quizCard = (q: Quiz) => ({
  id: q.id,
  title: q.title,
  description: q.description,
  chapterId: q.chapterId,
  count: q.count ?? q.questionIds.length,
  duration: q.duration,
  threshold: q.threshold,
  opensAt: q.opensAt,
  closesAt: q.closesAt,
});
export async function quizPublic(store: Store, q: Quiz) {
  return quizVisible(q) && (await visible(store, await store.get('content', q.chapterId)));
}
export function exposed(attempt: Awaited<ReturnType<typeof startAttempt>>): Attempt {
  const { key, partial, quizSnapshot, ...safe } = attempt;
  return safe;
}
export async function startAttempt(env: Env, user: Profile, quizId: string, mode: Mode, previousId?: string) {
  const quiz = await required(env.store, 'quizzes', quizId);
  if (!(await quizPublic(env.store, quiz))) throw new ApiError(404, 'Kuis belum tersedia.');
  const found = await env.store.list('questions', { ids: quiz.questionIds, limit: 100 });
  const byId = new Map(found.map((q) => [q.id, q]));
  const bank = quiz.questionIds.map((i) => byId.get(i)).filter((v): v is Question => !!v);
  let key = quiz.randomQuestions && mode === 'exam' ? shuffled(bank) : bank;
  if (mode === 'remedial') {
    const prev = previousId ? await required(env.store, 'attempts', previousId) : null;
    if (!prev || prev.userId !== user.id || prev.quizId !== quizId || !prev.submittedAt || !prev.weak.length)
      throw new ApiError(422, 'Selesaikan kuis atau latihan terlebih dahulu.');
    const unseen = key.filter(
      (q) => prev.weak.includes(q.indicator) && !prev.questions.some((p) => p.id === q.id),
    );
    key = [...unseen, ...key.filter((q) => prev.weak.includes(q.indicator) && !unseen.includes(q))];
  }
  key = key.slice(0, quiz.count ?? key.length);
  if (!key.length) throw new ApiError(422, 'Soal belum tersedia.');
  const item = {
    id: uid(),
    userId: user.id,
    quizId,
    title: quiz.title,
    mode,
    key,
    quizSnapshot: quiz,
    partial: quiz.partial,
    questions: key.map((q) => ({
      ...publicQuestion(q),
      choices:
        quiz.randomOptions &&
        mode === 'exam' &&
        ['single', 'multiple', 'image', 'boolean', 'equation'].includes(q.type)
          ? shuffled(q.choices)
          : q.choices,
    })),
    answers: {},
    startedAt: now(),
    expiresAt: mode === 'exam' ? new Date(Date.now() + quiz.duration * 60000).toISOString() : null,
    submittedAt: null,
    score: null,
    feedback: {},
    weak: [],
    flags: [],
    threshold: quiz.threshold,
    rev: 1,
  };
  await env.store.commit([put('attempts', item, null)]);
  return item as import('./store.ts').AttemptRecord;
}
export const responseSchema = z.union([
  z.string().max(1000),
  z.number().finite(),
  z.array(id).max(20),
  z.record(id, id).refine((v) => Object.keys(v).length <= 20),
]);
export async function changeAttempt(
  env: Env,
  user: Profile,
  id: string,
  action: 'read' | 'answer' | 'submit',
  input?: { questionId: string; value?: ResponseValue; flag?: boolean },
) {
  for (let tries = 0; tries < 3; tries++) {
    const prev = await required(env.store, 'attempts', id);
    if (prev.userId !== user.id) throw new ApiError(404, 'Percobaan tidak ditemukan.');
    if (prev.submittedAt) return prev;
    const expired = !!prev.expiresAt && prev.expiresAt <= now();
    if (action === 'read' && !expired) return prev;
    const item = structuredClone(prev);
    item.rev++;
    if (action === 'answer' && !expired && input) {
      const q = item.key.find((q) => q.id === input.questionId);
      if (!q) throw new ApiError(422, 'Soal tidak tersedia.');
      if (input.flag !== undefined)
        item.flags = input.flag ? [...new Set([...item.flags, q.id])] : item.flags.filter((v) => v !== q.id);
      if (input.value !== undefined) {
        item.answers[q.id] = input.value;
        if (item.mode !== 'exam') item.feedback[q.id] = grade(q, input.value, item.partial);
      }
    }
    if (action === 'submit' || expired) {
      item.submittedAt = now();
      item.feedback = Object.fromEntries(
        item.key.map((q) => [q.id, grade(q, item.answers[q.id], item.partial)]),
      );
      const total = item.key.reduce((a, q) => a + q.weight, 0);
      item.score =
        Math.round(
          (item.key.reduce((a, q) => a + q.weight * item.feedback[q.id].fraction, 0) / total) * 10000,
        ) / 100;
      item.weak = [
        ...new Set(
          Object.values(item.feedback)
            .filter((f) => !f.correct)
            .map((f) => f.indicator),
        ),
      ];
    }
    try {
      await env.store.commit([put('attempts', item, prev)]);
      return item;
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 409) throw e;
    }
  }
  throw new ApiError(409, 'Percobaan berubah. Coba lagi.');
}
export async function submitExpired(env: Env) {
  const attempts = await env.store.list('attempts', {
    eq: { mode: 'exam', submittedAt: null },
    before: { field: 'expiresAt', value: now() },
    sort: 'expiresAt',
    limit: 8,
  });
  if (!attempts.length) return;
  const ids = [...new Set(attempts.map((a) => a.userId))];
  const profiles = await env.store.list('profiles', { ids, limit: ids.length });
  await Promise.all(
    attempts.map((a) => {
      const profile = profiles.find((p) => p.id === a.userId);
      return profile ? changeAttempt(env, profile, a.id, 'read') : null;
    }),
  );
}
export async function profileStats(store: Store, userId: string) {
  const [progress, attempts, bookmarks, cards] = await Promise.all([
    store.list('progress', { eq: { userId }, limit: 500, sort: 'updatedAt', desc: true }),
    store.list('attempts', { eq: { userId }, limit: 100, sort: 'startedAt', desc: true }),
    store.list('bookmarks', { eq: { userId }, limit: 500 }),
    store.list('cards', { eq: { userId }, limit: 500 }),
  ]);
  const masteryByIndicator = new Map<string, { chapterId: string; indicator: string; score: number }>();
  for (const a of attempts) {
    if (!a.submittedAt) continue;
    const indicators = new Map<string, number[]>();
    for (const f of Object.values(a.feedback))
      indicators.set(f.indicator, [...(indicators.get(f.indicator) ?? []), f.fraction]);
    for (const [indicator, results] of indicators) {
      const key = a.quizSnapshot.chapterId + '|' + indicator;
      if (!masteryByIndicator.has(key))
        masteryByIndicator.set(key, {
          chapterId: a.quizSnapshot.chapterId,
          indicator,
          score: Math.round((results.reduce((a, b) => a + b, 0) / results.length) * 100),
        });
    }
  }
  return {
    progress,
    mastery: [...masteryByIndicator.values()],
    attempts: attempts.map((a) => ({
      id: a.id,
      title: a.title,
      quizId: a.quizId,
      mode: a.mode,
      score: a.score,
      submittedAt: a.submittedAt,
      startedAt: a.startedAt,
      weak: a.weak,
      threshold: a.threshold,
    })),
    bookmarks: bookmarks.map((b) => b.lessonId),
    cards,
  };
}
export async function updateProgress(
  env: Env,
  user: Profile,
  lessonId: string,
  position: number,
  completed: boolean,
) {
  const lesson = await required(env.store, 'content', lessonId);
  if (lesson.kind !== 'lesson' || !(await visible(env.store, lesson)))
    throw new ApiError(404, 'Materi tidak ditemukan.');
  const id = user.id + '_' + lessonId;
  for (let tries = 0; tries < 3; tries++) {
    const prev = await env.store.get('progress', id);
    const item: Progress = {
      id,
      userId: user.id,
      lessonId,
      position,
      completed: completed || prev?.completed === true,
      updatedAt: now(),
    };
    try {
      await env.store.commit([put('progress', item, prev)]);
      return item;
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 409) throw e;
    }
  }
  throw new ApiError(409, 'Progres berubah. Coba lagi.');
}
export async function saveMedia(
  env: Env,
  actor: Actor,
  name: string,
  alt: string,
  folder: string,
  bytes: Uint8Array,
) {
  allow(actor, 'content:write');
  if (bytes.length === 0 || bytes.length > 5 * 1024 * 1024)
    throw new ApiError(422, 'Ukuran berkas harus di bawah 5 MiB.');
  const hex = [...bytes.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const mime = hex.startsWith('89504e470d0a1a0a')
    ? 'image/png'
    : hex.startsWith('ffd8ff')
      ? 'image/jpeg'
      : hex.startsWith('52494646') && hex.endsWith('57454250')
        ? 'image/webp'
        : hex.startsWith('255044462d')
          ? 'application/pdf'
          : hex.startsWith('494433')
            ? 'audio/mpeg'
            : hex.slice(8, 16) === '66747970'
              ? 'video/mp4'
              : undefined;
  if (!mime) throw new ApiError(422, 'Format berkas yang didukung: PNG, JPEG, WebP, PDF, MP3, MP4.');
  const id = uid();
  const media = {
    id,
    name: name.slice(0, 180),
    alt: alt.slice(0, 600),
    folder: folder.slice(0, 120),
    mime,
    size: bytes.length,
    createdAt: now(),
    url: '/api/media/' + id,
  };
  await env.blobs.put(id, bytes, mime);
  try {
    await env.store.commit([put('media', media, null), audit(actor, 'media.upload', id)]);
  } catch (e) {
    await env.blobs.remove(id);
    throw e;
  }
  return media;
}

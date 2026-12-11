import { z } from 'zod';
import { id, nodeInput, nodeKinds, now, questionInput, quizInput, uid } from '../shared/model.ts';
import type { Content, Question, Quiz } from '../shared/model.ts';
import { allow, audit, parse } from './domain.ts';
import type { Actor } from './domain.ts';
import { ApiError, put } from './store.ts';
import type { Change, Env } from './store.ts';

export const backupInput = z.strictObject({
  version: z.literal(1),
  content: z.array(z.strictObject({ id, content: nodeInput })).max(130),
  questions: z.array(z.strictObject({ id, question: questionInput })).max(130),
  quizzes: z.array(z.strictObject({ id, quiz: quizInput })).max(100),
});
export async function importBackup(env: Env, actor: Actor, input: unknown) {
  allow(actor, 'content:write');
  const backup = parse(backupInput, input);
  const nodes = new Map(backup.content.map((x) => [x.id, { next: uid(), ...x }]));
  const questions = new Map(backup.questions.map((x) => [x.id, { next: uid(), ...x }]));
  const quizzes = new Map(backup.quizzes.map((x) => [x.id, { next: uid(), ...x }]));
  if (
    nodes.size !== backup.content.length ||
    questions.size !== backup.questions.length ||
    quizzes.size !== backup.quizzes.length
  )
    throw new ApiError(422, 'Cadangan memiliki ID ganda.');
  const changes: Change[] = [];
  for (const n of nodes.values()) {
    const parent = n.content.parentId ? nodes.get(n.content.parentId) : null;
    if (
      n.content.kind === 'level'
        ? n.content.parentId !== null
        : !parent || parent.content.kind !== nodeKinds[nodeKinds.indexOf(n.content.kind) - 1]
    )
      throw new ApiError(422, 'Induk cadangan tidak lengkap.');
    if (n.content.kind !== 'lesson' && n.content.blocks.length)
      throw new ApiError(422, 'Blok hanya tersedia pada materi.');
    const blocks = n.content.blocks.map((b) => {
      if (b.type !== 'quiz') return b;
      const q = quizzes.get(b.props.quizId!);
      if (!q) throw new ApiError(422, 'Referensi kuis cadangan tidak ditemukan.');
      return { ...b, props: { ...b.props, quizId: q.next } };
    });
    const item: Content = {
      ...n.content,
      blocks,
      parentId: parent?.next ?? null,
      id: n.next,
      state: 'draft',
      source: actor.source,
      by: actor.profile.id,
      updatedAt: now(),
      rev: 1,
    };
    changes.push(put('content', item, null));
    if (item.kind === 'lesson')
      changes.push(
        put(
          'revisions',
          { id: uid(), lessonId: item.id, version: 1, by: item.by, createdAt: item.updatedAt, content: item },
          null,
        ),
      );
  }
  for (const q of questions.values()) {
    const chapter = nodes.get(q.question.chapterId);
    if (chapter?.content.kind !== 'chapter')
      throw new ApiError(422, 'Bab pada soal tidak ditemukan dalam cadangan.');
    const item: Question = { ...q.question, chapterId: chapter.next, id: q.next };
    changes.push(put('questions', item, null));
  }
  for (const q of quizzes.values()) {
    const chapter = nodes.get(q.quiz.chapterId);
    const selected = q.quiz.questionIds.map((v) => questions.get(v));
    if (
      chapter?.content.kind !== 'chapter' ||
      selected.some((v) => v?.question.chapterId !== q.quiz.chapterId)
    )
      throw new ApiError(422, 'Bab atau bank soal kuis tidak cocok.');
    const item: Quiz = {
      ...q.quiz,
      chapterId: chapter.next,
      id: q.next,
      state: 'draft',
      questionIds: selected.map((v) => v!.next),
    };
    changes.push(put('quizzes', item, null));
  }
  await env.store.commit([...changes, audit(actor, 'backup.import', 'catalog')]);
  return { content: nodes.size, questions: questions.size, quizzes: quizzes.size };
}

import { z } from 'zod';

export const blockTypes = [
  'heading',
  'paragraph',
  'rich_text',
  'markdown',
  'equation',
  'image',
  'video',
  'audio',
  'attachment',
  'table',
  'divider',
  'callout',
  'analogy',
  'definition',
  'important',
  'warning',
  'misconception',
  'example',
  'accordion',
  'toggle',
  'concept_map',
  'timeline',
  'chart',
  'diagram',
  'simulation',
  'quiz',
  'flashcard',
  'summary',
  'source',
] as const;
export const questionTypes = [
  'single',
  'multiple',
  'boolean',
  'statements',
  'assertion',
  'matching',
  'short',
  'number',
  'blank',
  'ordering',
  'image',
  'equation',
] as const;
export const nodeKinds = ['level', 'grade', 'semester', 'subject', 'chapter', 'lesson'] as const;
export const states = ['draft', 'published', 'archived'] as const;
export const id = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-zA-Z0-9_-]+$/);
export const title = z.string().trim().min(1).max(180);
export const componentKeys = [
  'function',
  'trigonometry',
  'geometry',
  'vectors',
  'matrices',
  'forces',
  'motion',
  'equilibrium',
  'reaction',
  'molecule',
  'biology',
  'timeline',
  'concept_map',
  'comparison',
  'parameters',
  'steps',
] as const;
const mediaUrl = z
  .string()
  .max(2000)
  .refine(
    (v) => /^https:\/\//i.test(v) || /^\/api\/media\/[a-zA-Z0-9_-]+$/.test(v),
    'Gunakan URL HTTPS atau aset BelajarNyok.',
  );
const label = z.string().max(600);
export const interactive = z
  .strictObject({
    type: z.enum(componentKeys),
    version: z.literal(1),
    label: title,
    min: z.number().finite().min(-100).max(100).optional(),
    max: z.number().finite().min(-100).max(100).optional(),
    initial: z.number().finite().optional(),
    step: z.number().min(0.001).max(100).optional(),
    points: z
      .array(z.tuple([z.number().finite(), z.number().finite()]))
      .max(80)
      .optional(),
    items: z
      .array(z.strictObject({ label, detail: label, value: z.number().optional() }))
      .max(40)
      .optional(),
  })
  .refine(
    (v) =>
      (v.min ?? -3) < (v.max ?? 3) &&
      (v.initial === undefined || (v.initial >= (v.min ?? -3) && v.initial <= (v.max ?? 3))),
    'Rentang parameter tidak valid.',
  );
export const block = z
  .strictObject({
    id,
    type: z.enum(blockTypes),
    version: z.literal(1),
    order: z.number().int().min(0).max(10000),
    props: z.strictObject({
      title: title.optional(),
      text: z.string().max(30000).optional(),
      url: mediaUrl.optional(),
      alt: label.optional(),
      rows: z.array(z.array(label).max(12)).max(60).optional(),
      points: z
        .array(z.strictObject({ name: label, value: z.number().finite() }))
        .max(80)
        .optional(),
      config: interactive.optional(),
      quizId: id.optional(),
      answer: label.optional(),
    }),
  })
  .superRefine((b, c) => {
    const p = b.props;
    const valid =
      b.type === 'divider' ||
      (['diagram', 'simulation', 'concept_map', 'timeline'].includes(b.type)
        ? !!p.config
        : ['image', 'video', 'audio', 'attachment', 'source'].includes(b.type)
          ? !!p.url
          : b.type === 'table'
            ? !!p.rows?.length
            : b.type === 'chart'
              ? !!p.points?.length
              : b.type === 'quiz'
                ? !!p.quizId
                : b.type === 'flashcard'
                  ? !!p.text && !!p.answer
                  : !!(p.text || p.title));
    if (!valid) c.addIssue({ code: 'custom', message: 'Properti blok wajib belum lengkap.' });
  });
export const blocks = z
  .array(block)
  .max(150)
  .refine((v) => new Set(v.map((b) => b.id)).size === v.length, 'ID blok harus unik.');
export const nodeInput = z.strictObject({
  kind: z.enum(nodeKinds),
  parentId: id.nullable(),
  title,
  description: z.string().max(2000).default(''),
  order: z.number().int().min(0).default(0),
  theme: z.enum(['purple', 'blue', 'green', 'pink', 'orange']).default('purple'),
  sample: z.boolean().default(false),
  minutes: z.number().int().min(1).max(120).default(10),
  blocks: blocks.default([]),
});
export const questionInput = z
  .strictObject({
    title,
    type: z.enum(questionTypes),
    prompt: z.string().min(1).max(10000),
    chapterId: id,
    indicator: title,
    difficulty: z.enum(['mudah', 'sedang', 'sulit']).default('sedang'),
    tags: z.array(label).max(30).default([]),
    weight: z.number().positive().max(100).default(1),
    explanation: z.string().min(1).max(10000),
    hint: label.optional(),
    choices: z.array(z.strictObject({ id, label })).max(20).default([]),
    answer: z.union([
      z.string().min(1).max(1000),
      z.array(id).min(1).max(20),
      z.number().finite(),
      z.record(id, id),
    ]),
    tolerance: z.number().min(0).max(1e6).default(0),
    image: mediaUrl.optional(),
    sources: z.array(mediaUrl).max(20).default([]),
  })
  .superRefine((q, c) => {
    const ids = q.choices.map((o) => o.id),
      unique = new Set(ids);
    let valid = ids.length === unique.size;
    if (['single', 'image', 'assertion', 'equation', 'boolean'].includes(q.type))
      valid &&= ids.length >= 2 && typeof q.answer === 'string' && unique.has(q.answer);
    if (['multiple', 'ordering'].includes(q.type))
      valid &&=
        ids.length >= 2 &&
        Array.isArray(q.answer) &&
        q.answer.every((a) => unique.has(a)) &&
        new Set(q.answer).size === q.answer.length &&
        (q.type !== 'ordering' || q.answer.length === ids.length);
    if (['statements', 'matching'].includes(q.type))
      valid &&=
        ids.length >= 2 &&
        typeof q.answer === 'object' &&
        !Array.isArray(q.answer) &&
        Object.keys(q.answer).length === ids.length &&
        ids.every((k) => Object.hasOwn(q.answer as object, k)) &&
        Object.values(q.answer).every((v) =>
          q.type === 'statements' ? ['true', 'false'].includes(v) : unique.has(v),
        );
    if (q.type === 'image') valid &&= !!q.image;
    if (q.type === 'number') valid &&= typeof q.answer === 'number';
    if (['short', 'blank'].includes(q.type)) valid &&= typeof q.answer === 'string' && !!q.answer.trim();
    if (!valid) c.addIssue({ code: 'custom', message: 'Kunci jawaban dan opsi tidak konsisten.' });
  });
export const quizInput = z
  .strictObject({
    title,
    description: z.string().max(2000).default(''),
    chapterId: id,
    questionIds: z
      .array(id)
      .min(1)
      .max(100)
      .refine((v) => new Set(v).size === v.length),
    count: z.number().int().min(1).max(100).optional(),
    duration: z.number().int().min(1).max(240).default(30),
    randomQuestions: z.boolean().default(true),
    randomOptions: z.boolean().default(false),
    partial: z.boolean().default(false),
    threshold: z.number().min(0).max(100).default(75),
    opensAt: z.iso.datetime().nullable().default(null),
    closesAt: z.iso.datetime().nullable().default(null),
  })
  .refine(
    (q) =>
      (!q.count || q.count <= q.questionIds.length) && (!q.opensAt || !q.closesAt || q.opensAt < q.closesAt),
    'Jumlah soal atau jadwal tidak valid.',
  );
export type Block = z.infer<typeof block>;
export type NodeInput = z.infer<typeof nodeInput>;
export type State = (typeof states)[number];
export type Question = z.infer<typeof questionInput> & { id: string };
export type Quiz = z.infer<typeof quizInput> & { id: string; state: State };
export type Content = NodeInput & {
  id: string;
  state: State;
  updatedAt: string;
  by: string;
  source: 'human' | 'ai' | 'sample';
  publishRequested?: boolean;
  rev: number;
};
export type PublicQuestion = Omit<Question, 'answer' | 'explanation' | 'tolerance'>;
export type ResponseValue = z.infer<typeof questionInput>['answer'];
export type Mode = 'practice' | 'exam' | 'remedial';
export type Feedback = {
  correct: boolean;
  fraction: number;
  answer: ResponseValue;
  explanation: string;
  indicator: string;
};
export type Attempt = {
  id: string;
  userId: string;
  quizId: string;
  title: string;
  mode: Mode;
  questions: PublicQuestion[];
  answers: Record<string, ResponseValue>;
  startedAt: string;
  expiresAt: string | null;
  submittedAt: string | null;
  score: number | null;
  feedback: Record<string, Feedback>;
  weak: string[];
  flags: string[];
  threshold: number;
  rev: number;
};
export type Profile = {
  id: string;
  name: string;
  email: string;
  role: 'student' | 'admin' | 'editor';
  theme: 'light' | 'dark' | 'system';
};
export type Progress = {
  id: string;
  userId: string;
  lessonId: string;
  position: number;
  completed: boolean;
  updatedAt: string;
};
export type Media = {
  id: string;
  name: string;
  mime: string;
  size: number;
  alt: string;
  folder: string;
  createdAt: string;
  url: string;
};
export type Revision = {
  id: string;
  lessonId: string;
  version: number;
  createdAt: string;
  by: string;
  content: Content;
};
export type Audit = {
  id: string;
  actor: string;
  action: string;
  resource: string;
  at: string;
  source: 'human' | 'ai';
};
export const uid = () => crypto.randomUUID();
export const now = () => new Date().toISOString();
export const draftBlock = (type: Block['type'] = 'paragraph', order = 0): Block => ({
  id: uid(),
  version: 1,
  type,
  order,
  props: { text: '' },
});
export const blockLabels: Record<Block['type'], string> = {
  heading: 'Judul',
  paragraph: 'Paragraf',
  rich_text: 'Teks kaya',
  markdown: 'Markdown',
  equation: 'Rumus matematika',
  image: 'Gambar',
  video: 'Video',
  audio: 'Audio',
  attachment: 'Lampiran',
  table: 'Tabel',
  divider: 'Pemisah',
  callout: 'Catatan',
  analogy: 'Analogi',
  definition: 'Definisi',
  important: 'Konsep penting',
  warning: 'Peringatan',
  misconception: 'Miskonsepsi',
  example: 'Contoh soal',
  accordion: 'Akordeon',
  toggle: 'Konten lipat',
  concept_map: 'Peta konsep',
  timeline: 'Linimasa',
  chart: 'Bagan',
  diagram: 'Diagram interaktif',
  simulation: 'Simulasi',
  quiz: 'Kuis',
  flashcard: 'Kartu belajar',
  summary: 'Rangkuman',
  source: 'Referensi',
};

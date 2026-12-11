import { describe, expect, it } from 'vitest';
import { grade, publicQuestion } from '../shared/scoring';
import { block, interactive, questionInput } from '../shared/model';
import type { Question } from '../shared/model';
const q = (type: Question['type'], answer: Question['answer'], tolerance = 0): Question => ({
  id: 'test',
  type,
  answer,
  tolerance,
  title: 'Contoh',
  prompt: 'Pertanyaan',
  chapterId: 'bab',
  indicator: 'Konsep',
  tags: [],
  difficulty: 'mudah',
  explanation: 'Uraian',
  weight: 1,
  choices: [
    { id: 'a', label: 'A' },
    { id: 'b', label: 'B' },
    { id: 'c', label: 'C' },
  ],
  sources: [],
});
describe('scoring and block contracts', () => {
  it('hides correct answers and explanations from public question objects', () => {
    expect(publicQuestion(q('single', 'a'))).not.toHaveProperty('answer');
    expect(publicQuestion(q('single', 'a'))).not.toHaveProperty('explanation');
  });
  it('scores mutually exclusive answers and Indonesian decimal input', () => {
    expect(grade(q('single', 'a'), 'b', false).fraction).toBe(0);
    expect(grade(q('number', 1.5, 0.05), '1,52', false).correct).toBe(true);
    expect(grade(q('number', 0), ' ', false).correct).toBe(false);
  });
  it('scores partial multiple answers without rewarding guessing all choices', () => {
    expect(grade(q('multiple', ['a', 'b']), ['a'], true).fraction).toBe(0.5);
    expect(grade(q('multiple', ['a', 'b']), ['a', 'b', 'c'], true).fraction).toBe(0.5);
    expect(grade(q('multiple', ['a', 'b']), ['a', 'b', 'c'], false).correct).toBe(false);
  });
  it('scores per-statement and order responses', () => {
    expect(grade(q('statements', { a: 'true', b: 'false' }), { a: 'true', b: 'true' }, true).fraction).toBe(
      0.5,
    );
    expect(grade(q('ordering', ['a', 'b']), ['b', 'a'], true).fraction).toBe(0);
  });
  it('normalizes short answers and handles missing answers', () => {
    expect(grade(q('short', 'Energi Kinetik'), ' energi   kinetik ', false).correct).toBe(true);
    expect(grade(q('boolean', 'a'), undefined, false).correct).toBe(false);
  });
  it('rejects mismatched choices, unsafe media URLs, undeclared scripts and ranges', () => {
    const { id, ...question } = q('single', 'z');
    expect(questionInput.safeParse(question).success).toBe(false);
    expect(
      block.safeParse({ id: 'a', version: 1, order: 0, type: 'image', props: { url: 'javascript:alert(1)' } })
        .success,
    ).toBe(false);
    const config = { type: 'function', version: 1, label: 'Grafik', min: -2, max: 3 };
    expect(interactive.safeParse({ ...config, min: 10 }).success).toBe(false);
    expect(interactive.safeParse({ ...config, code: 'alert(1)' }).success).toBe(false);
  });
});

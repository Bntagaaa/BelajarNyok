import type { Feedback, PublicQuestion, Question, ResponseValue } from './model.ts';
const normalize = (v: unknown) =>
  String(v ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('id-ID');
export function grade(q: Question, given: ResponseValue | undefined, partial: boolean): Feedback {
  let fraction = 0;
  if (given !== undefined) {
    if (q.type === 'number') {
      const value =
        typeof given === 'number'
          ? given
          : typeof given === 'string' && given.trim()
            ? Number(given.replace(',', '.'))
            : NaN;
      fraction = Number(
        Number.isFinite(value) && Math.abs(value - Number(q.answer)) <= q.tolerance + Number.EPSILON,
      );
    } else if (Array.isArray(q.answer) && Array.isArray(given)) {
      if (q.type === 'ordering')
        fraction = Number(given.length === q.answer.length && q.answer.every((a, i) => given[i] === a));
      else {
        const expected = new Set(q.answer),
          actual = new Set(given);
        const correct = [...actual].filter((v) => expected.has(v)).length;
        fraction = partial
          ? Math.max(0, (correct - (actual.size - correct)) / expected.size)
          : Number(correct === expected.size && actual.size === expected.size);
      }
    } else if (
      typeof q.answer === 'object' &&
      !Array.isArray(q.answer) &&
      typeof given === 'object' &&
      !Array.isArray(given)
    ) {
      const keys = Object.keys(q.answer),
        correct = keys.filter((k) => (q.answer as Record<string, string>)[k] === given[k]).length;
      fraction = partial
        ? correct / keys.length
        : Number(correct === keys.length && Object.keys(given).length === keys.length);
    } else if (typeof q.answer === 'string' && typeof given === 'string')
      fraction = Number(
        ['short', 'blank'].includes(q.type) ? normalize(given) === normalize(q.answer) : given === q.answer,
      );
  }
  return {
    correct: fraction === 1,
    fraction,
    answer: q.answer,
    explanation: q.explanation,
    indicator: q.indicator,
  };
}
export function publicQuestion(q: Question): PublicQuestion {
  const { answer, explanation, tolerance, ...publicFields } = q;
  return publicFields;
}
export function shuffled<T>(values: T[]): T[] {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

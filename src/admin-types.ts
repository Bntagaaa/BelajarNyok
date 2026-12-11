import type { Audit, Content, Media, Question, Quiz } from '../shared/model';
export type DashboardData = {
  content: Content[];
  questions: Question[];
  quizzes: Quiz[];
  userCount: number;
  activity: Audit[];
  media: Media[];
};
export const kindNames = {
  level: 'Jenjang',
  grade: 'Kelas',
  semester: 'Semester',
  subject: 'Mata pelajaran',
  chapter: 'Bab',
  lesson: 'Materi',
};
export const stateNames = { draft: 'Draf', published: 'Terbit', archived: 'Arsip' };

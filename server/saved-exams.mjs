import { examConfigs } from '../src/data/exams/index.ts';
import { accountError } from './account-domain.mjs';

const examIds = new Set(examConfigs.map(exam => exam.id));

export const savedExamSchema = `
  CREATE TABLE IF NOT EXISTS saved_exams (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exam_id TEXT NOT NULL,
    saved_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, exam_id)
  ) STRICT
`;

export function studyQuery(db, runtime) {
  return async function query(sql, params, read = false) {
    if (runtime === 'postgres') {
      let index = 0;
      return (await db.query(sql.replaceAll('?', () => '$' + ++index), params)).rows;
    }
    if (runtime === 'edge') {
      const statement = db.prepare(sql).bind(...params);
      return read ? (await statement.all()).results : statement.run();
    }
    const statement = db.prepare(sql);
    return read ? statement.all(...params) : statement.run(...params);
  };
}

export function openSavedExams(db, runtime) {
  if (runtime === 'sqlite') db.exec(savedExamSchema);

  const query = studyQuery(db, runtime);

  return {
    async list(userId) {
      const rows = await query('SELECT exam_id, saved_at FROM saved_exams WHERE user_id = ? ORDER BY saved_at DESC, exam_id', [userId], true);
      return rows.map(row => ({ examId: row.exam_id, savedAt: Number(row.saved_at) }));
    },
    async set(userId, input) {
      const { examId, saved } = input ?? {};
      if (!examIds.has(examId) || typeof saved !== 'boolean') {
        throw accountError(400, 'Choose a valid exam and save action.', 'invalid_saved_exam');
      }
      if (saved) {
        await query('INSERT INTO saved_exams (user_id, exam_id, saved_at) VALUES (?, ?, ?) ON CONFLICT (user_id, exam_id) DO NOTHING', [userId, examId, Date.now()]);
      } else {
        await query('DELETE FROM saved_exams WHERE user_id = ? AND exam_id = ?', [userId, examId]);
      }
      return { examId, saved };
    },
  };
}

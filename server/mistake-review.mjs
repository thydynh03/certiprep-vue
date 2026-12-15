import { accountError } from './account-domain.mjs';
import { studyQuery } from './saved-exams.mjs';
import { isCorrect, validAnswers } from '../src/exam.ts';

export function openMistakeReview(db, runtime, attempts) {
  if (runtime === 'sqlite') db.exec(`
    CREATE TABLE IF NOT EXISTS reviewed_mistakes (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      attempt_id TEXT NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
      question_id TEXT NOT NULL,
      reviewed_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, attempt_id, question_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS account_study_state (
      user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      attempt_id TEXT REFERENCES attempts(id) ON DELETE SET NULL,
      question_id TEXT,
      swipelate_v1_read INTEGER NOT NULL DEFAULT 0
    ) STRICT;
  `);
  const query = studyQuery(db, runtime);
  const eligible = status => status === 'submitted' || status === 'expired';
  const invalid = () => accountError(400, 'Choose a question from a graded attempt.', 'invalid_review_question');
  const validId = value => typeof value === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(value);
  async function gradedMistakes(userId, attemptId) {
    if (!validId(attemptId)) throw invalid();
    const report = await attempts.get(userId, attemptId);
    if (!eligible(report.status)) throw invalid();
    return report.questions.filter(question => !question.unscored && !isCorrect(question, report.attempt.answers[question.id]));
  }
  async function reviewedIds(userId, attemptId) {
    const rows = await query('SELECT question_id FROM reviewed_mistakes WHERE user_id = ? AND attempt_id = ?', [userId, attemptId], true);
    return rows.map(row => row.question_id);
  }
  async function savePosition(userId, attemptId, questionId) {
    await query(`
      INSERT INTO account_study_state (user_id, attempt_id, question_id) VALUES (?, ?, ?)
      ON CONFLICT (user_id) DO UPDATE SET attempt_id = excluded.attempt_id, question_id = excluded.question_id
    `, [userId, attemptId, questionId]);
  }
  function nextPending(mistakes, reviewed, after) {
    const start = mistakes.findIndex(question => question.id === after) + 1;
    return [...mistakes.slice(start), ...mistakes.slice(0, start)]
      .find(question => !reviewed.includes(question.id))?.id ?? null;
  }
  return {
    async state(userId) {
      const [row] = await query('SELECT attempt_id, question_id, swipelate_v1_read FROM account_study_state WHERE user_id = ?', [userId], true);
      return { attemptId: row?.attempt_id ?? null, questionId: row?.question_id ?? null, noticeRead: Boolean(row?.swipelate_v1_read) };
    },
    async readNotice(userId) {
      await query(`
        INSERT INTO account_study_state (user_id, swipelate_v1_read) VALUES (?, 1)
        ON CONFLICT (user_id) DO UPDATE SET swipelate_v1_read = 1
      `, [userId]);
      return { noticeRead: true };
    },
    async resume(userId, input) {
      const { attemptId, questionId } = input ?? {};
      const mistakes = await gradedMistakes(userId, attemptId);
      if (questionId != null && !mistakes.some(question => question.id === questionId)) throw invalid();
      const reviewed = await reviewedIds(userId, attemptId);
      const next = questionId && !reviewed.includes(questionId) ? questionId : nextPending(mistakes, reviewed, questionId);
      await savePosition(userId, attemptId, next);
      return { questionId: next, reviewed };
    },
    async list(userId, attemptId) {
      if (!validId(attemptId)) throw invalid();
      return { reviewed: await reviewedIds(userId, attemptId) };
    },
    async submit(userId, input) {
      const { attemptId, questionId, answer } = input ?? {};
      if (!validId(attemptId) || typeof questionId !== 'string' || questionId.length > 160 || !Array.isArray(answer) || !answer.length) throw invalid();
      const mistakes = await gradedMistakes(userId, attemptId);
      const question = mistakes.find(item => item.id === questionId);
      if (!question || !validAnswers(question, answer)) throw invalid();
      const correct = isCorrect(question, answer);
      if (correct) await query(`
        INSERT INTO reviewed_mistakes (user_id, attempt_id, question_id, reviewed_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (user_id, attempt_id, question_id) DO NOTHING
      `, [userId, attemptId, questionId, Date.now()]);
      if (!correct) return { correct };
      const reviewed = await reviewedIds(userId, attemptId);
      const nextQuestionId = nextPending(mistakes, reviewed, questionId);
      await savePosition(userId, attemptId, nextQuestionId);
      return { correct, nextQuestionId, reviewed };
    },
  };
}

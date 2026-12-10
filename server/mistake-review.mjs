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
    ) STRICT
  `);
  const query = studyQuery(db, runtime);
  const eligible = status => status === 'submitted' || status === 'expired';
  const invalid = () => accountError(400, 'Choose a question from a graded attempt.', 'invalid_review_question');
  const validId = value => typeof value === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(value);
  return {
    async list(userId, attemptId) {
      if (!validId(attemptId)) throw invalid();
      const rows = await query('SELECT question_id FROM reviewed_mistakes WHERE user_id = ? AND attempt_id = ?', [userId, attemptId], true);
      return { reviewed: rows.map(row => row.question_id) };
    },
    async submit(userId, input) {
      const { attemptId, questionId, answer } = input ?? {};
      if (!validId(attemptId) || typeof questionId !== 'string' || questionId.length > 160 || !Array.isArray(answer) || !answer.length) throw invalid();
      const report = await attempts.get(userId, attemptId);
      if (!eligible(report.status)) throw invalid();
      const question = report.questions.find(item => item.id === questionId);
      if (!question || isCorrect(question, report.attempt.answers[question.id]) || !validAnswers(question, answer)) throw invalid();
      const correct = isCorrect(question, answer);
      if (correct) await query(`
        INSERT INTO reviewed_mistakes (user_id, attempt_id, question_id, reviewed_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (user_id, attempt_id, question_id) DO NOTHING
      `, [userId, attemptId, questionId, Date.now()]);
      return { correct };
    },
  };
}

import { createHash } from 'node:crypto';
import { caseStudies, examConfigs } from '../src/data/exams/index.ts';
import { createAttempt, isComplete, percentCorrect, presentQuestion, scoreAttempt, validAnswers } from '../src/exam.ts';
import { HISTORY_CAP, isEntry } from '../src/history.ts';
import { incidentMessages } from '../src/proctor-rules.ts';

const DAY = 24 * 60 * 60 * 1000;
const MAX_INCIDENTS = 200;

function withScenario(question) {
  if (question.scenario || !question.caseId || !Object.hasOwn(caseStudies, question.caseId)) return question;
  return {
    ...question,
    scenario: {
      title: question.caseId === 'northwind' ? 'Northwind Field Labs' : question.caseId,
      sections: caseStudies[question.caseId],
    },
  };
}

export function createAttemptDomain(readBank, options = {}) {
  const { counts = {} } = options;
  let banks;
  const externalCache = new Map();
  function buildBank(config, name, rawQuestions) {
    const questions = rawQuestions.map(withScenario);
    const byId = new Map(questions.map(question => [question.id, question]));
    if (!questions.length || questions.length !== byId.size || questions.some(q => !q.answer?.length || !validAnswers(q, q.answer))) {
      throw new Error(`Invalid question bank: ${name}`);
    }
    const version = createHash('sha256').update(JSON.stringify({ config, questions })).digest('hex');
    return { config, questions, byId, version };
  }
  function getBanks() {
    banks ??= new Map(examConfigs.flatMap(config => {
      const name = config.id === 'demo' ? 'demo-advanced' : config.id;
      const raw = readBank(name);
      if (raw === undefined) return [];
      return [[config.id, buildBank(config, name, raw)]];
    }));
    return banks;
  }

  const error = (status, message, code) => Object.assign(new Error(message), { status, code });
  const invalid = message => error(400, message, 'invalid_attempt');
  const missing = () => error(404, 'Attempt not found.', 'attempt_not_found');
  const stale = () => error(409, 'This attempt changed in another tab. Reload its progress.', 'revision_conflict');
  const storedJson = value => typeof value === 'string' ? JSON.parse(value) : value;

  function catalog() {
    const loaded = getBanks();
    return examConfigs.flatMap(config => {
      const bank = loaded.get(config.id);
      if (bank) return [{ examId: config.id, count: bank.questions.length }];
      const count = counts[config.id];
      return Number.isInteger(count) && count > 0 ? [{ examId: config.id, count }] : [];
    });
  }

  function validateStartInput({ examId, delivery, agreement, strict, checkinMs, mode } = {}) {
    const config = examConfigs.find(c => c.id === examId);
    if (!config || (delivery !== 'onvue' && delivery !== 'center') || agreement !== true ||
        (mode !== undefined && mode !== 'exam' && mode !== 'practice') ||
        (strict !== undefined && typeof strict !== 'boolean') ||
        (checkinMs !== undefined && (!Number.isSafeInteger(checkinMs) || checkinMs < 0 || checkinMs > DAY))) {
      throw invalid('Choose an exam and delivery type, and accept the practice agreement.');
    }
    return config;
  }

  function resolveBank(examId) {
    const bank = getBanks().get(examId) ?? externalCache.get(examId);
    return bank ?? null;
  }

  function cacheBank(config, rawQuestions) {
    const name = config.id === 'demo' ? 'demo-advanced' : config.id;
    const bank = buildBank(config, name, rawQuestions);
    externalCache.set(config.id, bank);
    return bank;
  }

  function startBank(input = {}) {
    const config = validateStartInput(input);
    const bank = resolveBank(config.id);
    if (!bank) throw invalid('Choose an exam and delivery type, and accept the practice agreement.');
    return bank;
  }

  function newAttempt(user, bank, stamp, { delivery, checkinMs, mode }) {
    return { ...createAttempt(bank.questions, user.displayName, stamp, bank.config), delivery,
      mode: mode === 'practice' ? 'practice' : 'exam', incidents: [],
      ...(checkinMs === undefined ? {} : { checkinMs }) };
  }

  function domainState(row) {
    return { attempt: storedJson(row.state_json), questions: storedJson(row.questions_json) };
  }

  function project(row, serverNow, progressOnly = false) {
    const attempt = storedJson(row.state_json);
    const skipQuestions = progressOnly && row.status === 'active' && attempt.mode !== 'practice';
    const questions = skipQuestions ? null : storedJson(row.questions_json).map(withScenario);
    const revealed = !skipQuestions && row.status === 'active' && attempt.mode === 'practice'
      ? Object.fromEntries(
          questions
            .filter(q => isComplete(q, attempt.answers?.[q.id]))
            .map(q => [q.id, { answer: q.answer, ...(q.explanation ? { explanation: q.explanation } : {}) }]),
        )
      : undefined;
    const state = {
      id: row.id,
      revision: row.revision,
      status: row.status,
      config: storedJson(row.config_json),
      attempt,
      ...(revealed ? { revealed } : {}),
      ...(row.score_json ? { score: storedJson(row.score_json) } : {}),
      serverNow,
    };
    if (progressOnly && row.status === 'active') return state;
    return { ...state, questions: row.status === 'active' ? questions.map(presentQuestion) : questions };
  }

  function locked(attempt, question) {
    return question?.caseId && attempt.closedCases.includes(question.caseId);
  }

  function applyAction({ attempt, questions }, input, stamp) {
    switch (input?.type) {
      case 'answer':
      case 'flag': {
        const question = questions[attempt.current];
        if (question?.id !== input.questionId || locked(attempt, question)) throw invalid('That question is not open.');
        if (input.type === 'answer') {
          if (!Array.isArray(input.choices) || !validAnswers(question, input.choices)) throw invalid('Invalid answer choices.');
          if (input.choices.length) attempt.answers[question.id] = input.choices;
          else delete attempt.answers[question.id];
        } else {
          if (typeof input.flagged !== 'boolean') throw invalid('Flag state must be a boolean.');
          const flagged = attempt.flagged.filter(id => id !== question.id);
          attempt.flagged = input.flagged ? [...flagged, question.id] : flagged;
        }
        break;
      }
      case 'navigate': {
        const current = questions[attempt.current];
        const review = input.review === true;
        if (!review && (!Number.isInteger(input.current) || input.current < 0 || input.current >= questions.length)) {
          throw invalid('That question does not exist.');
        }
        const destination = review ? undefined : questions[input.current];
        if (locked(attempt, destination)) throw invalid('That case study is closed.');
        if (current?.caseId && !locked(attempt, current) && current.caseId !== destination?.caseId) {
          if (input.leaveCase !== true) throw error(409, 'Confirm leaving this case study.', 'case_confirmation');
          attempt.closedCases.push(current.caseId);
        }
        if (destination) attempt.current = input.current;
        break;
      }
      case 'incident': {
        if (input.kind === 'reminder' && attempt.delivery === 'onvue') break;
        if (attempt.delivery !== 'onvue' || typeof input.kind !== 'string' || !Object.hasOwn(incidentMessages, input.kind)) {
          throw invalid('This incident is unavailable for this exam.');
        }
        if (attempt.incidents.length < MAX_INCIDENTS) {
          attempt.incidents.push({ at: stamp, kind: input.kind, message: incidentMessages[input.kind] });
        }
        break;
      }
      default:
        throw invalid('Unrecognized attempt action.');
    }
  }

  function verifiedHistory(row) {
    const attempt = storedJson(row.state_json);
    const score = storedJson(row.score_json);
    const config = storedJson(row.config_json);
    return {
      id: row.id, source: 'server', status: row.status, examId: config.id, examCode: config.code,
      delivery: attempt.delivery, date: row.completed_at, score: score.scaled, passed: score.passed,
      percent: percentCorrect(score.correct, score.scoredCount ?? attempt.ids.length), domains: score.domains,
      timeUsedMs: row.completed_at - attempt.startedAt, checkinMs: attempt.checkinMs ?? 0, incidents: attempt.incidents.length,
    };
  }

  function updateSnapshot(row, { attempt, questions }, status, stamp) {
    const config = status === 'active' ? null : storedJson(row.config_json);
    let score = null;
    if (config) {
      attempt.completedAt = stamp;
      if (status === 'expired') attempt.timedOut = true;
      if (status === 'revoked') attempt.revoked = true;
      score = scoreAttempt(questions, attempt, config);
    }
    return { ...row, status, revision: row.revision + 1, state_json: attempt, score_json: score, completed_at: stamp };
  }

  function changeSnapshot(row, input, stamp, submit) {
    if (!Number.isSafeInteger(input?.revision) || input.revision !== row.revision) throw stale();
    const state = domainState(row);
    if (!submit) applyAction(state, input, stamp);
    const revoked = row.strict && state.attempt.incidents.filter(incident => incident.kind !== 'reminder').length >= 3;
    const status = submit ? 'submitted' : revoked ? 'revoked' : 'active';
    return updateSnapshot(row, state, status, status === 'active' ? null : stamp);
  }

  function transitionEvent(row) {
    return { userId: row.user_id, attemptId: row.id, examId: storedJson(row.config_json).id, status: row.status };
  }

  function mergeHistory(verified, imported) {
    return [...verified.map(verifiedHistory), ...imported.map(row => storedJson(row.summary_json))]
      .sort((a, b) => b.date - a.date).slice(0, HISTORY_CAP);
  }

  function legacySummary(entry, stamp) {
    if (!isEntry(entry) || !/^[a-zA-Z0-9_.-]{1,100}$/.test(entry.id)) throw invalid('Invalid legacy result.');
    const config = examConfigs.find(c => c.id === entry.examId);
    if (!config || entry.examCode !== config.code || entry.date > stamp + DAY || entry.percent > 100 || entry.score < 100 || entry.score > 1000 ||
        entry.timeUsedMs > DAY || entry.checkinMs > DAY || !Number.isSafeInteger(entry.date) || !Number.isSafeInteger(entry.incidents)) {
      throw invalid('Legacy result is outside the accepted range.');
    }
    const domains = Object.entries(entry.domains);
    if (domains.length > 20 || domains.some(([key, v]) => !key.length || key.length > 160 || Object.hasOwn(Object.prototype, key) ||
        !Number.isSafeInteger(v.total) || !Number.isSafeInteger(v.correct) || v.correct > v.total || v.total > 100)) {
      throw invalid('Invalid legacy domain totals.');
    }
    const { id, delivery, date, score, percent, passed, timeUsedMs, checkinMs, incidents } = entry;
    return { id, examId: config.id, examCode: config.code, delivery, date, score, percent, passed, timeUsedMs, checkinMs, incidents,
      domains: Object.fromEntries(domains.map(([name, { total, correct }]) => [name, { total, correct }])), source: 'legacy' };
  }

  function importSummaries(entries, stamp) {
    if (!Array.isArray(entries) || entries.length > HISTORY_CAP) throw invalid('Invalid legacy history.');
    return entries.map(entry => legacySummary(entry, stamp));
  }

  return {
    catalog, validateStartInput, resolveBank, cacheBank, startBank, newAttempt, project, missing, stale, domainState,
    updateSnapshot, changeSnapshot, transitionEvent, mergeHistory, importSummaries,
  };
}

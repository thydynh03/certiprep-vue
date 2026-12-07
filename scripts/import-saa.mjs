import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Only read from the source repository. Every output is rooted in this project.
const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = resolve(process.argv[2] ?? 'E:/XBRAIN_AWS/aws-exam-prep-new');
const source = resolve(sourceRoot, 'src/data/questions.json');
const output = resolve(project, 'src/data/exams/saa-c03.json');
const raw = JSON.parse((await readFile(source, 'utf8')).replace(/^\uFEFF/, ''));
if (!Array.isArray(raw)) throw new Error('Expected an array of questions');
const imported = [];
const skipped = [];
const ids = new Set();
const stems = new Set();
for (const [index, row] of raw.entries()) {
  try {
    if (!row || typeof row !== 'object') throw new Error('Invalid record');
    const id = String(row.question_id ?? row.id ?? '').trim();
    const stem = typeof row.question === 'string' ? row.question.trim() : '';
    if (!id || !stem) throw new Error('Missing id or question');
    if (ids.has(id) || stems.has(stem)) throw new Error('Duplicate id or stem');
    if (!row.choices || typeof row.choices !== 'object' || Array.isArray(row.choices)) throw new Error('Invalid choices');
    const options = Object.entries(row.choices).map(([key, text]) => ({ key: key.trim().toUpperCase(), text: typeof text === 'string' ? text.trim() : '' }));
    if (/\/\/IMG\/\//.test(stem) || options.some(o => /\/\/IMG\/\//.test(o.text))) throw new Error('Contains missing image (//IMG//)');
    if (options.length < 2 || options.some(o => !/^[A-Z]$/.test(o.key) || !o.text) || new Set(options.map(o => o.key)).size !== options.length) throw new Error('Invalid options');
    const rawAnswer = Array.isArray(row.answer) ? row.answer.join('') : String(row.answer ?? '');
    if (!/^[A-Za-z,\s]+$/.test(rawAnswer)) throw new Error('Invalid answer format');
    const answer = [...new Set(rawAnswer.toUpperCase().replace(/[,\s]/g, '').split(''))].sort();
    if (!answer.length || answer.some(key => !options.some(o => o.key === key))) throw new Error('Answer not in options');
    const question = { id, stem, options, answer, multi: answer.length > 1 };
    if (typeof row.answer_description === 'string' && row.answer_description.trim()) question.explanation = row.answer_description.trim();
    // Source "topic" is not an AWS domain; do not invent domain assignments.
    if (typeof row.domain === 'string' && row.domain.trim()) question.domain = row.domain.trim();
    imported.push(question);
    ids.add(id);
    stems.add(stem);
  } catch (error) {
    skipped.push({ index, id: row?.question_id ?? row?.id ?? null, reason: error.message });
  }
}
if (imported.length < 65) throw new Error(`Only ${imported.length} valid questions; need at least 65. Output not written.`);
await mkdir(dirname(output), { recursive: true });
await writeFile(output, JSON.stringify(imported, null, 2) + '\n', 'utf8');
const report = {
  source, output: 'src/data/exams/saa-c03.json', sourceCount: raw.length,
  imported: imported.length, skipped,
  multi: imported.filter(q => q.multi).length,
  withExplanation: imported.filter(q => q.explanation).length,
  withDomain: imported.filter(q => q.domain).length,
};
await writeFile(resolve(project, 'scripts/import-report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
console.log(`Imported ${report.imported} questions; skipped ${skipped.length}.`);
console.log(`Multiple response: ${report.multi}; explanations: ${report.withExplanation}; domains: ${report.withDomain}.`);
for (const row of skipped) console.log(`Skipped ${row.id ?? row.index}: ${row.reason}`);
console.log(`Written ${output}`);

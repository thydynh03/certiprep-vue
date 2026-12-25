import type { Question } from './exam';
import saaUrl from './data/exams/saa-c03.json?url';
import { importedBankLoaders } from './imported-bank-loaders';

/** Each bank is a separate chunk, fetched on demand instead of living in the main bundle. */
const loaders: Record<string, () => Promise<{ default: unknown }>> = {
  'sap-c03-a': () => import('./data/exams/sap-c03-a.json'),
  'sap-c03-b': () => import('./data/exams/sap-c03-b.json'),
  'sap-c03-c': () => import('./data/exams/sap-c03-c.json'),
  'sap-c03-d': () => import('./data/exams/sap-c03-d.json'),
  'sap-c03-1': () => import('./data/exams/sap-c03-1.json'),
  'sap-c03-2': () => import('./data/exams/sap-c03-2.json'),
  'sap-c03-3': () => import('./data/exams/sap-c03-3.json'),
  'sap-c03-4': () => import('./data/exams/sap-c03-4.json'),
  'saa-c03-review-1': () => import('./data/exams/saa-c03-review-1.json'),
  'saa-c03-review-2': () => import('./data/exams/saa-c03-review-2.json'),
  'saa-c03-review-3': () => import('./data/exams/saa-c03-review-3.json'),
  'saa-c03-review-4': () => import('./data/exams/saa-c03-review-4.json'),
  'saa-c03-review-5': () => import('./data/exams/saa-c03-review-5.json'),
  demo: () => import('./data/exams/demo-advanced.json'),
  'saa-c03-2': () => import('./data/exams/saa-c03-2.json'),
  'saa-c03-3': () => import('./data/exams/saa-c03-3.json'),
  'saa-c03-4': () => import('./data/exams/saa-c03-4.json'),
  'saa-c03-5': () => import('./data/exams/saa-c03-5.json'),
  'saa-c03-6': () => import('./data/exams/saa-c03-6.json'),
  'saa-c03-7': () => import('./data/exams/saa-c03-7.json'),
  'saa-c03-8': () => import('./data/exams/saa-c03-8.json'),
  'saa-c03-9': () => import('./data/exams/saa-c03-9.json'),
  'saa-c03-10': () => import('./data/exams/saa-c03-10.json'),
  'saa-c03-jbs-1': () => import('./data/exams/saa-c03-jbs-1.json'),
  'saa-c03-jbs-2': () => import('./data/exams/saa-c03-jbs-2.json'),
  'saa-c03-jbs-3': () => import('./data/exams/saa-c03-jbs-3.json'),
  'saa-c03-jbs-4': () => import('./data/exams/saa-c03-jbs-4.json'),
  'saa-c03-jbs-5': () => import('./data/exams/saa-c03-jbs-5.json'),
  'saa-c03-jbs-6': () => import('./data/exams/saa-c03-jbs-6.json'),
  'saa-c03-spm-1': () => import('./data/exams/saa-c03-spm-1.json'),
  'saa-c03-spm-2': () => import('./data/exams/saa-c03-spm-2.json'),
  'saa-c03-spm-3': () => import('./data/exams/saa-c03-spm-3.json'),
  'dva-c02': () => import('./data/exams/dva-c02.json'),
  'dva-c02-2': () => import('./data/exams/dva-c02-2.json'),
  'dva-c02-3': () => import('./data/exams/dva-c02-3.json'),
  'dva-c02-4': () => import('./data/exams/dva-c02-4.json'),
  'dva-c02-5': () => import('./data/exams/dva-c02-5.json'),
  'dva-c02-6': () => import('./data/exams/dva-c02-6.json'),
  'dva-c02-nds-1': () => import('./data/exams/dva-c02-nds-1.json'),
  'aif-c01': () => import('./data/exams/aif-c01.json'),
  'clf-c02': () => import('./data/exams/clf-c02.json'),
  'az-900': () => import('./data/exams/az-900.json'),
  'ai-900': () => import('./data/exams/ai-900.json'),
  'ai-102': () => import('./data/exams/ai-102.json'),
  'gcp-cdl': () => import('./data/exams/gcp-cdl.json'),
  ...importedBankLoaders,
};

async function loadSaa(): Promise<Question[]> {
  const response = await fetch(saaUrl);
  if (!response.ok) throw new Error('Question bank request failed');
  const bank: Question[] = await response.json();
  if (!Array.isArray(bank) || bank.length < 65) throw new Error('Question bank is incomplete');
  return bank;
}

export async function loadAllBanks(): Promise<Record<string, Question[]>> {
  const entries = await Promise.all([
    loadSaa().then(b => ['saa-c03', b] as const),
    ...Object.entries(loaders).map(async ([id, load]) => [id, (await load()).default as Question[]] as const),
  ]);
  return Object.fromEntries(entries);
}

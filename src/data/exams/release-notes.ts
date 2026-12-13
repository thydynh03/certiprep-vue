import importedManifest from './imported-manifest.json';

export interface ReleaseBankEntry {
  id: string;
  code: string;
  title: string;
  provider: 'aws' | 'azure' | 'cisco';
  totalQuestions: number;
}

const entries = (importedManifest as ReleaseBankEntry[]).map(({ id, code, title, provider, totalQuestions }) => ({
  id,
  code,
  title,
  provider,
  totalQuestions,
}));

export const latestRelease = {
  date: '2026-12-13',
  totalBanks: entries.length,
  totalQuestions: entries.reduce((sum, item) => sum + item.totalQuestions, 0),
  byProvider: {
    aws: entries.filter(item => item.provider === 'aws').length,
    azure: entries.filter(item => item.provider === 'azure').length,
    cisco: entries.filter(item => item.provider === 'cisco').length,
  },
  entries,
};

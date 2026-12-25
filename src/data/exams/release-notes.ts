import importedManifest from './imported-manifest.json';
import { reviewSets } from './index.ts';

export type ReleaseProvider = 'aws' | 'azure' | 'cisco' | 'gcp' | 'anthropic';

export interface ReleaseBankEntry {
  id: string;
  code: string;
  title: string;
  provider: ReleaseProvider;
  totalQuestions: number;
}

export interface BankRelease {
  date: string;
  entries: ReleaseBankEntry[];
  totalBanks: number;
  totalQuestions: number;
  /** Providers in this release, with the code when a provider has only one, e.g. "AWS SAA-C03, Cisco". */
  providers: string;
  /** Bank count per provider, e.g. "AWS: 15 · Cisco: 37". */
  breakdown: string;
}

const PROVIDER_LABELS: Record<ReleaseProvider, string> = {
  aws: 'AWS', azure: 'Microsoft', cisco: 'Cisco', gcp: 'Google Cloud', anthropic: 'Anthropic',
};
/** Manifest entries written before releases were dated belong to the first import. */
const FIRST_IMPORT = '2026-12-13';
export const REVIEW_SETS_RELEASE = '2026-12-25';

type DatedEntry = ReleaseBankEntry & { releasedAt?: string };

const dated: DatedEntry[] = [
  ...reviewSets.map(set => ({
    id: set.id, code: set.code, title: set.title, provider: 'aws' as const, totalQuestions: set.count, releasedAt: REVIEW_SETS_RELEASE,
  })),
  ...(importedManifest as DatedEntry[]),
];

function toRelease(date: string, items: DatedEntry[]): BankRelease {
  const counts = new Map<ReleaseProvider, number>();
  const codes = new Map<ReleaseProvider, Set<string>>();
  for (const { provider, code } of items) {
    counts.set(provider, (counts.get(provider) ?? 0) + 1);
    codes.set(provider, (codes.get(provider) ?? new Set()).add(code));
  }
  return {
    date,
    entries: items.map(({ id, code, title, provider, totalQuestions }) => ({ id, code, title, provider, totalQuestions })),
    totalBanks: items.length,
    totalQuestions: items.reduce((sum, item) => sum + item.totalQuestions, 0),
    providers: [...codes].map(([provider, set]) => [PROVIDER_LABELS[provider], ...(set.size === 1 ? set : [])].join(' ')).join(', '),
    breakdown: [...counts].map(([provider, count]) => `${PROVIDER_LABELS[provider]}: ${count}`).join(' · '),
  };
}

/** Newest release first. */
export const bankReleases: BankRelease[] = [...new Set(dated.map(item => item.releasedAt ?? FIRST_IMPORT))]
  .sort((a, b) => b.localeCompare(a))
  .map(date => toRelease(date, dated.filter(item => (item.releasedAt ?? FIRST_IMPORT) === date)));

export const latestRelease = bankReleases[0];

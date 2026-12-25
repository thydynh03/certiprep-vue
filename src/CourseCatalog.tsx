import { useEffect, useMemo, useState } from 'react';
import { examConfigs, examPlan, reviewSets, sapSets } from './data/exams';
import type { ExamConfig } from './data/exams';
import { importedExamMeta } from './data/exams/imported';
import { useI18n } from './i18n';
import SapComparison from './SapComparison';
import CatalogUpdates from './CatalogUpdates';

type ProviderId = 'aws' | 'anthropic' | 'gcp' | 'azure' | 'devops' | 'comptia' | 'isc2' | 'cisco' | 'pmi' | 'tutorial';
type FilterId = 'all' | ProviderId;
type CertTier = 'Foundational' | 'Associate' | 'Professional' | 'Specialty' | 'Expert' | 'Tutorial';
type TierFilter = 'all' | CertTier;

interface ProviderMeta {
  id: ProviderId;
  label: string;
  logo: string;
}

interface CertMeta {
  provider: ProviderId;
  tier: CertTier;
  badge?: string;
  baseTitle: string;
  setLabel?: string;
}

interface PlannedCert {
  id: string;
  code: string;
  title: string;
  provider: ProviderId;
  tier: CertTier;
  badge?: string;
}

interface CertSet {
  config: ExamConfig;
  setLabel: string;
  source: string;
  count: number;
  minutes: number;
}

interface CertGroup {
  code: string;
  title: string;
  provider: ProviderId;
  tier: CertTier;
  badge: string;
  sets: CertSet[];
}

function sourceOf(setLabel: string): string {
  const dash = /^([^—–]+?)\s*[—–]\s*/.exec(setLabel);
  if (dash) return dash[1].trim();
  const paren = /\(([^)·]+?)(?:\s*·.*)?\)/.exec(setLabel);
  if (paren) return paren[1].trim();
  const ep = /^(ExamPrepper)\b/i.exec(setLabel);
  if (ep) return 'ExamPrepper';
  return setLabel.trim();
}

const PLANNED_PAGE_SIZE = 12;

const PROVIDERS: Record<ProviderId, ProviderMeta> = {
  aws: { id: 'aws', label: 'AWS', logo: '/logos/aws.svg' },
  anthropic: { id: 'anthropic', label: 'Anthropic', logo: '/logos/anthropic.svg' },
  gcp: { id: 'gcp', label: 'Google Cloud', logo: '/logos/gcp.svg' },
  azure: { id: 'azure', label: 'Microsoft Azure', logo: '/logos/azure.svg' },
  devops: { id: 'devops', label: 'CNCF & DevOps', logo: '/logos/kubernetes.svg' },
  comptia: { id: 'comptia', label: 'CompTIA', logo: '/logos/comptia.svg' },
  isc2: { id: 'isc2', label: '(ISC)²', logo: '/logos/isc2.svg' },
  cisco: { id: 'cisco', label: 'Cisco', logo: '/logos/cisco.svg' },
  pmi: { id: 'pmi', label: 'PMI', logo: '/logos/pmi.svg' },
  tutorial: { id: 'tutorial', label: 'Exam tutorial', logo: '/logos/tutorial.svg' },
};

const ACTIVE_META: Record<string, CertMeta> = {
  'saa-c03': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png', baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: 'Practice Set 1 (Core)' },
  'saa-c03-2': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png', baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: 'Practice Set 2 (Passleader)' },
  'saa-c03-3': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png', baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: 'Practice Set 3 (Passleader)' },
  'saa-c03-4': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png', baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: 'Practice Set 4 (Passleader)' },
  'saa-c03-5': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png', baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: 'Practice Set 5 (Passleader)' },
  'saa-c03-6': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png', baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: 'Practice Set 6 (Passleader)' },
  'saa-c03-7': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png', baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: 'Practice Set 7 (Passleader)' },
  'saa-c03-8': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png', baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: 'Practice Set 8 (Passleader)' },
  'saa-c03-9': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png', baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: 'Practice Set 9 (Passleader)' },
  'saa-c03-10': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png', baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: 'Practice Set 10 (Passleader · 52q)' },
  'saa-c03-jbs-1': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png', baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: 'JBS — Practice Set 1' },
  'saa-c03-jbs-2': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png', baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: 'JBS — Practice Set 2' },
  'saa-c03-jbs-3': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png', baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: 'JBS — Practice Set 3' },
  'saa-c03-jbs-4': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png', baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: 'JBS — Practice Set 4' },
  'saa-c03-jbs-5': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png', baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: 'JBS — Practice Set 5' },
  'saa-c03-jbs-6': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png', baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: 'JBS — Practice Set 6' },
  'saa-c03-spm-1': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png', baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: 'SPM — Practice Set 1' },
  'saa-c03-spm-2': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png', baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: 'SPM — Practice Set 2' },
  'saa-c03-spm-3': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png', baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: 'SPM — Practice Set 3' },
  'dva-c02': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/dva-c02.png', baseTitle: 'AWS Certified Developer - Associate', setLabel: 'SPM — Practice Set 1' },
  'dva-c02-2': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/dva-c02.png', baseTitle: 'AWS Certified Developer - Associate', setLabel: 'SPM — Practice Set 2' },
  'dva-c02-3': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/dva-c02.png', baseTitle: 'AWS Certified Developer - Associate', setLabel: 'SPM — Practice Set 3' },
  'dva-c02-4': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/dva-c02.png', baseTitle: 'AWS Certified Developer - Associate', setLabel: 'SPM — Practice Set 4' },
  'dva-c02-5': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/dva-c02.png', baseTitle: 'AWS Certified Developer - Associate', setLabel: 'SPM — Practice Set 5' },
  'dva-c02-6': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/dva-c02.png', baseTitle: 'AWS Certified Developer - Associate', setLabel: 'SPM — Practice Set 6' },
  'dva-c02-nds-1': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/dva-c02.png', baseTitle: 'AWS Certified Developer - Associate', setLabel: 'NDS — Practice Set 1' },
  'aif-c01': { provider: 'aws', tier: 'Foundational', badge: '/logos/badges/aif-c01.png', baseTitle: 'AWS Certified AI Practitioner', setLabel: 'Practice Set 1' },
  'clf-c02': { provider: 'aws', tier: 'Foundational', badge: '/logos/badges/clf-c02.png', baseTitle: 'AWS Certified Cloud Practitioner', setLabel: 'Practice Set 1' },
  'az-900': { provider: 'azure', tier: 'Foundational', badge: '/logos/badges/az-900.png', baseTitle: 'Microsoft Azure Fundamentals', setLabel: 'Practice Set 1' },
  'ai-900': { provider: 'azure', tier: 'Foundational', badge: '/logos/badges/ai-900.png', baseTitle: 'Microsoft Azure AI Fundamentals', setLabel: 'Practice Set 1' },
  'ai-102': { provider: 'azure', tier: 'Associate', badge: '/logos/badges/ai-102.png', baseTitle: 'Microsoft Azure AI Engineer Associate (legacy practice)', setLabel: 'Practice Set 1' },
  'gcp-cdl': { provider: 'gcp', tier: 'Foundational', badge: '/logos/badges/gcp-cdl.png', baseTitle: 'Google Cloud Digital Leader', setLabel: 'Practice Set 1' },
  demo: { provider: 'tutorial', tier: 'Tutorial', badge: '/logos/tutorial.svg', baseTitle: 'Advanced question types demo', setLabel: 'Interactive Demo' },
  ...Object.fromEntries(sapSets.map(set => [set.id, {
    provider: 'aws', tier: 'Professional', badge: '/logos/badges/sap-c02.png',
    baseTitle: 'AWS Certified Solutions Architect - Professional', setLabel: set.setLabel,
  } satisfies CertMeta])),
  ...Object.fromEntries(reviewSets.map(set => [set.id, {
    provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png',
    baseTitle: 'AWS Certified Solutions Architect - Associate', setLabel: set.setLabel,
  } satisfies CertMeta])),
  ...importedExamMeta,
};

const PLANNED_CERTS: PlannedCert[] = [
  // AWS
  { id: 'sap-c02', code: 'SAP-C02', title: 'AWS Certified Solutions Architect - Professional', provider: 'aws', tier: 'Professional', badge: '/logos/badges/sap-c02.png' },
  { id: 'dop-c02', code: 'DOP-C02', title: 'AWS Certified DevOps Engineer - Professional', provider: 'aws', tier: 'Professional', badge: '/logos/badges/dop-c02.png' },
  { id: 'soa-c02', code: 'SOA-C02', title: 'AWS Certified SysOps Administrator - Associate', provider: 'aws', tier: 'Associate', badge: '/logos/badges/soa-c02.png' },
  { id: 'scs-c02', code: 'SCS-C02', title: 'AWS Certified Security - Specialty', provider: 'aws', tier: 'Specialty', badge: '/logos/badges/scs-c02.png' },
  { id: 'dea-c01', code: 'DEA-C01', title: 'AWS Certified Data Engineer - Associate', provider: 'aws', tier: 'Associate' },
  { id: 'mla-c01', code: 'MLA-C01', title: 'AWS Certified Machine Learning Engineer - Associate', provider: 'aws', tier: 'Associate' },
  { id: 'mls-c01', code: 'MLS-C01', title: 'AWS Certified Machine Learning - Specialty', provider: 'aws', tier: 'Specialty' },
  { id: 'ans-c01', code: 'ANS-C01', title: 'AWS Certified Advanced Networking - Specialty', provider: 'aws', tier: 'Specialty' },
  { id: 'dbs-c01', code: 'DBS-C01', title: 'AWS Certified Database - Specialty', provider: 'aws', tier: 'Specialty' },

  // Anthropic / Claude
  { id: 'cca-f', code: 'CCA-F', title: 'Claude Certified Architect - Foundations', provider: 'anthropic', tier: 'Foundational' },
  { id: 'ccar-p', code: 'CCAR-P', title: 'Claude Certified Architect - Professional', provider: 'anthropic', tier: 'Professional' },
  { id: 'ccdv-f', code: 'CCDV-F', title: 'Claude Certified Developer - Foundations', provider: 'anthropic', tier: 'Foundational' },
  { id: 'ccao-f', code: 'CCAO-F', title: 'Claude Certified Associate - Foundations', provider: 'anthropic', tier: 'Foundational' },

  // Google Cloud
  { id: 'gcp-ace', code: 'ACE', title: 'Google Cloud Associate Cloud Engineer', provider: 'gcp', tier: 'Associate' },
  { id: 'gcp-pca', code: 'PCA', title: 'Google Professional Cloud Architect', provider: 'gcp', tier: 'Professional' },
  { id: 'gcp-pde', code: 'PDE', title: 'Google Professional Data Engineer', provider: 'gcp', tier: 'Professional' },
  { id: 'gcp-pcde', code: 'PCDE', title: 'Google Professional Cloud DevOps Engineer', provider: 'gcp', tier: 'Professional' },
  { id: 'gcp-pcse', code: 'PCSE', title: 'Google Professional Cloud Security Engineer', provider: 'gcp', tier: 'Professional' },
  { id: 'gcp-pcne', code: 'PCNE', title: 'Google Professional Cloud Network Engineer', provider: 'gcp', tier: 'Professional' },
  { id: 'gcp-pmle', code: 'PMLE', title: 'Google Professional Machine Learning Engineer', provider: 'gcp', tier: 'Professional' },

  // Microsoft Azure
  { id: 'az-104', code: 'AZ-104', title: 'Microsoft Azure Administrator Associate', provider: 'azure', tier: 'Associate', badge: '/logos/badges/az-104.png' },
  { id: 'az-204', code: 'AZ-204', title: 'Microsoft Azure Developer Associate', provider: 'azure', tier: 'Associate' },
  { id: 'az-500', code: 'AZ-500', title: 'Microsoft Azure Security Engineer Associate', provider: 'azure', tier: 'Associate' },
  { id: 'az-700', code: 'AZ-700', title: 'Microsoft Azure Network Engineer Associate', provider: 'azure', tier: 'Associate' },
  { id: 'az-305', code: 'AZ-305', title: 'Microsoft Azure Solutions Architect Expert', provider: 'azure', tier: 'Expert', badge: '/logos/badges/az-305.png' },
  { id: 'az-400', code: 'AZ-400', title: 'Microsoft DevOps Engineer Expert', provider: 'azure', tier: 'Expert' },
  { id: 'dp-900', code: 'DP-900', title: 'Microsoft Azure Data Fundamentals', provider: 'azure', tier: 'Foundational' },
  { id: 'dp-203', code: 'DP-203', title: 'Microsoft Azure Data Engineer Associate', provider: 'azure', tier: 'Associate' },
  { id: 'sc-900', code: 'SC-900', title: 'Microsoft Security, Compliance, and Identity Fundamentals', provider: 'azure', tier: 'Foundational' },

  // CNCF & DevOps
  { id: 'cka', code: 'CKA', title: 'Certified Kubernetes Administrator', provider: 'devops', tier: 'Associate', badge: '/logos/badges/cka.png' },
  { id: 'ckad', code: 'CKAD', title: 'Certified Kubernetes Application Developer', provider: 'devops', tier: 'Associate', badge: '/logos/kubernetes.svg' },
  { id: 'cks', code: 'CKS', title: 'Certified Kubernetes Security Specialist', provider: 'devops', tier: 'Specialty', badge: '/logos/badges/cks.png' },
  { id: 'kcna', code: 'KCNA', title: 'Kubernetes and Cloud Native Associate', provider: 'devops', tier: 'Foundational', badge: '/logos/kubernetes.svg' },
  { id: 'tf-003', code: 'TA-003', title: 'HashiCorp Certified: Terraform Associate', provider: 'devops', tier: 'Associate', badge: '/logos/terraform.svg' },
  { id: 'dca', code: 'DCA', title: 'Docker Certified Associate', provider: 'devops', tier: 'Associate', badge: '/logos/docker.svg' },
  { id: 'gh-300', code: 'GH-300', title: 'GitHub Copilot Certification', provider: 'devops', tier: 'Foundational', badge: '/logos/github.svg' },
  { id: 'gh-200', code: 'GH-200', title: 'GitHub Actions Certification', provider: 'devops', tier: 'Associate', badge: '/logos/github.svg' },

  // CompTIA
  { id: 'sy0-701', code: 'SY0-701', title: 'CompTIA Security+ (SY0-701)', provider: 'comptia', tier: 'Associate', badge: '/logos/badges/sy0-701.png' },
  { id: 'n10-009', code: 'N10-009', title: 'CompTIA Network+ (N10-009)', provider: 'comptia', tier: 'Associate' },
  { id: '220-1101', code: '220-1101', title: 'CompTIA A+ Core 1 & Core 2', provider: 'comptia', tier: 'Foundational' },
  { id: 'cs0-003', code: 'CS0-003', title: 'CompTIA Cybersecurity Analyst (CySA+)', provider: 'comptia', tier: 'Professional' },

  // (ISC)²
  { id: 'cissp', code: 'CISSP', title: 'Certified Information Systems Security Professional', provider: 'isc2', tier: 'Expert', badge: '/logos/badges/cissp.png' },
  { id: 'ccsp', code: 'CCSP', title: 'Certified Cloud Security Professional', provider: 'isc2', tier: 'Professional' },
  { id: 'isc2-cc', code: 'CC', title: 'Certified in Cybersecurity (ISC2)', provider: 'isc2', tier: 'Foundational' },

  // Cisco
  { id: 'ccna', code: '200-301', title: 'Cisco Certified Network Associate (CCNA)', provider: 'cisco', tier: 'Associate', badge: '/logos/badges/ccna.png' },
  { id: 'ccnp', code: '350-401', title: 'Cisco CCNP Enterprise Core (ENCOR)', provider: 'cisco', tier: 'Professional' },

  // PMI
  { id: 'pmp', code: 'PMP', title: 'Project Management Professional (PMBOK)', provider: 'pmi', tier: 'Professional', badge: '/logos/badges/pmp.png' },
  { id: 'capm', code: 'CAPM', title: 'Certified Associate in Project Management', provider: 'pmi', tier: 'Associate' },
  { id: 'pmi-acp', code: 'PMI-ACP', title: 'PMI Agile Certified Practitioner', provider: 'pmi', tier: 'Professional' },
];

const FILTER_TABS: { id: FilterId; label: string; logo?: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'aws', label: 'AWS', logo: '/logos/aws.svg' },
  { id: 'anthropic', label: 'Anthropic', logo: '/logos/anthropic.svg' },
  { id: 'gcp', label: 'Google Cloud', logo: '/logos/gcp.svg' },
  { id: 'azure', label: 'Azure', logo: '/logos/azure.svg' },
  { id: 'devops', label: 'DevOps', logo: '/logos/kubernetes.svg' },
  { id: 'comptia', label: 'CompTIA', logo: '/logos/comptia.svg' },
  { id: 'isc2', label: '(ISC)²', logo: '/logos/isc2.svg' },
  { id: 'cisco', label: 'Cisco', logo: '/logos/cisco.svg' },
  { id: 'pmi', label: 'PMI', logo: '/logos/pmi.svg' },
];

export default function CourseCatalog({ banks, selected, active, guest = false, onSelect }: {
  banks: Record<string, number>; selected: string; active: boolean; guest?: boolean; onSelect: (id: string) => void;
}) {
  const { t } = useI18n();
  const [filter, setFilter] = useState<FilterId>('all');
  const [tier, setTier] = useState<TierFilter>('all');
  const [query, setQuery] = useState('');
  const [plannedPage, setPlannedPage] = useState(1);
  const readCourse = () => /^\/courses\/([A-Z0-9-]{1,24})\/?$/.exec(location.pathname)?.[1] ?? null;
  const readSource = () => new URLSearchParams(location.search).get('source');
  const [openCertCode, setOpenCertCode] = useState<string | null>(readCourse);
  const [openSource, setOpenSource] = useState<string | null>(readSource);
  function openCourse(code: string | null, source: string | null = null) {
    const path = code
      ? source
        ? `/courses/${code}?${new URLSearchParams({ source })}`
        : `/courses/${code}`
      : '/';
    history.pushState(null, '', path);
    setOpenCertCode(code);
    setOpenSource(source);
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    const sync = () => {
      setOpenCertCode(readCourse());
      setOpenSource(readSource());
    };
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  const certGroups = useMemo(() => {
    const map = new Map<string, CertGroup>();
    for (const course of examConfigs) {
      if (!(banks[course.id] > 0)) continue;
      const meta = ACTIVE_META[course.id];
      const provider = meta?.provider ?? 'aws';
      const plan = examPlan(course, banks[course.id]);
      let group = map.get(course.code);
      if (!group) {
        group = {
          code: course.code,
          title: meta?.baseTitle ?? course.title,
          provider,
          tier: meta?.tier ?? 'Associate',
          badge: meta?.badge ?? PROVIDERS[provider].logo,
          sets: [],
        };
        map.set(course.code, group);
      }
      const setLabel = meta?.setLabel ?? course.title;
      group.sets.push({
        config: course,
        setLabel,
        source: sourceOf(setLabel),
        count: plan.count,
        minutes: plan.minutes,
      });
    }
    return [...map.values()];
  }, [banks]);

  const activeCodes = useMemo(() => new Set(certGroups.map(g => g.code)), [certGroups]);
  const normalizedQuery = query.trim().toLowerCase();

  const matchesSearch = (code: string, title: string, providerLabel: string) =>
    !normalizedQuery
    || code.toLowerCase().includes(normalizedQuery)
    || title.toLowerCase().includes(normalizedQuery)
    || providerLabel.toLowerCase().includes(normalizedQuery);

  const visibleGroups = useMemo(() => certGroups.filter(g => {
    const providerLabel = PROVIDERS[g.provider].label;
    const sourceMatch = !normalizedQuery || g.sets.some(s => s.source.toLowerCase().includes(normalizedQuery) || s.setLabel.toLowerCase().includes(normalizedQuery));
    return (filter === 'all' || g.provider === filter)
      && (tier === 'all' || g.tier === tier)
      && (matchesSearch(g.code, g.title, providerLabel) || sourceMatch);
  }), [certGroups, filter, tier, normalizedQuery]);

  const visiblePlanned = useMemo(() => PLANNED_CERTS.filter(c => {
    if (activeCodes.has(c.code)) return false;
    const providerLabel = PROVIDERS[c.provider].label;
    return (filter === 'all' || c.provider === filter)
      && (tier === 'all' || c.tier === tier)
      && matchesSearch(c.code, c.title, providerLabel);
  }), [activeCodes, filter, tier, normalizedQuery]);

  const totalPlannedPages = Math.max(1, Math.ceil(visiblePlanned.length / PLANNED_PAGE_SIZE));
  const currentPlannedPage = Math.min(plannedPage, totalPlannedPages);
  const pagedPlanned = visiblePlanned.slice(
    (currentPlannedPage - 1) * PLANNED_PAGE_SIZE,
    currentPlannedPage * PLANNED_PAGE_SIZE,
  );

  const openGroup = openCertCode ? certGroups.find(g => g.code === openCertCode) : undefined;

  if (openGroup) {
    const sourceMap = new Map<string, CertSet[]>();
    for (const set of openGroup.sets) {
      const list = sourceMap.get(set.source) ?? [];
      list.push(set);
      sourceMap.set(set.source, list);
    }
    const sourceEntries = [...sourceMap.entries()];
    const activeSourceSets = openSource ? sourceMap.get(openSource) : undefined;
    const displayedSets = activeSourceSets ?? openGroup.sets;
    const totalQuestions = displayedSets.reduce((sum, s) => sum + s.count, 0);

    return (
      <section aria-labelledby="course-catalog-title" className="course-catalog">
        <div className="cert-detail-header">
          <button
            type="button"
            className="secondary"
            onClick={() => activeSourceSets ? openCourse(openGroup.code) : openCourse(null)}
          >
            {activeSourceSets ? t('catalog.backToCert', { code: openGroup.code }) : t('catalog.allCerts')}
          </button>
          <div className="cert-detail-title">
            <img className="course-badge-img" src={openGroup.badge} alt="" width={48} height={48} decoding="async" />
            <div>
              <h1 id="course-catalog-title">
                {openGroup.code} — {activeSourceSets ? `${openSource} (${openGroup.title})` : openGroup.title}
              </h1>
              <p className="course-details">
                {PROVIDERS[openGroup.provider].label} · {openGroup.tier} · {t('catalog.practiceSets', { count: displayedSets.length })} · {t('catalog.questions', { count: totalQuestions })}
              </p>
            </div>
          </div>
        </div>

        {(openGroup.code === 'SAP-C02' || openGroup.code === 'SAP-C03') && activeCodes.has('SAP-C03') &&
          <SapComparison legacy={openGroup.code === 'SAP-C02'} onSwitch={() => openCourse('SAP-C03')} />}
        {active && <p>{t('catalog.finishAttempt')}</p>}

        {activeSourceSets ? (
          <ul className="course-grid">
            {activeSourceSets.map(set => {
              const isSelected = set.config.id === selected;
              return (
                <li className={isSelected ? 'course-selected' : undefined} key={set.config.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(set.config.id)}
                    disabled={active && !isSelected}
                  >
                    <span className="course-card-top">
                      <img className="course-badge-img" src={openGroup.badge} alt="" width={36} height={36} decoding="async" />
                      <span className="course-meta-tags">
                        <span className="course-code">{openGroup.code}</span>
                        <span className={`course-tier tier-${openGroup.tier.toLowerCase()}`}>{openGroup.tier}</span>
                      </span>
                    </span>
                    <strong>{set.setLabel}</strong>
                    <span className="course-details">{t('catalog.questions', { count: set.count })} · {t('catalog.min', { count: set.minutes })}</span>
                    <span className="course-link">
                      {guest ? t('catalog.signInToPractice') : active && isSelected ? t('catalog.viewAttempt') : isSelected ? t('catalog.selectedDetails') : t('catalog.selectSet')} <span aria-hidden="true">→</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <ul className="course-grid">
            {sourceEntries.map(([sourceName, sets]) => {
              if (sets.length === 1) {
                const set = sets[0];
                const isSelected = set.config.id === selected;
                return (
                  <li className={isSelected ? 'course-selected' : undefined} key={set.config.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(set.config.id)}
                      disabled={active && !isSelected}
                    >
                      <span className="course-card-top">
                        <img className="course-badge-img" src={openGroup.badge} alt="" width={36} height={36} decoding="async" />
                        <span className="course-meta-tags">
                          <span className="course-code">{openGroup.code}</span>
                          <span className={`course-tier tier-${openGroup.tier.toLowerCase()}`}>{openGroup.tier}</span>
                        </span>
                      </span>
                      <strong>{set.setLabel}</strong>
                      <span className="course-details">{t('catalog.questions', { count: set.count })} · {t('catalog.min', { count: set.minutes })}</span>
                      <span className="course-link">
                        {guest ? t('catalog.signInToPractice') : active && isSelected ? t('catalog.viewAttempt') : isSelected ? t('catalog.selectedDetails') : t('catalog.selectSet')} <span aria-hidden="true">→</span>
                      </span>
                    </button>
                  </li>
                );
              }
              const groupSelected = sets.some(s => s.config.id === selected);
              const groupQuestions = sets.reduce((sum, s) => sum + s.count, 0);
              return (
                <li className={groupSelected ? 'course-selected' : undefined} key={`source:${sourceName}`}>
                  <button
                    type="button"
                    onClick={() => openCourse(openGroup.code, sourceName)}
                    disabled={active && !groupSelected}
                  >
                    <span className="course-card-top">
                      <img className="course-badge-img" src={openGroup.badge} alt="" width={36} height={36} decoding="async" />
                      <span className="course-meta-tags">
                        <span className="course-code">{openGroup.code}</span>
                        <span className={`course-tier tier-${openGroup.tier.toLowerCase()}`}>{openGroup.tier}</span>
                      </span>
                    </span>
                    <strong>{t('catalog.sourceSets', { source: sourceName })}</strong>
                    <span className="course-details">{t('catalog.practiceSets', { count: sets.length })} · {t('catalog.questions', { count: groupQuestions })}</span>
                    <span className="course-link">
                      {t('catalog.chooseSet', { count: sets.length })} <span aria-hidden="true">→</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    );
  }

  const visibleActiveProviders = filter === 'all'
    ? (Object.keys(PROVIDERS) as ProviderId[]).filter(pid => visibleGroups.some(g => g.provider === pid))
    : [filter];

  return <section aria-labelledby="course-catalog-title" className="course-catalog">
    <div className="catalog-header">
      <h1 id="course-catalog-title">{t('catalog.title')}</h1>
      <CatalogUpdates active={active} guest={guest} available={certGroups.filter(group => group.provider !== 'tutorial').map(({ code, title, sets }) => ({
        code, title, sets: sets.length, questions: sets.reduce((sum, set) => sum + set.count, 0),
      }))} />
      <div className="provider-tabs" role="tablist" aria-label="Filter certifications by provider">
        {FILTER_TABS.map(tab => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={filter === tab.id}
            className="provider-tab"
            onClick={() => { setFilter(tab.id); setPlannedPage(1); }}
          >
            {tab.logo && <img src={tab.logo} alt="" width={16} height={16} decoding="async" />}
            <span>{tab.id === 'all' ? t('common.all') : tab.label}</span>
          </button>
        ))}
      </div>
    </div>

    <div className="catalog-controls">
      <label className="catalog-search">
        <span className="sr-only">{t('catalog.searchLabel')}</span>
        <input
          type="search"
          value={query}
          onChange={e => { setQuery(e.target.value); setPlannedPage(1); }}
          placeholder={t('catalog.searchPlaceholder')}
        />
      </label>
      <label className="catalog-tier-filter">
        <span>{t('catalog.level')}</span>
        <select value={tier} onChange={e => { setTier(e.target.value as TierFilter); setPlannedPage(1); }}>
          <option value="all">{t('catalog.allLevels')}</option>
          <option value="Foundational">Foundational</option>
          <option value="Associate">Associate</option>
          <option value="Professional">Professional</option>
          <option value="Specialty">Specialty</option>
          <option value="Expert">Expert</option>
        </select>
      </label>
    </div>

    {active && <p>{t('catalog.finishAttempt')}</p>}

    {visibleGroups.length === 0 && visiblePlanned.length === 0 && (
      <p className="empty-state" role="status">{t('catalog.noMatch')}</p>
    )}

    {visibleActiveProviders.map(pid => {
      const meta = PROVIDERS[pid];
      const groupList = visibleGroups.filter(g => g.provider === pid);
      if (groupList.length === 0) return null;

      return <div key={pid} className="provider-section">
        <h2 className="provider-heading">
          <img src={meta.logo} alt="" width={22} height={22} decoding="async" />
          <span>{meta.label}</span>
          <span className="provider-count">{t(groupList.length === 1 ? 'catalog.certCount' : 'catalog.certCountPlural', { count: groupList.length })}</span>
        </h2>

        <ul className="course-grid">
          {groupList.map(group => {
            const isSelected = group.sets.some(s => s.config.id === selected);
            const totalQuestions = group.sets.reduce((sum, s) => sum + s.count, 0);
            const hasMultiple = group.sets.length > 1;
            return <li className={isSelected ? 'course-selected' : undefined} key={group.code}>
              <button
                type="button"
                onClick={() => {
                  if (guest || hasMultiple) openCourse(group.code);
                  else onSelect(group.sets[0].config.id);
                }}
                disabled={active && !isSelected}
              >
                <span className="course-card-top">
                  <img className="course-badge-img" src={group.badge} alt="" width={44} height={44} loading="lazy" decoding="async" />
                  <span className="course-meta-tags">
                    <span className="course-code">{group.code}</span>
                    <span className={`course-tier tier-${group.tier.toLowerCase()}`}>{group.tier}</span>
                  </span>
                </span>
                <strong>{group.title}</strong>
                <span className="course-details">
                  {hasMultiple
                    ? `${t('catalog.practiceSets', { count: group.sets.length })} · ${t('catalog.questions', { count: totalQuestions })}`
                    : `${t('catalog.questions', { count: group.sets[0].count })} · ${t('catalog.min', { count: group.sets[0].minutes })}`}
                </span>
                <span className="course-link">
                  {active && isSelected
                    ? t('catalog.viewAttempt')
                    : hasMultiple
                      ? t('catalog.chooseSet', { count: group.sets.length })
                      : t('catalog.viewDetails')} <span aria-hidden="true">→</span>
                </span>
              </button>
            </li>;
          })}
        </ul>
      </div>;
    })}

    {visiblePlanned.length > 0 && (
      <div className="provider-section">
        <h2 className="provider-heading">
          <span>{t('catalog.upcoming')}</span>
          <span className="provider-count">
            {t('catalog.showing', {
              from: (currentPlannedPage - 1) * PLANNED_PAGE_SIZE + 1,
              to: Math.min(currentPlannedPage * PLANNED_PAGE_SIZE, visiblePlanned.length),
              total: visiblePlanned.length,
            })}
          </span>
        </h2>

        <ul className="course-grid">
          {pagedPlanned.map(cert => {
            const meta = PROVIDERS[cert.provider];
            return (
              <li key={cert.id} className="course-planned">
                <button type="button" disabled>
                  <span className="course-card-top">
                    <img className="course-badge-img" src={cert.badge ?? meta.logo} alt="" width={44} height={44} loading="lazy" decoding="async" />
                    <span className="course-meta-tags">
                      <span className="course-code">{cert.code}</span>
                      <span className={`course-tier tier-${cert.tier.toLowerCase()}`}>{cert.tier}</span>
                    </span>
                  </span>
                  <strong>{cert.title}</strong>
                  <span className="course-details">{t('catalog.comingSoonDetail', { provider: meta.label })}</span>
                  <span className="course-badge">{t('catalog.comingSoon')}</span>
                </button>
              </li>
            );
          })}
        </ul>

        {totalPlannedPages > 1 && (
          <nav className="pagination-bar" aria-label="Upcoming certifications pagination">
            <button
              type="button"
              className="secondary"
              disabled={currentPlannedPage <= 1}
              onClick={() => setPlannedPage(p => Math.max(1, p - 1))}
            >
              {t('common.previous')}
            </button>
            <div className="pagination-pages">
              {Array.from({ length: totalPlannedPages }, (_, i) => i + 1).map(pageNum => (
                <button
                  key={pageNum}
                  type="button"
                  className={pageNum === currentPlannedPage ? 'page-btn active' : 'page-btn'}
                  aria-current={pageNum === currentPlannedPage ? 'page' : undefined}
                  onClick={() => setPlannedPage(pageNum)}
                >
                  {pageNum}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="secondary"
              disabled={currentPlannedPage >= totalPlannedPages}
              onClick={() => setPlannedPage(p => Math.min(totalPlannedPages, p + 1))}
            >
              {t('common.next')}
            </button>
          </nav>
        )}
      </div>
    )}
  </section>;
}

import { useMemo, useState } from 'react';
import { examConfigs, examPlan } from './data/exams';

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
}

interface PlannedCert {
  id: string;
  code: string;
  title: string;
  provider: ProviderId;
  tier: CertTier;
  badge?: string;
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
  'saa-c03': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png' },
  'saa-c03-2': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/saa-c03.png' },
  'dva-c02': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/dva-c02.png' },
  'dva-c02-2': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/dva-c02.png' },
  'dva-c02-3': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/dva-c02.png' },
  'dva-c02-4': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/dva-c02.png' },
  'dva-c02-5': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/dva-c02.png' },
  'dva-c02-6': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/dva-c02.png' },
  'dva-c02-nds-1': { provider: 'aws', tier: 'Associate', badge: '/logos/badges/dva-c02.png' },
  'aif-c01': { provider: 'aws', tier: 'Foundational', badge: '/logos/badges/aif-c01.png' },
  'clf-c02': { provider: 'aws', tier: 'Foundational', badge: '/logos/badges/clf-c02.png' },
  'az-900': { provider: 'azure', tier: 'Foundational', badge: '/logos/badges/az-900.png' },
  'ai-900': { provider: 'azure', tier: 'Foundational', badge: '/logos/badges/ai-900.png' },
  'ai-102': { provider: 'azure', tier: 'Associate', badge: '/logos/badges/ai-102.png' },
  'gcp-cdl': { provider: 'gcp', tier: 'Foundational', badge: '/logos/badges/gcp-cdl.png' },
  demo: { provider: 'tutorial', tier: 'Tutorial', badge: '/logos/tutorial.svg' },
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

export default function CourseCatalog({ banks, selected, active, onSelect }: {
  banks: Record<string, number>; selected: string; active: boolean; onSelect: (id: string) => void;
}) {
  const [filter, setFilter] = useState<FilterId>('all');
  const [tier, setTier] = useState<TierFilter>('all');
  const [query, setQuery] = useState('');
  const [plannedPage, setPlannedPage] = useState(1);

  const activeCourses = useMemo(() => examConfigs.filter(course => banks[course.id] > 0), [banks]);
  const activeIds = useMemo(() => new Set(activeCourses.map(c => c.id)), [activeCourses]);
  const normalizedQuery = query.trim().toLowerCase();

  const matchesSearch = (code: string, title: string, providerLabel: string) =>
    !normalizedQuery
    || code.toLowerCase().includes(normalizedQuery)
    || title.toLowerCase().includes(normalizedQuery)
    || providerLabel.toLowerCase().includes(normalizedQuery);

  const visibleActive = useMemo(() => activeCourses.filter(c => {
    const meta = ACTIVE_META[c.id];
    const providerLabel = meta ? PROVIDERS[meta.provider].label : '';
    return (filter === 'all' || meta?.provider === filter)
      && (tier === 'all' || meta?.tier === tier)
      && matchesSearch(c.code, c.title, providerLabel);
  }), [activeCourses, filter, tier, normalizedQuery]);

  const visiblePlanned = useMemo(() => PLANNED_CERTS.filter(c => {
    if (activeIds.has(c.id)) return false;
    const providerLabel = PROVIDERS[c.provider].label;
    return (filter === 'all' || c.provider === filter)
      && (tier === 'all' || c.tier === tier)
      && matchesSearch(c.code, c.title, providerLabel);
  }), [activeIds, filter, tier, normalizedQuery]);

  const totalPlannedPages = Math.max(1, Math.ceil(visiblePlanned.length / PLANNED_PAGE_SIZE));
  const currentPlannedPage = Math.min(plannedPage, totalPlannedPages);
  const pagedPlanned = visiblePlanned.slice(
    (currentPlannedPage - 1) * PLANNED_PAGE_SIZE,
    currentPlannedPage * PLANNED_PAGE_SIZE,
  );

  const visibleActiveProviders = filter === 'all'
    ? (Object.keys(PROVIDERS) as ProviderId[]).filter(pid => visibleActive.some(c => ACTIVE_META[c.id]?.provider === pid))
    : [filter];

  return <section aria-labelledby="course-catalog-title" className="course-catalog">
    <div className="catalog-header">
      <h1 id="course-catalog-title">Practice courses</h1>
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
            <span>{tab.label}</span>
          </button>
        ))}
      </div>
    </div>

    <div className="catalog-controls">
      <label className="catalog-search">
        <span className="sr-only">Search certifications</span>
        <input
          type="search"
          value={query}
          onChange={e => { setQuery(e.target.value); setPlannedPage(1); }}
          placeholder="Search certifications (e.g. DVA-C02, Azure, Security)…"
        />
      </label>
      <label className="catalog-tier-filter">
        <span>Level</span>
        <select value={tier} onChange={e => { setTier(e.target.value as TierFilter); setPlannedPage(1); }}>
          <option value="all">All levels</option>
          <option value="Foundational">Foundational</option>
          <option value="Associate">Associate</option>
          <option value="Professional">Professional</option>
          <option value="Specialty">Specialty</option>
          <option value="Expert">Expert</option>
        </select>
      </label>
    </div>

    {active && <p>Finish the current attempt to switch courses.</p>}

    {visibleActive.length === 0 && visiblePlanned.length === 0 && (
      <p className="empty-state" role="status">No certifications match your current filter.</p>
    )}

    {visibleActiveProviders.map(pid => {
      const meta = PROVIDERS[pid];
      const groupActive = visibleActive.filter(c => ACTIVE_META[c.id]?.provider === pid);
      if (groupActive.length === 0) return null;

      return <div key={pid} className="provider-section">
        <h2 className="provider-heading">
          <img src={meta.logo} alt="" width={22} height={22} decoding="async" />
          <span>{meta.label}</span>
          <span className="provider-count">{groupActive.length} ready</span>
        </h2>

        <ul className="course-grid">
          {groupActive.map(course => {
            const plan = examPlan(course, banks[course.id]);
            const cert = ACTIVE_META[course.id];
            const badgeSrc = cert?.badge ?? meta.logo;
            return <li className={course.id === selected ? 'course-selected' : undefined} key={course.id}>
              <button type="button" onClick={() => onSelect(course.id)} disabled={active && selected !== course.id}>
                <span className="course-card-top">
                  <img className="course-badge-img" src={badgeSrc} alt="" width={44} height={44} loading="lazy" decoding="async" />
                  <span className="course-meta-tags">
                    <span className="course-code">{course.code}</span>
                    {cert && <span className={`course-tier tier-${cert.tier.toLowerCase()}`}>{cert.tier}</span>}
                  </span>
                </span>
                <strong>{course.title}</strong>
                <span className="course-details">{plan.count} questions · {plan.minutes} min</span>
                <span className="course-link">{active && course.id === selected ? 'View current attempt' : 'View practice details'} <span aria-hidden="true">→</span></span>
              </button>
            </li>;
          })}
        </ul>
      </div>;
    })}

    {visiblePlanned.length > 0 && (
      <div className="provider-section">
        <h2 className="provider-heading">
          <span>Upcoming certifications</span>
          <span className="provider-count">
            Showing {(currentPlannedPage - 1) * PLANNED_PAGE_SIZE + 1}–{Math.min(currentPlannedPage * PLANNED_PAGE_SIZE, visiblePlanned.length)} of {visiblePlanned.length}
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
                  <span className="course-details">{meta.label} · Question bank coming soon</span>
                  <span className="course-badge">Coming soon</span>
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
              Previous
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
              Next
            </button>
          </nav>
        )}
      </div>
    )}
  </section>;
}

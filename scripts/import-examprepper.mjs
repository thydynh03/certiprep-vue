import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const sourceDir = process.argv[2] || 'C:\\Users\\LENOVO\\Downloads\\Telegram Desktop';
const examsDir = join(repoRoot, 'src', 'data', 'exams');

/** Official titles & tiers for known AWS, Microsoft, and Cisco exam codes. */
const AWS_EXAMS = {
  'examprepper_16_questions.json': {
    id: 'ans-c01', code: 'ANS-C01',
    title: 'AWS Certified Advanced Networking - Specialty',
    tier: 'Specialty', minutes: 170, count: 65, passScore: 750, setLabel: 'Practice Set 1',
  },
  'examprepper_aws_certified_ai_practitioner_aif_c01_15.json': {
    id: 'aif-c01-ep', code: 'AIF-C01',
    title: 'AWS Certified AI Practitioner',
    tier: 'Foundational', minutes: 90, count: 65, passScore: 700, badge: '/logos/badges/aif-c01.png', setLabel: 'ExamPrepper Bank',
  },
  'examprepper_aws_certified_cloud_practitioner_19.json': {
    id: 'clf-c02-ep-19', code: 'CLF-C02',
    title: 'AWS Certified Cloud Practitioner',
    tier: 'Foundational', minutes: 90, count: 65, passScore: 700, badge: '/logos/badges/clf-c02.png', setLabel: 'ExamPrepper Set 1',
  },
  'examprepper_aws_certified_cloud_practitioner_clf_c02_20.json': {
    id: 'clf-c02-ep-20', code: 'CLF-C02',
    title: 'AWS Certified Cloud Practitioner',
    tier: 'Foundational', minutes: 90, count: 65, passScore: 700, badge: '/logos/badges/clf-c02.png', setLabel: 'ExamPrepper Set 2',
  },
  'examprepper_aws_certified_cloudops_engineer_associate_soa_c03_620.json': {
    id: 'soa-c03', code: 'SOA-C03',
    title: 'AWS Certified CloudOps Engineer - Associate',
    tier: 'Associate', minutes: 130, count: 65, passScore: 720, badge: '/logos/badges/soa-c02.png', setLabel: 'Practice Set 1',
  },
  'examprepper_aws_certified_data_engineer_associate_dea_c01_22.json': {
    id: 'dea-c01', code: 'DEA-C01',
    title: 'AWS Certified Data Engineer - Associate',
    tier: 'Associate', minutes: 130, count: 65, passScore: 720, setLabel: 'Practice Set 1',
  },
  'examprepper_aws_certified_developer_associate_26.json': {
    id: 'dva-c02-ep-26', code: 'DVA-C02',
    title: 'AWS Certified Developer - Associate',
    tier: 'Associate', minutes: 130, count: 65, passScore: 720, badge: '/logos/badges/dva-c02.png', setLabel: 'ExamPrepper Set 1',
  },
  'examprepper_aws_certified_developer_associate_dva_c02_25.json': {
    id: 'dva-c02-ep-25', code: 'DVA-C02',
    title: 'AWS Certified Developer - Associate',
    tier: 'Associate', minutes: 130, count: 65, passScore: 720, badge: '/logos/badges/dva-c02.png', setLabel: 'ExamPrepper Set 2',
  },
  'examprepper_aws_certified_devops_engineer_professional_dop_c02_24.json': {
    id: 'dop-c02-ep-24', code: 'DOP-C02',
    title: 'AWS Certified DevOps Engineer - Professional',
    tier: 'Professional', minutes: 180, count: 75, passScore: 750, badge: '/logos/badges/dop-c02.png', setLabel: 'ExamPrepper Set 2',
  },
  'examprepper_aws_devops_engineer_professional_36.json': {
    id: 'dop-c02-ep-36', code: 'DOP-C02',
    title: 'AWS Certified DevOps Engineer - Professional',
    tier: 'Professional', minutes: 180, count: 75, passScore: 750, badge: '/logos/badges/dop-c02.png', setLabel: 'ExamPrepper Set 1',
  },
  'examprepper_aws_certified_generative_ai_developer_professional_aip_c01_621.json': {
    id: 'aip-c01', code: 'AIP-C01',
    title: 'AWS Certified Generative AI Developer - Professional',
    tier: 'Professional', minutes: 180, count: 75, passScore: 750, setLabel: 'Practice Set 1',
  },
  'examprepper_aws_certified_security_specialty_30.json': {
    id: 'scs-c02', code: 'SCS-C02',
    title: 'AWS Certified Security - Specialty',
    tier: 'Specialty', minutes: 170, count: 65, passScore: 750, badge: '/logos/badges/scs-c02.png', setLabel: 'Practice Set 1',
  },
  'examprepper_aws_certified_security_specialty_scs_c03_622.json': {
    id: 'scs-c03', code: 'SCS-C03',
    title: 'AWS Certified Security - Specialty',
    tier: 'Specialty', minutes: 170, count: 65, passScore: 750, badge: '/logos/badges/scs-c02.png', setLabel: 'Practice Set 1',
  },
  'examprepper_aws_certified_solutions_architect_professional_33.json': {
    id: 'sap-c02-ep-33', code: 'SAP-C02',
    title: 'AWS Certified Solutions Architect - Professional',
    tier: 'Professional', minutes: 180, count: 75, passScore: 750, badge: '/logos/badges/sap-c02.png', setLabel: 'ExamPrepper Set 1',
  },
  'examprepper_aws_certified_solutions_architect_professional_sap_c02_34.json': {
    id: 'sap-c02-ep-34', code: 'SAP-C02',
    title: 'AWS Certified Solutions Architect - Professional',
    tier: 'Professional', minutes: 180, count: 75, passScore: 750, badge: '/logos/badges/sap-c02.png', setLabel: 'ExamPrepper Set 2',
  },
};

const MS_TITLES = {
  'AB-100': ['Microsoft Agentic AI Business Solutions Architect', 'Expert', 120, 45],
  'AB-210': ['Microsoft AI Business Process Specialist', 'Associate', 100, 40],
  'AB-250': ['Microsoft AI Business Solutions Associate', 'Associate', 100, 40],
  'AB-410': ['Microsoft AI Business Solutions Developer', 'Associate', 100, 40],
  'AB-620': ['Microsoft AI Transformation Leader', 'Associate', 100, 40],
  'AB-650': ['Microsoft AI Business Operations', 'Associate', 100, 40],
  'AB-730': ['Microsoft AI Business Professional', 'Associate', 100, 40],
  'AB-731': ['Microsoft AI Business Practitioner', 'Associate', 100, 40],
  'AB-900': ['Microsoft Copilot and Agent Administration Fundamentals', 'Foundational', 45, 40],
  'AI-103': ['Microsoft Azure AI Engineer Associate (AI-103)', 'Associate', 100, 40],
  'AI-200': ['Microsoft Azure AI Solution Architect', 'Associate', 100, 40],
  'AI-300': ['Microsoft Azure AI Operations Specialist', 'Associate', 100, 40],
  'AI-500': ['Microsoft Azure AI Security Specialist', 'Specialty', 100, 40],
  'AI-901': ['Microsoft Azure AI Fundamentals (AI-901)', 'Foundational', 45, 40],
  'AZ-104': ['Microsoft Azure Administrator Associate', 'Associate', 100, 40, '/logos/badges/az-104.png'],
  'AZ-120': ['Microsoft Azure for SAP Workloads Specialty', 'Specialty', 100, 40],
  'AZ-140': ['Microsoft Azure Virtual Desktop Specialty', 'Specialty', 100, 40],
  'AZ-305': ['Microsoft Azure Solutions Architect Expert', 'Expert', 120, 40, '/logos/badges/az-305.png'],
  'AZ-400': ['Microsoft DevOps Engineer Expert', 'Expert', 120, 40],
  'AZ-700': ['Microsoft Azure Network Engineer Associate', 'Associate', 100, 40],
  'AZ-802': ['Microsoft Windows Server Hybrid Administrator', 'Associate', 100, 40],
  'AZ-900': ['Microsoft Azure Fundamentals', 'Foundational', 45, 40, '/logos/badges/az-900.png'],
  'DP-300': ['Microsoft Administering Azure SQL Solutions', 'Associate', 100, 40],
  'DP-420': ['Microsoft Azure Cosmos DB Developer Specialty', 'Specialty', 100, 40],
  'DP-600': ['Microsoft Fabric Analytics Engineer Associate', 'Associate', 100, 40],
  'DP-700': ['Microsoft Fabric Data Engineer Associate', 'Associate', 100, 40],
  'DP-750': ['Microsoft Fabric Data Architect', 'Associate', 100, 40],
  'DP-800': ['Microsoft Fabric AI Data Specialist', 'Associate', 100, 40],
  'DP-900': ['Microsoft Azure Data Fundamentals', 'Foundational', 45, 40],
  'GH-200': ['GitHub Actions', 'Associate', 100, 45],
  'GH-500': ['GitHub Advanced Security', 'Specialty', 100, 45],
  'GH-600': ['GitHub Administration', 'Associate', 100, 45],
  'GH-900': ['GitHub Foundations', 'Foundational', 90, 45],
  'MB-230': ['Microsoft Dynamics 365 Customer Service Functional Consultant', 'Associate', 100, 40],
  'MB-310': ['Microsoft Dynamics 365 Finance Functional Consultant', 'Associate', 100, 40],
  'MB-330': ['Microsoft Dynamics 365 Supply Chain Management Functional Consultant', 'Associate', 100, 40],
  'MB-500': ['Microsoft Dynamics 365: Finance and Operations Apps Developer', 'Associate', 100, 40],
  'MB-800': ['Microsoft Dynamics 365 Business Central Functional Consultant', 'Associate', 100, 40],
  'MB-820': ['Microsoft Dynamics 365 Business Central Developer', 'Associate', 100, 40],
  'MD-102': ['Microsoft Endpoint Administrator Associate', 'Associate', 100, 40],
  'MS-102': ['Microsoft 365 Administrator Expert', 'Expert', 120, 40],
  'MS-700': ['Microsoft Teams Administrator Associate', 'Associate', 100, 40],
  'MS-721': ['Microsoft Collaboration Communications Systems Engineer', 'Associate', 100, 40],
  'PL-300': ['Microsoft Power BI Data Analyst Associate', 'Associate', 100, 40],
  'PL-400': ['Microsoft Power Platform Developer Associate', 'Associate', 100, 40],
  'PL-900': ['Microsoft Power Platform Fundamentals', 'Foundational', 45, 40],
  'SC-100': ['Microsoft Cybersecurity Architect Expert', 'Expert', 120, 40],
  'SC-200': ['Microsoft Security Operations Analyst Associate', 'Associate', 100, 40],
  'SC-300': ['Microsoft Identity and Access Administrator Associate', 'Associate', 100, 40],
  'SC-401': ['Microsoft Information Security Administrator Associate', 'Associate', 100, 40],
  'SC-500': ['Microsoft Security AI Specialist', 'Specialty', 100, 40],
  'SC-900': ['Microsoft Security, Compliance, and Identity Fundamentals', 'Foundational', 45, 40],
};

const CISCO_TITLES = {
  '100-160': ['Cisco Certified Support Technician (CCST) IT Support', 'Foundational', 50, 45],
  '200-201': ['Cisco Certified CyberOps Associate (CBROPS)', 'Associate', 120, 65],
  '200-301': ['Cisco Certified Network Associate (CCNA)', 'Associate', 120, 65, '/logos/badges/ccna.png'],
  '200-901': ['Cisco Certified DevNet Associate (DEVASC)', 'Associate', 120, 65],
  '300-410': ['Cisco ENARSI - Enterprise Advanced Routing and Services', 'Professional', 90, 55],
  '300-415': ['Cisco ENSDWI - Implementing Cisco SD-WAN Solutions', 'Professional', 90, 55],
  '300-420': ['Cisco ENSLD - Designing Cisco Enterprise Networks', 'Professional', 90, 55],
  '300-435': ['Cisco ENAUTO - Automating Cisco Enterprise Solutions', 'Professional', 90, 55],
  '300-440': ['Cisco ENCC - Designing & Implementing Cloud Connectivity', 'Professional', 90, 55],
  '300-510': ['Cisco SPRI - Implementing Cisco Service Provider Advanced Routing', 'Professional', 90, 55],
  '300-515': ['Cisco SPVI - Implementing Cisco Service Provider VPN Services', 'Professional', 90, 55],
  '300-610': ['Cisco DCID - Designing Cisco Data Center Infrastructure', 'Professional', 90, 55],
  '300-615': ['Cisco DCIT - Troubleshooting Cisco Data Center Infrastructure', 'Professional', 90, 55],
  '300-620': ['Cisco DCACI - Implementing Cisco ACI', 'Professional', 90, 55],
  '300-635': ['Cisco DCAUTO - Automating Cisco Data Center Solutions', 'Professional', 90, 55],
  '300-640': ['Cisco DCAI - Designing Cisco Data Center AI Infrastructure', 'Professional', 90, 55],
  '300-710': ['Cisco SNCF - Securing Networks with Cisco Firepower', 'Professional', 90, 55],
  '300-715': ['Cisco SISE - Implementing and Configuring Cisco ISE', 'Professional', 90, 55],
  '300-815': ['Cisco CLACCM - Implementing Cisco Advanced Call Control', 'Professional', 90, 55],
  '300-820': ['Cisco CLCEI - Implementing Cisco Collaboration Cloud & Edge', 'Professional', 90, 55],
  '350-101': ['Cisco CCIE Routing and Switching / Core Specialist', 'Expert', 120, 65],
  '350-201': ['Cisco CBRCOR - Performing CyberOps Using Core Security Technologies', 'Professional', 120, 65],
  '350-401': ['Cisco ENCOR - Enterprise Network Core Technologies', 'Professional', 120, 65],
  '350-501': ['Cisco SPCOR - Service Provider Network Core Technologies', 'Professional', 120, 65],
  '350-601': ['Cisco DCCOR - Data Center Core Technologies', 'Professional', 120, 65],
  '350-701': ['Cisco SCOR - Security Core Technologies', 'Professional', 120, 65],
  '350-801': ['Cisco CLCOR - Collaboration Core Technologies', 'Professional', 120, 65],
  '350-901': ['Cisco DEVCOR - Developing Applications Using Cisco Core Platforms', 'Professional', 120, 65],
  '400-007': ['Cisco CCDE Written - Cisco Certified Design Expert', 'Expert', 120, 65],
  '500-220': ['Cisco ECMS - Engineering Cisco Meraki Solutions', 'Specialty', 90, 55],
  '500-420': ['Cisco CAPP - Cisco AppDynamics Associate Performance Analyst', 'Specialty', 90, 55],
  '500-442': ['Cisco CCEI - Administering Cisco Contact Center Enterprise', 'Specialty', 90, 55],
  '500-443': ['Cisco CCEAD - Advanced Administration & Reporting of Contact Center Enterprise', 'Specialty', 90, 55],
  '500-444': ['Cisco CCEIS - Cisco Contact Center Enterprise Implementation & Troubleshooting', 'Specialty', 90, 55],
  '700-150': ['Cisco Introduction to Cisco Sales (ICS)', 'Foundational', 90, 55],
  '700-805': ['Cisco Renewals Manager', 'Specialty', 90, 55],
  '820-605': ['Cisco CSM - Cisco Customer Success Manager', 'Specialty', 90, 55],
};

function resolveMeta(filename) {
  if (AWS_EXAMS[filename]) {
    return { ...AWS_EXAMS[filename], provider: 'aws' };
  }
  const msMatch = /^examprepper_microsoft_([a-z0-9]+)_([0-9]+)_(\d+)\.json$/.exec(filename);
  if (msMatch) {
    const code = `${msMatch[1].toUpperCase()}-${msMatch[2]}`;
    const info = MS_TITLES[code];
    if (!info) throw new Error(`Missing MS metadata for ${code} (${filename})`);
    const [title, tier, minutes, count, badge] = info;
    const slug = code.toLowerCase();
    const existsInCore = slug === 'az-900';
    return {
      id: existsInCore ? `${slug}-ep` : slug,
      code,
      title,
      provider: 'azure',
      tier,
      minutes,
      count,
      passScore: 700,
      ...(badge ? { badge } : {}),
      setLabel: existsInCore ? 'ExamPrepper Bank' : 'Practice Set 1',
    };
  }
  const ciscoMatch = /^examprepper_cisco_(\d+)_(\d+)_(\d+)\.json$/.exec(filename);
  if (ciscoMatch) {
    const code = `${ciscoMatch[1]}-${ciscoMatch[2]}`;
    const info = CISCO_TITLES[code];
    if (!info) throw new Error(`Missing Cisco metadata for ${code} (${filename})`);
    const [title, tier, minutes, count, badge] = info;
    return {
      id: `cisco-${code.toLowerCase()}`,
      code,
      title,
      provider: 'cisco',
      tier,
      minutes,
      count,
      passScore: 825,
      ...(badge ? { badge } : {}),
      setLabel: 'Practice Set 1',
    };
  }
  throw new Error(`Unrecognized filename pattern: ${filename}`);
}

function normalizeBank(raw, examId) {
  const seenStems = new Set();
  const seenIds = new Set();
  const topics = new Set();
  const questions = [];
  const dropped = { emptyStem: 0, noChoices: 0, twoChoice: 0, invalidAnswer: 0, duplicateStem: 0 };

  for (const item of raw) {
    const stem = String(item.question ?? '').trim();
    if (!stem) { dropped.emptyStem++; continue; }

    const choicesObj = item.choices && typeof item.choices === 'object' ? item.choices : null;
    const entries = choicesObj
      ? Object.entries(choicesObj)
          .map(([k, v]) => [k.trim().toUpperCase(), String(v ?? '').trim()])
          .filter(([k, v]) => k && v)
      : [];

    if (entries.length === 0) { dropped.noChoices++; continue; }
    if (entries.length < 3) { dropped.twoChoice++; continue; }

    const seenKeys = new Set();
    const options = [];
    for (const [key, text] of entries) {
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      options.push({ key, text });
    }
    if (options.length < 3) { dropped.twoChoice++; continue; }

    const optionKeys = new Set(options.map(o => o.key));
    const answer = [...new Set(String(item.answer ?? '').trim().toUpperCase().replace(/[^A-Z]/g, '').split('').filter(Boolean))];
    if (!answer.length || !answer.every(k => optionKeys.has(k))) {
      dropped.invalidAnswer++;
      continue;
    }

    if (seenStems.has(stem)) { dropped.duplicateStem++; continue; }
    seenStems.add(stem);

    const topicNum = String(item.topic ?? '').trim() || '1';
    const domain = `Topic ${topicNum}`;
    topics.add(domain);

    const rawDesc = String(item.answer_description ?? '').trim();
    const comm = Array.isArray(item.answers_community) && item.answers_community.length
      ? item.answers_community.map(x => String(x).trim()).filter(Boolean).join(', ')
      : '';
    const explanation = rawDesc.length > 20
      ? rawDesc
      : (comm
          ? `Correct answer: ${answer.join(', ')}. Community consensus: ${comm}.`
          : `Correct answer: ${answer.join(', ')} according to the imported exam bank answer key.`);

    let qid = `${examId}-q${item.question_id ?? questions.length + 1}`;
    let suffix = 2;
    while (seenIds.has(qid)) {
      qid = `${examId}-q${item.question_id ?? questions.length + 1}-${suffix++}`;
    }
    seenIds.add(qid);

    questions.push({
      id: qid,
      domain,
      stem,
      options,
      answer,
      ...(answer.length > 1 ? { multi: true } : {}),
      explanation,
    });
  }

  const domains = [...topics].sort((a, b) => {
    const na = Number(a.replace(/\D+/g, '')) || 0;
    const nb = Number(b.replace(/\D+/g, '')) || 0;
    return na - nb || a.localeCompare(b);
  });

  return { questions, domains, dropped };
}

function main() {
  mkdirSync(examsDir, { recursive: true });
  const files = readdirSync(sourceDir)
    .filter(f => f.startsWith('examprepper_') && f.endsWith('.json'))
    .sort();

  if (files.length === 0) {
    throw new Error(`No examprepper_*.json files found in ${sourceDir}`);
  }

  const manifest = [];
  const totals = {
    files: files.length,
    raw: 0,
    kept: 0,
    emptyStem: 0,
    noChoices: 0,
    twoChoice: 0,
    invalidAnswer: 0,
    duplicateStem: 0,
  };
  const usedIds = new Set();

  for (const filename of files) {
    const meta = resolveMeta(filename);
    if (usedIds.has(meta.id)) throw new Error(`Duplicate generated exam id: ${meta.id}`);
    usedIds.add(meta.id);

    const raw = JSON.parse(readFileSync(join(sourceDir, filename), 'utf8'));
    if (!Array.isArray(raw)) throw new Error(`${filename} is not an array`);
    const { questions, domains, dropped } = normalizeBank(raw, meta.id);

    totals.raw += raw.length;
    totals.kept += questions.length;
    for (const k of Object.keys(dropped)) totals[k] += dropped[k];

    const outPath = join(examsDir, `${meta.id}.json`);
    writeFileSync(outPath, JSON.stringify(questions) + '\n', 'utf8');

    manifest.push({
      id: meta.id,
      code: meta.code,
      title: meta.title,
      provider: meta.provider,
      tier: meta.tier,
      minutes: meta.minutes,
      count: meta.count,
      passScore: meta.passScore,
      ...(meta.badge ? { badge: meta.badge } : {}),
      setLabel: meta.setLabel,
      domains,
      totalQuestions: questions.length,
      sourceFile: filename,
      rawCount: raw.length,
      dropped,
    });
  }

  // Sort deterministically by provider (aws, azure, cisco), then code, then id
  const order = { aws: 0, azure: 1, cisco: 2 };
  manifest.sort((a, b) => order[a.provider] - order[b.provider] || a.code.localeCompare(b.code) || a.id.localeCompare(b.id));

  writeFileSync(
    join(examsDir, 'imported-manifest.json'),
    JSON.stringify(manifest, null, 2) + '\n',
    'utf8',
  );

  // Generate src/data/exams/imported.ts (examConfigs + ACTIVE_META + dynamic loader list)
  const importedConfigs = manifest.map(m => ({
    id: m.id,
    title: m.setLabel.startsWith('ExamPrepper') ? `${m.title} (${m.setLabel})` : m.title,
    code: m.code,
    minutes: m.minutes,
    count: m.count,
    passScore: m.passScore,
    domains: m.domains,
  }));

  const importedMeta = Object.fromEntries(manifest.map(m => [
    m.id,
    {
      provider: m.provider,
      tier: m.tier,
      ...(m.badge ? { badge: m.badge } : {}),
      baseTitle: m.title,
      setLabel: m.setLabel,
    },
  ]));

  const loaderLines = manifest.map(m => `  '${m.id}': () => import('./data/exams/${m.id}.json'),`).join('\n');

  const importedTs = `// Auto-generated by scripts/import-examprepper.mjs — do not edit by hand.
import type { ExamConfig } from './index.ts';

export const importedExamConfigs: ExamConfig[] = ${JSON.stringify(importedConfigs, null, 2)};

export const importedExamMeta: Record<string, {
  provider: 'aws' | 'azure' | 'cisco';
  tier: 'Foundational' | 'Associate' | 'Professional' | 'Specialty' | 'Expert';
  badge?: string;
  baseTitle: string;
  setLabel: string;
}> = ${JSON.stringify(importedMeta, null, 2)};

export const importedExamCounts: Record<string, number> = ${JSON.stringify(Object.fromEntries(manifest.map(m => [m.id, m.totalQuestions])), null, 2)};
`;
  writeFileSync(join(examsDir, 'imported.ts'), importedTs, 'utf8');

  const importedLoadersTs = `// Auto-generated by scripts/import-examprepper.mjs — do not edit by hand.
export const importedBankLoaders: Record<string, () => Promise<{ default: unknown }>> = {
${loaderLines}
};
`;
  writeFileSync(join(repoRoot, 'src', 'imported-bank-loaders.ts'), importedLoadersTs, 'utf8');

  // Do NOT statically import the 104 JSON banks into the Cloudflare Worker bundle.
  // Production Worker loads them dynamically from R2 (banks/<examId>.json) and caches per isolate.
  const edgeIds = manifest.map(m => `  '${m.id}': ${m.totalQuestions},`).join('\n');
  const edgeBanksMjs = `// Auto-generated by scripts/import-examprepper.mjs — do not edit by hand.
// Counts for catalog() without bundling ~18.6 MB of question JSON into the Worker.
export const importedEdgeBankCounts = {
${edgeIds}
};
`;
  writeFileSync(join(repoRoot, 'edge', 'imported-banks.mjs'), edgeBanksMjs, 'utf8');

  console.log('Import complete:', JSON.stringify(totals, null, 2));
  console.log('Manifest written to src/data/exams/imported-manifest.json');
}

main();

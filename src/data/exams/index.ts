import { importedExamConfigs } from './imported.ts';

/** passScore is on the 100-1000 practice scale; passPercent (if set) replaces it with a percent-correct rule. */
export interface ExamConfig { id: string; title: string; code: string; minutes: number; count: number; passScore: number; passPercent?: number; domains?: string[] }
const sapDomains = ['Architecture Design and Implementation Built for the Cloud', 'Security, Compliance, and Governance', 'Cost-Optimized Architecture Design', 'Resilience, Migration, and Business Continuity', 'Operational Excellence and Automation'];
export const sapSets = ['A', 'B', 'C', 'D', '1', '2', '3', '4'].map((label, i) => {
  const mock = i < 4;
  const setLabel = mock ? `Mock Exam ${label}` : `Practice Set ${label}`;
  return { id: 'sap-c03-' + label.toLowerCase(), code: 'SAP-C03', setLabel,
    title: 'AWS Certified Solutions Architect - Professional (' + setLabel + ')',
    minutes: mock ? 180 : 120, count: mock ? 75 : 50, passScore: 750, domains: sapDomains };
});

/** Original SAA-C03 review questions, five full-length sets. */
export const reviewSets = [1, 2, 3, 4, 5].map(n => ({
  id: `saa-c03-review-${n}`, code: 'SAA-C03', setLabel: `CertiPrep — Review Set ${n}`,
  title: `AWS Certified Solutions Architect - Associate (Review Set ${n})`,
  minutes: 130, count: 65, passScore: 720,
  domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'],
}));

export const examConfigs: ExamConfig[] = [
  { id: 'saa-c03', title: 'AWS Certified Solutions Architect - Associate', code: 'SAA-C03', minutes: 130, count: 65, passScore: 720, domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'] },
  { id: 'demo', title: 'Advanced question types demo', code: 'DEMO', minutes: 30, count: 10, passScore: 720 },
  { id: 'saa-c03-2', title: 'AWS Certified Solutions Architect - Associate (Set 2)', code: 'SAA-C03', minutes: 130, count: 65, passScore: 720, domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'] },
  { id: 'saa-c03-3', title: 'AWS Certified Solutions Architect - Associate (Set 3)', code: 'SAA-C03', minutes: 130, count: 65, passScore: 720, domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'] },
  { id: 'saa-c03-4', title: 'AWS Certified Solutions Architect - Associate (Set 4)', code: 'SAA-C03', minutes: 130, count: 65, passScore: 720, domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'] },
  { id: 'saa-c03-5', title: 'AWS Certified Solutions Architect - Associate (Set 5)', code: 'SAA-C03', minutes: 130, count: 65, passScore: 720, domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'] },
  { id: 'saa-c03-6', title: 'AWS Certified Solutions Architect - Associate (Set 6)', code: 'SAA-C03', minutes: 130, count: 65, passScore: 720, domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'] },
  { id: 'saa-c03-7', title: 'AWS Certified Solutions Architect - Associate (Set 7)', code: 'SAA-C03', minutes: 130, count: 65, passScore: 720, domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'] },
  { id: 'saa-c03-8', title: 'AWS Certified Solutions Architect - Associate (Set 8)', code: 'SAA-C03', minutes: 130, count: 65, passScore: 720, domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'] },
  { id: 'saa-c03-9', title: 'AWS Certified Solutions Architect - Associate (Set 9)', code: 'SAA-C03', minutes: 130, count: 65, passScore: 720, domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'] },
  { id: 'saa-c03-10', title: 'AWS Certified Solutions Architect - Associate (Set 10)', code: 'SAA-C03', minutes: 130, count: 65, passScore: 720, domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'] },
  { id: 'saa-c03-jbs-1', title: 'AWS Certified Solutions Architect - Associate (JBS Set 1)', code: 'SAA-C03', minutes: 130, count: 65, passScore: 720, domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'] },
  { id: 'saa-c03-jbs-2', title: 'AWS Certified Solutions Architect - Associate (JBS Set 2)', code: 'SAA-C03', minutes: 130, count: 65, passScore: 720, domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'] },
  { id: 'saa-c03-jbs-3', title: 'AWS Certified Solutions Architect - Associate (JBS Set 3)', code: 'SAA-C03', minutes: 130, count: 65, passScore: 720, domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'] },
  { id: 'saa-c03-jbs-4', title: 'AWS Certified Solutions Architect - Associate (JBS Set 4)', code: 'SAA-C03', minutes: 130, count: 65, passScore: 720, domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'] },
  { id: 'saa-c03-jbs-5', title: 'AWS Certified Solutions Architect - Associate (JBS Set 5)', code: 'SAA-C03', minutes: 130, count: 65, passScore: 720, domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'] },
  { id: 'saa-c03-jbs-6', title: 'AWS Certified Solutions Architect - Associate (JBS Set 6)', code: 'SAA-C03', minutes: 130, count: 65, passScore: 720, domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'] },
  { id: 'saa-c03-spm-1', title: 'AWS Certified Solutions Architect - Associate (SPM Set 1)', code: 'SAA-C03', minutes: 130, count: 65, passScore: 720, domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'] },
  { id: 'saa-c03-spm-2', title: 'AWS Certified Solutions Architect - Associate (SPM Set 2)', code: 'SAA-C03', minutes: 130, count: 65, passScore: 720, domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'] },
  { id: 'saa-c03-spm-3', title: 'AWS Certified Solutions Architect - Associate (SPM Set 3)', code: 'SAA-C03', minutes: 130, count: 65, passScore: 720, domains: ['Design Secure Architectures', 'Design Resilient Architectures', 'Design High-Performing Architectures', 'Design Cost-Optimized Architectures'] },
  { id: 'dva-c02', title: 'AWS Certified Developer - Associate', code: 'DVA-C02', minutes: 130, count: 65, passScore: 720, domains: ['Development with AWS Services', 'Deployment', 'Troubleshooting and Optimization', 'Security'] },
  { id: 'dva-c02-2', title: 'AWS Certified Developer - Associate (Set 2)', code: 'DVA-C02', minutes: 130, count: 65, passScore: 720, domains: ['Development with AWS Services', 'Deployment', 'Troubleshooting and Optimization', 'Security'] },
  { id: 'dva-c02-3', title: 'AWS Certified Developer - Associate (Set 3)', code: 'DVA-C02', minutes: 130, count: 65, passScore: 720, domains: ['Development with AWS Services', 'Deployment', 'Troubleshooting and Optimization', 'Security'] },
  { id: 'dva-c02-4', title: 'AWS Certified Developer - Associate (Set 4)', code: 'DVA-C02', minutes: 130, count: 65, passScore: 720, domains: ['Development with AWS Services', 'Deployment', 'Troubleshooting and Optimization', 'Security'] },
  { id: 'dva-c02-5', title: 'AWS Certified Developer - Associate (Set 5)', code: 'DVA-C02', minutes: 130, count: 65, passScore: 720, domains: ['Development with AWS Services', 'Deployment', 'Troubleshooting and Optimization', 'Security'] },
  { id: 'dva-c02-6', title: 'AWS Certified Developer - Associate (Set 6)', code: 'DVA-C02', minutes: 130, count: 65, passScore: 720, domains: ['Development with AWS Services', 'Deployment', 'Troubleshooting and Optimization', 'Security'] },
  { id: 'dva-c02-nds-1', title: 'AWS Certified Developer - Associate (NDS Set 1)', code: 'DVA-C02', minutes: 130, count: 65, passScore: 720, domains: ['AWS Developer Tools', 'AWS Database', 'AWS Compute', 'AWS Application Integration', 'AWS Management & Governance', 'AWS Security, Identity, & Compliance', 'AWS Analytics', 'AWS Networking & Content Delivery'] },
  { id: 'aif-c01', title: 'AWS Certified AI Practitioner', code: 'AIF-C01', minutes: 90, count: 65, passScore: 700, domains: ['Fundamentals of AI and ML', 'Fundamentals of Generative AI', 'Applications of Foundation Models', 'Guidelines for Responsible AI', 'Security, Compliance, and Governance for AI Solutions'] },
  { id: 'clf-c02', title: 'AWS Certified Cloud Practitioner', code: 'CLF-C02', minutes: 90, count: 65, passScore: 700, domains: ['Cloud Concepts', 'Security and Compliance', 'Cloud Technology and Services', 'Billing, Pricing, and Support'] },
  { id: 'az-900', title: 'Microsoft Azure Fundamentals', code: 'AZ-900', minutes: 45, count: 40, passScore: 700, domains: ['Describe cloud concepts', 'Describe Azure architecture and services', 'Describe Azure management and governance'] },
  { id: 'ai-900', title: 'Microsoft Azure AI Fundamentals', code: 'AI-900', minutes: 45, count: 40, passScore: 700, domains: ['Describe Artificial Intelligence workloads and considerations', 'Describe fundamental principles of machine learning on Azure', 'Describe features of computer vision workloads on Azure', 'Describe features of Natural Language Processing (NLP) workloads on Azure', 'Describe features of generative AI workloads on Azure'] },
  { id: 'ai-102', title: 'Microsoft Azure AI Engineer Associate (legacy practice)', code: 'AI-102', minutes: 100, count: 40, passScore: 700, domains: ['Plan and manage an Azure AI solution', 'Implement generative AI solutions', 'Implement agentic solutions', 'Implement computer vision solutions', 'Implement natural language processing solutions', 'Implement knowledge mining and information extraction solutions'] },
  { id: 'gcp-cdl', title: 'Google Cloud Digital Leader', code: 'GCP-CDL', minutes: 90, count: 50, passScore: 700, passPercent: 70, domains: ['Digital Transformation with Google Cloud', 'Exploring Data Transformation with Google Cloud', 'Innovating with Google Cloud Artificial Intelligence', 'Modernize Infrastructure and Applications with Google Cloud', 'Trust and Security with Google Cloud', 'Scaling with Google Cloud Operations'] },
  ...sapSets,
  ...reviewSets,
  ...importedExamConfigs,
];
export const caseStudies: Record<string, Record<string, string>> = {
  northwind: {
    Overview: 'Northwind Field Labs collects sensor readings from remote research stations. Its small operations team is moving an internal reporting service to Azure.',
    Requirements: 'Keep blob data private. Grant analysts read-only access. Retain recoverable copies after accidental overwrites. Store application secrets outside source code.',
    'Existing environment': 'The team uses Microsoft Entra ID. An Azure Storage account holds daily CSV files. An application runs on an Azure virtual machine with a managed identity.',
  },
};


/** When a bank is smaller than the configured count, use every question and scale time proportionally. */
export function examPlan(config: ExamConfig, bankSize: number) {
  const count = Math.min(config.count, bankSize);
  const minutes = count === config.count ? config.minutes : Math.max(1, Math.round(config.minutes * count / config.count));
  return { count, minutes, scaled: count < config.count };
}

import aifC01 from './aif-c01.json';
import clfC02 from './clf-c02.json';
import az900 from './az-900.json';
import ai900 from './ai-900.json';
import ai102 from './ai-102.json';
import gcpCdl from './gcp-cdl.json';
import saaC03 from './saa-c03.json';

/** Complete practice banks for schema checks. Production serves them through the exam API. */
export const practiceBanks: Record<string, unknown[]> = { 'saa-c03': saaC03, 'aif-c01': aifC01, 'clf-c02': clfC02, 'az-900': az900, 'ai-900': ai900, 'ai-102': ai102, 'gcp-cdl': gcpCdl };


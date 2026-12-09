import aifC01 from './aif-c01.json';
import clfC02 from './clf-c02.json';
import az900 from './az-900.json';
import ai900 from './ai-900.json';
import ai102 from './ai-102.json';
import gcpCdl from './gcp-cdl.json';
import saaC03 from './saa-c03.json';
import saaC03_2 from './saa-c03-2.json';
import dvaC02 from './dva-c02.json';
import dvaC02_2 from './dva-c02-2.json';
import dvaC02_3 from './dva-c02-3.json';
import dvaC02_4 from './dva-c02-4.json';
import dvaC02_5 from './dva-c02-5.json';
import dvaC02_6 from './dva-c02-6.json';
import dvaC02Nds1 from './dva-c02-nds-1.json';

/** Complete practice banks for schema checks. Production serves them through the exam API. */
export const practiceBanks: Record<string, unknown[]> = { 'saa-c03': saaC03, 'saa-c03-2': saaC03_2, 'dva-c02': dvaC02, 'dva-c02-2': dvaC02_2, 'dva-c02-3': dvaC02_3, 'dva-c02-4': dvaC02_4, 'dva-c02-5': dvaC02_5, 'dva-c02-6': dvaC02_6, 'dva-c02-nds-1': dvaC02Nds1, 'aif-c01': aifC01, 'clf-c02': clfC02, 'az-900': az900, 'ai-900': ai900, 'ai-102': ai102, 'gcp-cdl': gcpCdl };


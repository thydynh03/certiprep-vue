import { advanceGreeter, startScenario, scenarios } from './scenarios';
import type { GreeterState, GreeterEvent } from './scenarios';
import { APP_NAMES } from './AppChecklist';
import type { LastSystemTest } from './systemtest-helpers';

export const CHECKIN_KEY = 'certiprep-vue.checkin.v1';
export const PHOTO_LIMIT = 320_000;
export type IdType = 'passport' | 'national-id' | 'driver-licence';
export const PHOTO_LABELS = { headshot: 'Headshot', 'id-front': 'ID front', 'id-back': 'ID back', front: 'Workspace front', back: 'Workspace back', left: 'Workspace left', right: 'Workspace right' } as const;
export type PhotoKey = keyof typeof PHOTO_LABELS;
export interface CheckInState {
  version: 1;
  step: number;
  code: string;
  idType: IdType;
  photos: Partial<Record<PhotoKey, string>>;
  retake?: PhotoKey;
  queueEnd?: number;
  greeter?: GreeterState;
}
export type CheckInEvent =
  | { type: 'START_GREETER'; scenario: string; now: number }
  | { type: 'GREETER'; event: GreeterEvent }
  | { type: 'GREETER_RETAKE' }
  | { type: 'AGREE'; admission: boolean; privacy: boolean }
  | { type: 'CODE'; code: string; result: LastSystemTest | null; now: number }
  | { type: 'SYSTEM_SKIP' }
  | { type: 'SYSTEM_PASS'; result: LastSystemTest | null; now: number }
  | { type: 'APPS'; closed: string[] }
  | { type: 'WEBCAM' }
  | { type: 'MOBILE_DONE'; photos: Partial<Record<PhotoKey, string>> }
  | { type: 'ID_TYPE'; idType: IdType }
  | { type: 'PHOTO'; key: PhotoKey; data: string }
  | { type: 'RETAKE'; key: PhotoKey }
  | { type: 'NEXT'; now: number; waitSeconds: number }
  | { type: 'APPROVE'; now: number; skip?: boolean };

export function recentSystemPass(result: LastSystemTest | null, now = Date.now()) {
  const age = result ? now - Date.parse(result.date) : Infinity;
  return result?.passed === true && Number.isFinite(age) && age >= 0 && age < 24 * 60 * 60 * 1000;
}
export function createCheckIn(): CheckInState {
  const digits = crypto.getRandomValues(new Uint32Array(3));
  return { version: 1, step: 0, code: Array.from(digits, n => String(100 + n % 900)).join('-'), idType: 'passport', photos: {} };
}
export function requiredPhotos(idType: IdType): PhotoKey[] {
  return ['headshot', 'id-front', ...(idType === 'passport' ? [] : ['id-back'] as PhotoKey[]), 'front', 'back', 'left', 'right'];
}
export function captureTarget(state: CheckInState): PhotoKey | null {
  if (state.retake) return state.retake;
  if (state.step === 5) return 'headshot';
  if (state.step === 6) return !state.photos['id-front'] ? 'id-front' : state.idType !== 'passport' && !state.photos['id-back'] ? 'id-back' : null;
  if (state.step === 7) return (['front', 'back', 'left', 'right'] as PhotoKey[]).find(key => !state.photos[key]) ?? null;
  return null;
}
const photoStep = (key: PhotoKey) => key === 'headshot' ? 5 : key.startsWith('id-') ? 6 : 7;
export function checkInReducer(state: CheckInState, event: CheckInEvent): CheckInState {
  const next = (step = state.step + 1): CheckInState => ({ ...state, step });
  switch (event.type) {
    case 'START_GREETER': return state.step === 11 && !state.greeter ? { ...state, greeter: startScenario(scenarios.find(s => s.id === event.scenario) ?? scenarios[0], event.now) } : state;
    case 'GREETER': return state.greeter ? { ...state, greeter: advanceGreeter(state.greeter, event.event) } : state;
    case 'GREETER_RETAKE': {
      const scenario = scenarios.find(s => s.id === state.greeter?.scenario);
      return state.step === 11 && state.greeter?.phase === 'action' && scenario?.photo ? { ...state, retake: scenario.photo, step: photoStep(scenario.photo) } : state;
    }
    case 'AGREE': return state.step === 0 && event.admission && event.privacy ? next() : state;
    case 'CODE': return state.step === 1 && event.code.replace(/\D/g, '') === state.code.replace(/-/g, '') ? next(recentSystemPass(event.result, event.now) ? 3 : 2) : state;
    case 'SYSTEM_SKIP': return state.step === 2 ? next() : state;
    case 'SYSTEM_PASS': return state.step === 2 && recentSystemPass(event.result, event.now) ? next() : state;
    case 'APPS': return state.step === 3 && APP_NAMES.every(name => event.closed.includes(name)) ? next() : state;
    case 'MOBILE_DONE': {
      const idType = event.photos['id-back'] ? 'national-id' : 'passport';
      if (state.step !== 4 || !requiredPhotos(idType).every(key => event.photos[key]?.startsWith('data:image/jpeg;base64,') && event.photos[key]!.length <= PHOTO_LIMIT)) return state;
      return { ...state, step: 9, idType, photos: event.photos };
    }
    case 'WEBCAM': return state.step === 4 ? next() : state;
    case 'ID_TYPE': return state.step === 6 && !state.retake ? { ...state, idType: event.idType, photos: { ...state.photos, 'id-front': undefined, 'id-back': undefined } } : state;
    case 'PHOTO': {
      if (event.key !== captureTarget(state) || !event.data.startsWith('data:image/jpeg;base64,') || event.data.length > PHOTO_LIMIT) return state;
      const photos = { ...state.photos, [event.key]: event.data };
      if (state.retake) return { ...state, photos, retake: undefined, step: 9, greeter: state.greeter ? advanceGreeter(state.greeter, { type: 'RETAKEN' }) : undefined };
      const incomplete = requiredPhotos(state.idType).find(key => !photos[key]);
      return { ...state, photos, step: incomplete ? photoStep(incomplete) : 8 };
    }
    case 'RETAKE': return state.step === 9 && requiredPhotos(state.idType).includes(event.key) ? { ...state, retake: event.key, step: photoStep(event.key) } : state;
    case 'NEXT':
      if (![8, 9, 10].includes(state.step) || !requiredPhotos(state.idType).every(key => state.photos[key])) return state;
      return { ...next(), greeter: state.step === 9 && state.greeter ? advanceGreeter(state.greeter, { type: 'RESUBMIT' }) : state.greeter, ...(state.step === 10 ? { queueEnd: event.now + Math.max(20, Math.min(60, event.waitSeconds)) * 1000 } : {}) };
    case 'APPROVE': return state.step === 11 && (!state.greeter || state.greeter.phase === 'approved') && (event.skip || event.now >= (state.queueEnd ?? Infinity)) ? next() : state;
    default: return state;
  }
}

export function restoreCheckIn(raw: string | null): CheckInState {
  try {
    const state = JSON.parse(raw ?? 'null') as CheckInState | null;
    if (!state || state.version !== 1 || !Number.isInteger(state.step) || state.step < 0 || state.step > 12 || !/^\d{3}-\d{3}-\d{3}$/.test(state.code) || !['passport', 'national-id', 'driver-licence'].includes(state.idType) || !state.photos || typeof state.photos !== 'object' || Array.isArray(state.photos)) return createCheckIn();
    if (Object.entries(state.photos).some(([key, data]) => !(key in PHOTO_LABELS) || typeof data !== 'string' || !data.startsWith('data:image/jpeg;base64,') || data.length > PHOTO_LIMIT)) return createCheckIn();
    if (state.retake && (!requiredPhotos(state.idType).includes(state.retake) || state.step !== photoStep(state.retake))) return createCheckIn();
    if (state.step >= 8 || state.retake) {
      if (!requiredPhotos(state.idType).every(key => state.photos[key])) return createCheckIn();
    } else if (state.step >= 6 && !state.photos.headshot || state.step === 7 && (!state.photos['id-front'] || state.idType !== 'passport' && !state.photos['id-back'])) return createCheckIn();
    if (state.greeter && (!scenarios.some(s => s.id === state.greeter?.scenario) || !['action', 'resubmit', 'approved'].includes(state.greeter.phase) || !Number.isFinite(state.greeter.started) || !Array.isArray(state.greeter.views))) return createCheckIn();
    if (state.step === 11 && !Number.isFinite(state.queueEnd)) return createCheckIn();
    return state;
  } catch { return createCheckIn(); }
}

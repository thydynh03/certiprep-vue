import data from '../data/scenarios.json' with { type: 'json' };
import type { PhotoKey } from './checkin-state';
export type Scenario = { id: string; label: string; weight: number; kind: 'approve' | 'photo' | 'room' | 'item'; message: string; photo?: PhotoKey };
export const scenarios = data as Scenario[];
export const SCAN_VIEWS = ['Left', 'Right', 'Behind', 'Desk surface', 'Under desk'] as const;
export type GreeterState = { scenario: string; phase: 'action' | 'resubmit' | 'approved'; started: number; views: string[] };
export type GreeterEvent = { type: 'RETAKEN' } | { type: 'RESUBMIT' } | { type: 'CONFIRM_ITEM' } | { type: 'VIEW'; view: string; checked: boolean } | { type: 'FINISH_SCAN'; now: number };
export function chooseScenario(choice: string, random = Math.random): Scenario {
  const fixed = scenarios.find(s => s.id === choice);
  if (fixed) return fixed;
  let weight = Math.max(0, Math.min(0.999999, random())) * scenarios.reduce((sum, s) => sum + s.weight, 0);
  return scenarios.find(s => (weight -= s.weight) < 0)!;
}
export function startScenario(scenario: Scenario, now: number): GreeterState {
  return { scenario: scenario.id, phase: scenario.kind === 'approve' ? 'approved' : 'action', started: now, views: [] };
}
export function advanceGreeter(state: GreeterState, event: GreeterEvent): GreeterState {
  const scenario = scenarios.find(s => s.id === state.scenario)!;
  if (state.phase === 'approved') return state;
  if (event.type === 'RETAKEN' && scenario.kind === 'photo' && state.phase === 'action') return { ...state, phase: 'resubmit' };
  if (event.type === 'RESUBMIT' && state.phase === 'resubmit') return { ...state, phase: 'approved' };
  if (event.type === 'CONFIRM_ITEM' && scenario.kind === 'item') return { ...state, phase: 'approved' };
  if (event.type === 'VIEW' && scenario.kind === 'room' && SCAN_VIEWS.includes(event.view as typeof SCAN_VIEWS[number])) return { ...state, views: event.checked ? [...new Set([...state.views, event.view])] : state.views.filter(v => v !== event.view) };
  if (event.type === 'FINISH_SCAN' && scenario.kind === 'room' && event.now - state.started >= 30000 && SCAN_VIEWS.every(v => state.views.includes(v))) return { ...state, phase: 'approved' };
  return state;
}
export function cannedReply(text: string) {
  return /\b(help|how|what)\b/i.test(text) ? 'Follow the instructions on screen. You can ask for help at any time.' : /\b(yes|done|removed|ready|okay|ok|understood)\b/i.test(text) ? 'Thank you. Please continue following the on-screen instructions.' : 'Message received. Please complete the requested steps on screen.';
}
export const WARNING_MESSAGES = ['Please keep your face in view of the camera', 'Please do not read aloud'];
export const warningInterval = (frequency: string) => frequency === 'off' ? 0 : frequency === 'low' ? 180000 : 60000;
export const isRevoked = (warnings: number, strict: boolean) => strict && warnings >= 3;
export type PracticeSettings = { scenario: string; frequency: 'off' | 'low' | 'normal'; strict: boolean; monitor: import('./proctor-rules').MonitorMode };
export const SETTINGS_KEY = 'certiprep.practice.settings';
export function readSettings(storage?: Pick<Storage, 'getItem'>): PracticeSettings {
  try { const s = JSON.parse((storage ?? globalThis.localStorage)?.getItem(SETTINGS_KEY) ?? '{}'); const monitor = ['off', 'warn', 'strict'].includes(s.monitor) ? s.monitor : s.strict === true ? 'strict' : 'off'; return { scenario: s.scenario === 'random' || scenarios.some(x => x.id === s.scenario) ? s.scenario : 'approve', frequency: ['off', 'low', 'normal'].includes(s.frequency) ? s.frequency : 'low', strict: monitor === 'strict', monitor }; }
  catch { return { scenario: 'approve', frequency: 'low', strict: false, monitor: 'off' }; }
}


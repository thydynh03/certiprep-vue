export type MonitorMode = 'off' | 'warn' | 'strict';
export const incidentMessages = {
  'no-face': 'Please keep your face in view of the camera',
  'multiple-faces': 'Only you may be visible in the camera',
  'off-center': 'Please face the screen and stay centered',
  audio: 'Please do not read aloud',
  focus: 'Please stay in the exam tab',
  fullscreen: 'Please return to fullscreen',
  clipboard: 'Copy, paste, right-click and screen capture are not allowed',
  size: 'Please keep the exam window at least 1024 × 768',
};
export type IncidentKind = keyof typeof incidentMessages;
export type Incident = { at: number; kind: IncidentKind | 'reminder'; message: string };
export type Observation = { at: number } & (
  { type: 'face'; count: number; offCenter?: boolean } |
  { type: 'audio'; rms: number } |
  { type: 'focus'; away: boolean } |
  { type: 'fullscreen'; active: boolean } |
  { type: 'size'; width: number; height: number } |
  { type: 'clipboard' }
);
export type RuleState = Partial<Record<IncidentKind, { since: number; last: number; emitted: boolean }>>;
export const AUDIO_THRESHOLD = 0.08;
// Pure transition: emit once per sustained episode, reset on recovery. Missing
// camera/audio samples (>1.5 seconds) never count as continuous evidence.
export function observe(previous: RuleState, input: Observation): { state: RuleState; violations: Incident[] } {
  const state = { ...previous }; const violations: Incident[] = [];
  if (!Number.isFinite(input.at)) return { state, violations };
  function check(kind: IncidentKind, active: boolean, duration = 0) {
    const old = state[kind];
    if (old && input.at < old.last) return;
    if (!active) { delete state[kind]; return; }
    const entry = old && (!duration || input.at - old.last <= 1500) ? { ...old } : { since: input.at, last: input.at, emitted: false };
    entry.last = input.at;
    if (!entry.emitted && (duration === 0 || input.at - entry.since > duration)) {
      violations.push({ at: input.at, kind, message: incidentMessages[kind] }); entry.emitted = true;
    }
    state[kind] = entry;
  }
  switch (input.type) {
    case 'face': check('no-face', input.count === 0, 5000); check('multiple-faces', input.count > 1); check('off-center', input.count === 1 && !!input.offCenter, 5000); break;
    case 'audio': check('audio', input.rms > AUDIO_THRESHOLD, 3000); break;
    case 'focus': check('focus', input.away); break;
    case 'fullscreen': check('fullscreen', !input.active); break;
    case 'size': check('size', input.width < 1024 || input.height < 768); break;
    case 'clipboard': if (!state.clipboard || input.at - state.clipboard.last > 1000) { delete state.clipboard; check('clipboard', true); } break;
  }
  return { state, violations };
}

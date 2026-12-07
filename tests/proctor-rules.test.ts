import { describe, expect, it } from 'vitest';
import { observe } from '../src/proctor-rules';
import type { Observation, RuleState } from '../src/proctor-rules';

function run(inputs: Observation[]) {
  let state: RuleState = {}; const kinds: string[] = [];
  for (const input of inputs) { const r = observe(state, input); state = r.state; kinds.push(...r.violations.map(v => v.kind)); }
  return kinds;
}
const faces = (count: number, from: number, to: number, offCenter = false) => {
  const out: Observation[] = []; for (let at = from; at <= to; at += 500) out.push({ at, type: 'face', count, offCenter }); return out;
};

describe('proctor rule engine', () => {
  it('flags no face only after more than 5 seconds, once per episode', () => {
    expect(run(faces(0, 0, 5000))).toEqual([]);
    expect(run(faces(0, 0, 9000))).toEqual(['no-face']);
    expect(run([...faces(0, 0, 6000), ...faces(1, 6500, 7000), ...faces(0, 7500, 13000)])).toEqual(['no-face', 'no-face']);
  });
  it('does not treat gaps in samples as continuous evidence', () => {
    expect(run([{ at: 0, type: 'face', count: 0 }, { at: 6000, type: 'face', count: 0 }])).toEqual([]);
  });
  it('flags multiple faces immediately and off-centre after 5 seconds', () => {
    expect(run([{ at: 0, type: 'face', count: 2 }])).toEqual(['multiple-faces']);
    expect(run(faces(1, 0, 4500, true))).toEqual([]);
    expect(run(faces(1, 0, 6000, true))).toEqual(['off-center']);
  });
  it('flags sustained loud audio after 3 seconds only', () => {
    const loud = (from: number, to: number) => { const o: Observation[] = []; for (let at = from; at <= to; at += 500) o.push({ at, type: 'audio', rms: 0.3 }); return o; };
    expect(run(loud(0, 3000))).toEqual([]);
    expect(run(loud(0, 3500))).toEqual(['audio']);
    expect(run([...loud(0, 2000), { at: 2500, type: 'audio', rms: 0.01 }, ...loud(3000, 5500)])).toEqual([]);
  });
  it('flags browser events', () => {
    expect(run([{ at: 0, type: 'focus', away: true }, { at: 100, type: 'focus', away: true }, { at: 200, type: 'focus', away: false }, { at: 300, type: 'focus', away: true }])).toEqual(['focus', 'focus']);
    expect(run([{ at: 0, type: 'fullscreen', active: true }, { at: 10, type: 'fullscreen', active: false }])).toEqual(['fullscreen']);
    expect(run([{ at: 0, type: 'size', width: 1366, height: 900 }, { at: 1, type: 'size', width: 800, height: 900 }])).toEqual(['size']);
    expect(run([{ at: 0, type: 'clipboard' }, { at: 200, type: 'clipboard' }, { at: 1500, type: 'clipboard' }])).toEqual(['clipboard', 'clipboard']);
  });
});

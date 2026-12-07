import { useEffect, useRef, useState } from 'react';
import { createFaceDetector } from './face-detector';
import type { FaceMonitorDetector } from './face-detector';
import { observe } from './proctor-rules';
import type { Incident, Observation, RuleState } from './proctor-rules';

declare global { interface Window { __proctorObserve?: (observation: Observation) => void; __proctorFakeDetector?: boolean } }
export function requestExamFullscreen() { try { void document.documentElement.requestFullscreen?.().catch(() => {}); } catch { /* Button remains available. */ } }

export default function ProctorMonitor({ onIncident }: { onIncident: (incident: Incident) => void }) {
  const callback = useRef(onIncident); callback.current = onIncident;
  const video = useRef<HTMLVideoElement>(null);
  const [selfView, setSelfView] = useState(false);
  const [face, setFace] = useState('Face monitoring starting');
  const [audio, setAudio] = useState('Audio monitoring starting');
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement);
  useEffect(() => {
    let stopped = false; let rules: RuleState = {}; let detector: FaceMonitorDetector | undefined;
    let context: AudioContext | undefined; let analyser: AnalyserNode | undefined;
    const streams: MediaStream[] = []; const preview = video.current!;
    const emit = (input: Observation) => { if (stopped) return; const result = observe(rules, input); rules = result.state; result.violations.forEach(v => callback.current(v)); };
    if (import.meta.env.DEV) window.__proctorObserve = emit;
    const acceptStream = (stream: MediaStream) => { if (stopped) { stream.getTracks().forEach(t => t.stop()); return false; } streams.push(stream); return true; };
    const fake = import.meta.env.DEV && window.__proctorFakeDetector;
    if (fake) setFace('Face monitoring simulated');
    if (!fake) void (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
        if (!acceptStream(stream)) return;
        preview.srcObject = stream; await preview.play();
        if (stopped) return;
        const loaded = await createFaceDetector();
        if (stopped) { loaded.close(); return; }
        detector = loaded; setFace('Face monitoring active');
      } catch { if (!stopped) setFace('Face monitoring unavailable'); }
    })();
    void (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        if (!acceptStream(stream)) return;
        context = new AudioContext(); analyser = context.createAnalyser(); analyser.fftSize = 2048;
        context.createMediaStreamSource(stream).connect(analyser); await context.resume();
        if (!stopped) setAudio('Audio monitoring active');
      } catch { if (!stopped) setAudio('Audio monitoring unavailable'); }
    })();
    const samples = new Float32Array(2048);
    const timer = window.setInterval(() => {
      const at = Date.now();
      if (detector && preview.readyState >= 2 && !document.hidden) {
        try { emit({ at, type: 'face', ...detector.observe(preview, performance.now()) }); }
        catch { detector.close(); detector = undefined; setFace('Face monitoring unavailable'); }
      }
      if (analyser && context?.state === 'running') {
        analyser.getFloatTimeDomainData(samples);
        emit({ at, type: 'audio', rms: Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length) });
      }
    }, 500);
    const focus = () => emit({ at: Date.now(), type: 'focus', away: document.hidden || !document.hasFocus() });
    let hadFullscreen = !!document.fullscreenElement;
    const full = () => { const active = !!document.fullscreenElement; setFullscreen(active); if (active || hadFullscreen) emit({ at: Date.now(), type: 'fullscreen', active }); hadFullscreen = active; };
    const size = () => emit({ at: Date.now(), type: 'size', width: innerWidth, height: innerHeight });
    const block = (event: Event) => { event.preventDefault(); emit({ at: Date.now(), type: 'clipboard' }); };
    const key = (event: KeyboardEvent) => { if (event.key === 'PrintScreen' || ((event.ctrlKey || event.metaKey) && ['c', 'v', 'x', 'p'].includes(event.key.toLowerCase()))) block(event); };
    document.addEventListener('visibilitychange', focus); window.addEventListener('blur', focus); window.addEventListener('focus', focus);
    document.addEventListener('fullscreenchange', full); window.addEventListener('resize', size);
    for (const name of ['copy', 'paste', 'cut', 'contextmenu']) document.addEventListener(name, block);
    document.addEventListener('keydown', key); document.addEventListener('keyup', key);
    size();
    return () => {
      stopped = true; clearInterval(timer); detector?.close(); streams.forEach(s => s.getTracks().forEach(t => t.stop()));
      preview.srcObject = null; void context?.close().catch(() => {});
      if (import.meta.env.DEV && window.__proctorObserve === emit) delete window.__proctorObserve;
      document.removeEventListener('visibilitychange', focus); window.removeEventListener('blur', focus); window.removeEventListener('focus', focus);
      document.removeEventListener('fullscreenchange', full); window.removeEventListener('resize', size);
      for (const name of ['copy', 'paste', 'cut', 'contextmenu']) document.removeEventListener(name, block);
      document.removeEventListener('keydown', key); document.removeEventListener('keyup', key);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);
  return <div className="monitor-status"><span role="status">● Monitoring active</span><small>{face} · {audio}</small>
    {!fullscreen && <button onClick={requestExamFullscreen}>Enter fullscreen</button>}
    <button aria-pressed={selfView} onClick={() => setSelfView(v => !v)}>{selfView ? 'Hide' : 'Show'} self-view</button>
    <video ref={video} muted playsInline aria-label="Exam webcam self-view" className={selfView ? 'monitor-preview' : 'monitor-hidden'} />
  </div>;
}

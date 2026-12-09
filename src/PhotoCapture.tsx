import { useEffect, useRef, useState } from 'react';
import { PHOTO_LIMIT } from './checkin-state';
import type { PhotoKey } from './checkin-state';
import { useI18n } from './i18n';

export default function PhotoCapture({ photoKey, label, onConfirm, facingMode = 'user', fileFallback = false }: { photoKey: PhotoKey; label: string; facingMode?: 'user' | 'environment'; fileFallback?: boolean; onConfirm: (data: string) => void }) {
  const { t } = useI18n();
  const video = useRef<HTMLVideoElement>(null);
  const [pending, setPending] = useState('');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (pending) return;
    let cancelled = false;
    let stream: MediaStream | undefined;
    const preview = video.current;
    const stop = () => stream?.getTracks().forEach(track => track.stop());
    setReady(false);
    setError('');
    const timer = window.setTimeout(() => {
      cancelled = true; stop(); setReady(false); setError(t('photo.camTimeout'));
    }, 15000);
    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error(t('photo.httpsError'));
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        if (cancelled) { stop(); return; }
        if (!preview) return;
        preview.srcObject = stream;
        await preview.play();
        if (cancelled) { stop(); return; }
        clearTimeout(timer);
        setReady(preview.videoWidth > 0);
        stream.getVideoTracks().forEach(track => track.addEventListener('ended', () => {
          if (!cancelled) { setReady(false); setError(t('photo.camDisconnected')); }
        }));
      } catch (reason) {
        clearTimeout(timer); stop();
        if (!cancelled) setError(`${reason instanceof Error ? reason.message : t('photo.camUnavailable')} ${t('photo.camRetryHint')}`);
      }
    }
    void start();
    return () => { cancelled = true; clearTimeout(timer); stop(); if (preview) preview.srcObject = null; };
  }, [pending, retry, facingMode, t]);

  function capture() {
    const preview = video.current;
    if (!ready || !preview?.videoWidth || !preview.videoHeight) return;
    try {
      const canvas = document.createElement('canvas');
      let width = preview.videoWidth * Math.min(1, 1280 / Math.max(preview.videoWidth, preview.videoHeight));
      let data = '';
      // Bound storage per photo so seven detailed captures fit in sessionStorage.
      for (let i = 0; i < 6; i++) {
        canvas.width = Math.round(width);
        canvas.height = Math.round(width * preview.videoHeight / preview.videoWidth);
        const context = canvas.getContext('2d');
        if (!context) throw new Error(t('photo.browserError'));
        context.drawImage(preview, 0, 0, canvas.width, canvas.height);
        data = canvas.toDataURL('image/jpeg', 0.78 - i * 0.07);
        if (data.length <= PHOTO_LIMIT) break;
        width *= 0.85;
      }
      if (data.length > PHOTO_LIMIT) throw new Error(t('photo.tooLarge'));
      setPending(data);
    } catch (reason) { setError(reason instanceof Error ? reason.message : t('photo.captureError')); }
  }
  async function chooseFile(file?: File) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      const canvas = document.createElement('canvas');
      let scale = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
      for (let i = 0; i < 8; i++) {
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext('2d'); if (!ctx) throw new Error(t('photo.imgProcessError'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL('image/jpeg', 0.78 - i * 0.06);
        if (data.length <= PHOTO_LIMIT) { setError(''); setPending(data); return; }
        scale *= 0.85;
      }
      throw new Error(t('photo.imgTooLarge'));
    } catch { setError(t('photo.imgReadError')); }
    finally { URL.revokeObjectURL(url); }
  }
  return <div className="photo-capture">
    {pending ? <div className="capture-confirm"><img src={pending} alt={t('photo.confirmAlt', { label })} /><p>{t('photo.checkClear')}</p></div> : <div className="capture-preview">
      <video ref={video} muted playsInline autoPlay aria-label={t('photo.livePreviewAria', { label })} />
      <div aria-hidden="true" className={`capture-guide ${photoKey === 'headshot' ? 'face-guide' : photoKey.startsWith('id-') ? 'id-guide' : 'room-guide'}`} />
      {!ready && <span className="camera-loading">{error ? t('photo.camUnavailable') : t('photo.startingCamera')}</span>}
    </div>}
    {fileFallback && !pending && <label className="file-fallback">{t('photo.chooseFile')}<input type="file" accept="image/*" capture={facingMode} onChange={e => { void chooseFile(e.target.files?.[0]); e.target.value = ''; }} /></label>}
    {error && <p role="alert" className="capture-error">{error}</p>}
    <div className="capture-actions">{pending ? <><button className="secondary" onClick={() => setPending('')}>{t('photo.retake')}</button><button className="primary" onClick={() => onConfirm(pending)}>{t('photo.confirmBtn')}</button></> : <><button className="primary" disabled={!ready} onClick={capture}>{t('photo.captureBtn')}</button>{error && <button className="secondary" onClick={() => setRetry(n => n + 1)}>{t('photo.tryAgain')}</button>}</>}</div>
  </div>;
}

import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { usePracticeStorage } from './account-storage';
import { useI18n } from './i18n';
function Calculator({ close }: { close: () => void }) {
  const { t } = useI18n();
  const [position, setPosition] = useState({ x: 30, y: 120 });
  const windowRef = useRef<HTMLElement>(null);
  function fit(x: number, y: number) {
    const element = windowRef.current;
    return { x: Math.max(0, Math.min(x, innerWidth - (element?.offsetWidth ?? 270))),
      y: Math.max(0, Math.min(y, innerHeight - (element?.offsetHeight ?? 120))) };
  }
  useEffect(() => {
    const resize = () => setPosition(previous => fit(previous.x, previous.y));
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const drag = useRef<{x:number;y:number} | null>(null);
  const [display, setDisplay] = useState('0');
  const [stored, setStored] = useState<number | null>(null);
  const [operator, setOperator] = useState('');
  const [replace, setReplace] = useState(true);
  const [memory, setMemory] = useState(0);
  const calculate = (a: number, b: number, op: string) => op === '+' ? a+b : op === '−' ? a-b : op === '×' ? a*b : a/b;
  const press = (key: string) => {
    const n = Number(display);
    if (/^[0-9.]$/.test(key)) { setDisplay(replace || display === 'Error' ? key === '.' ? '0.' : key : key === '.' && display.includes('.') ? display : display === '0' && key !== '.' ? key : (display + key).slice(0,14)); setReplace(false); }
    else if (key === 'C') { setDisplay('0'); setStored(null); setOperator(''); setReplace(true); }
    else if (key === 'CE') { setDisplay('0'); setReplace(true); }
    else if (key === '±') setDisplay(String(-n));
    else if (key === '√') { setDisplay(n >= 0 ? String(Math.sqrt(n)) : 'Error'); setReplace(true); }
    else if (key === '%') setDisplay(String(n/100));
    else if (key === 'M+') setMemory(memory+n);
    else if (key === 'M−') setMemory(memory-n);
    else if (key === 'MC') setMemory(0);
    else if (key === 'MR') { setDisplay(String(memory)); setReplace(true); }
    else {
      const result = stored !== null && operator && !replace ? calculate(stored,n,operator) : n;
      setDisplay(Number.isFinite(result) ? String(Number(result.toPrecision(12))) : 'Error');
      setStored(key === '=' ? null : result); setOperator(key === '=' ? '' : key); setReplace(true);
    }
  };
  const calcLabels: Record<string, string> = {
    MC: 'Memory clear', MR: 'Memory recall', 'M−': 'Memory subtract', 'M+': 'Memory add',
    '√': 'Square root', '%': 'Percent', CE: 'Clear entry', C: 'Clear',
    '÷': 'Divide', '×': 'Multiply', '−': 'Subtract', '±': 'Negate', '+': 'Add', '=': 'Equals', '.': 'Decimal point',
  };
  return <section ref={windowRef} role="dialog" aria-label={t('tools.calculator')} className="calculator tool-window" style={{left:position.x,top:position.y}} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); close(); return; } const k = ({Enter:'=','*':'×','/':'÷','-':'−'} as Record<string,string>)[e.key] ?? e.key; if ('0123456789.+−×÷='.includes(k) || k === 'C') {e.preventDefault(); press(k);} }}><header tabIndex={0} aria-label={t('tools.moveCalcAria')} onKeyDown={e => {if(e.key.startsWith('Arrow')) { e.preventDefault(); setPosition(p => fit(p.x+(e.key==='ArrowRight'?10:e.key==='ArrowLeft'?-10:0),p.y+(e.key==='ArrowDown'?10:e.key==='ArrowUp'?-10:0)));}}} onPointerDown={e => {if ((e.target as HTMLElement).closest('button')) return; drag.current={x:e.clientX-position.x,y:e.clientY-position.y};e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e => {if(drag.current) setPosition(fit(e.clientX-drag.current.x,e.clientY-drag.current.y));}} onPointerUp={() => {drag.current=null;}}><strong>{t('tools.calculator')}</strong><button onClick={close} aria-label={t('tools.closeCalcAria')}>×</button></header><p>{t('tools.standard')}</p><output aria-label={t('tools.calcDisplayAria')}>{display}</output><small>{memory ? 'M' : ' '}</small><div className="calculator-keys">{['MC','MR','M−','M+','√','%','CE','C','7','8','9','÷','4','5','6','×','1','2','3','−','0','.','±','+','='].map(k => <button key={k} aria-label={calcLabels[k]} onClick={() => press(k)}>{k}</button>)}</div></section>;
}
function Whiteboard({ attemptId, close }: { attemptId: string; close: () => void }) {
  const { t } = useI18n();
  const { session } = usePracticeStorage();
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [eraser,setEraser] = useState(false);
  const [error,setError] = useState('');
  const key='certiprep.whiteboard.'+attemptId;
  useEffect(() => { let active=true; try { const saved=session.getItem(key); if(saved) { const img=new Image(); img.onload=()=>{if(active) ref.current?.getContext('2d')?.drawImage(img,0,0);};img.src=saved; } } catch {setError(t('tools.wbRestoreError'));} return()=>{active=false;}; },[key, session, t]);
  const save=()=>{try {session.setItem(key,ref.current!.toDataURL());}catch{setError(t('tools.wbSaveError'));}};
  const point=(e:ReactPointerEvent<HTMLCanvasElement>)=>{const r=e.currentTarget.getBoundingClientRect();return {x:(e.clientX-r.left)*900/r.width,y:(e.clientY-r.top)*440/r.height};};
  return <section role="dialog" aria-label={t('tools.whiteboard')} className="whiteboard tool-window"><header><strong>{t('tools.whiteboard')}</strong><button aria-label={t('tools.closeWhiteboardAria')} onClick={close}>×</button></header><div className="whiteboard-tools"><button aria-pressed={!eraser} onClick={()=>setEraser(false)}>{t('tools.pen')}</button><button aria-pressed={eraser} onClick={()=>setEraser(true)}>{t('tools.eraser')}</button><button onClick={()=>{ref.current?.getContext('2d')?.clearRect(0,0,900,440);save();}}>{t('tools.clear')}</button></div><canvas ref={ref} width={900} height={440} aria-label={t('tools.drawingCanvasAria')} onPointerDown={e=>{drawing.current=true;e.currentTarget.setPointerCapture(e.pointerId);const c=e.currentTarget.getContext('2d')!;const p=point(e);c.globalCompositeOperation=eraser?'destination-out':'source-over';c.lineWidth=eraser?24:3;c.lineCap='round';c.beginPath();c.moveTo(p.x,p.y);c.lineTo(p.x+.1,p.y+.1);c.stroke();}} onPointerMove={e=>{if(!drawing.current)return;const p=point(e);const c=e.currentTarget.getContext('2d')!;c.lineTo(p.x,p.y);c.stroke();}} onPointerUp={()=>{drawing.current=false;save();}} onPointerCancel={()=>{drawing.current=false;save();}}/>{error&&<p role="alert">{error}</p>}</section>;
}
function Noteboard({ attemptId, close }: { attemptId: string; close: () => void }) {
  const { t } = useI18n();
  const { session } = usePracticeStorage();
  const key = 'certiprep.noteboard.' + attemptId;
  const [text, setText] = useState(() => { try { return session.getItem(key) ?? ''; } catch { return ''; } });
  const [error, setError] = useState('');
  useEffect(() => { try { session.setItem(key, text); setError(''); } catch { setError(t('tools.wbSaveError')); } }, [key, session, t, text]);
  return <section role="dialog" aria-label={t('tools.noteboard')} className="whiteboard noteboard tool-window" onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); close(); } }}><header><strong>{t('tools.erasableNoteboard')}</strong><button aria-label={t('tools.closeNoteboardAria')} onClick={close}>×</button></header><p className="muted">{t('tools.noteboardDesc')}</p><textarea aria-label={t('tools.noteboardAria')} value={text} onChange={e => setText(e.target.value)} rows={10} /><div className="whiteboard-tools"><button onClick={() => setText('')}>{t('tools.eraseAll')}</button></div>{error && <p role="alert">{error}</p>}</section>;
}
export default function ExamTools({ attemptId, noteboard = false }: { attemptId: string; noteboard?: boolean }) {
  const { t } = useI18n();
  const [tool, setTool] = useState<'calculator' | 'board' | null>(null);
  const close = () => setTool(null);
  return <div className="exam-tools">
    <button aria-expanded={tool === 'calculator'} onClick={() => setTool(tool === 'calculator' ? null : 'calculator')}>{t('tools.calculator')}</button>
    <button aria-expanded={tool === 'board'} onClick={() => setTool(tool === 'board' ? null : 'board')}>{noteboard ? t('tools.noteboard') : t('tools.whiteboard')}</button>
    {tool === 'calculator' && <Calculator close={close} />}
    {tool === 'board' && (noteboard ? <Noteboard attemptId={attemptId} close={close} /> : <Whiteboard attemptId={attemptId} close={close} />)}
  </div>;
}

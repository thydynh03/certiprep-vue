import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { usePracticeStorage } from './account-storage';
function Calculator({ close }: { close: () => void }) {
  const [position, setPosition] = useState({ x: 30, y: 120 });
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
  return <section role="dialog" aria-label="Calculator" className="calculator tool-window" style={{left:position.x,top:position.y}} onKeyDown={e => { const k = ({Enter:'=',Escape:'C','*':'×','/':'÷','-':'−'} as Record<string,string>)[e.key] ?? e.key; if ('0123456789.+−×÷='.includes(k) || k === 'C') {e.preventDefault(); press(k);} }}><header tabIndex={0} aria-label="Move calculator with arrow keys" onKeyDown={e => {if(e.key.startsWith('Arrow')) { e.preventDefault(); setPosition(p => ({x:Math.max(0,p.x+(e.key==='ArrowRight'?10:e.key==='ArrowLeft'?-10:0)),y:Math.max(0,p.y+(e.key==='ArrowDown'?10:e.key==='ArrowUp'?-10:0))}));}}} onPointerDown={e => {if ((e.target as HTMLElement).closest('button')) return; drag.current={x:e.clientX-position.x,y:e.clientY-position.y};e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e => {if(drag.current) setPosition({x:Math.max(0,Math.min(innerWidth-270,e.clientX-drag.current.x)),y:Math.max(0,Math.min(innerHeight-80,e.clientY-drag.current.y))});}} onPointerUp={() => {drag.current=null;}}><strong>Calculator</strong><button onClick={close} aria-label="Close calculator">×</button></header><p>Standard</p><output aria-label="Calculator display">{display}</output><small>{memory ? 'M' : ' '}</small><div className="calculator-keys">{['MC','MR','M−','M+','√','%','CE','C','7','8','9','÷','4','5','6','×','1','2','3','−','0','.','±','+','='].map(k => <button key={k} onClick={() => press(k)}>{k}</button>)}</div></section>;
}
function Whiteboard({ attemptId, close }: { attemptId: string; close: () => void }) {
  const { session } = usePracticeStorage();
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [eraser,setEraser] = useState(false);
  const [error,setError] = useState('');
  const key='certiprep.whiteboard.'+attemptId;
  useEffect(() => { let active=true; try { const saved=session.getItem(key); if(saved) { const img=new Image(); img.onload=()=>{if(active) ref.current?.getContext('2d')?.drawImage(img,0,0);};img.src=saved; } } catch {setError('Whiteboard cannot be restored in this browser.');} return()=>{active=false;}; },[key, session]);
  const save=()=>{try {session.setItem(key,ref.current!.toDataURL());}catch{setError('Whiteboard could not be saved. Keep it open to retain your notes.');}};
  const point=(e:ReactPointerEvent<HTMLCanvasElement>)=>{const r=e.currentTarget.getBoundingClientRect();return {x:(e.clientX-r.left)*900/r.width,y:(e.clientY-r.top)*440/r.height};};
  return <section role="dialog" aria-label="Whiteboard" className="whiteboard tool-window"><header><strong>Whiteboard</strong><button aria-label="Close whiteboard" onClick={close}>×</button></header><div className="whiteboard-tools"><button aria-pressed={!eraser} onClick={()=>setEraser(false)}>Pen</button><button aria-pressed={eraser} onClick={()=>setEraser(true)}>Eraser</button><button onClick={()=>{ref.current?.getContext('2d')?.clearRect(0,0,900,440);save();}}>Clear</button></div><canvas ref={ref} width={900} height={440} aria-label="Drawing canvas" onPointerDown={e=>{drawing.current=true;e.currentTarget.setPointerCapture(e.pointerId);const c=e.currentTarget.getContext('2d')!;const p=point(e);c.globalCompositeOperation=eraser?'destination-out':'source-over';c.lineWidth=eraser?24:3;c.lineCap='round';c.beginPath();c.moveTo(p.x,p.y);c.lineTo(p.x+.1,p.y+.1);c.stroke();}} onPointerMove={e=>{if(!drawing.current)return;const p=point(e);const c=e.currentTarget.getContext('2d')!;c.lineTo(p.x,p.y);c.stroke();}} onPointerUp={()=>{drawing.current=false;save();}} onPointerCancel={()=>{drawing.current=false;save();}}/>{error&&<p role="alert">{error}</p>}</section>;
}
function Noteboard({ attemptId, close }: { attemptId: string; close: () => void }) {
  const { session } = usePracticeStorage();
  const key = 'certiprep.noteboard.' + attemptId;
  const [text, setText] = useState(() => { try { return session.getItem(key) ?? ''; } catch { return ''; } });
  useEffect(() => { try { session.setItem(key, text); } catch { /* Notes stay in memory. */ } }, [key, session, text]);
  return <section role="dialog" aria-label="Noteboard" className="whiteboard noteboard tool-window"><header><strong>Erasable noteboard</strong><button aria-label="Close noteboard" onClick={close}>×</button></header><p className="muted">Simulates the laminated noteboard and marker handed out at the test center. Return it to the administrator after the exam.</p><textarea aria-label="Noteboard notes" value={text} onChange={e => setText(e.target.value)} rows={10} /><div className="whiteboard-tools"><button onClick={() => setText('')}>Erase all</button></div></section>;
}
export default function ExamTools({ attemptId, noteboard = false }: { attemptId: string; noteboard?: boolean }) {
  const [calculator,setCalculator]=useState(false);const [whiteboard,setWhiteboard]=useState(false);
  return <div className="exam-tools"><button onClick={()=>setCalculator(!calculator)}>Calculator</button><button onClick={()=>setWhiteboard(!whiteboard)}>{noteboard ? 'Noteboard' : 'Whiteboard'}</button>{calculator&&<Calculator close={()=>setCalculator(false)}/ >}{whiteboard&&(noteboard ? <Noteboard attemptId={attemptId} close={()=>setWhiteboard(false)}/> : <Whiteboard attemptId={attemptId} close={()=>setWhiteboard(false)}/>)}</div>;
}

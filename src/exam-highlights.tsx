import { createContext, Fragment, useContext, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { useI18n } from './i18n';

const colors = ['yellow', 'green', 'blue', 'pink'] as const;
type Color = typeof colors[number];
type TextRange = { part: string; start: number; end: number };
type Highlight = TextRange & { color: Color };
export const HighlightContext = createContext<Highlight[]>([]);

export function HighlightText({ part, children }: { part: string; children: string }) {
  const ranges = useContext(HighlightContext).filter(range => range.part === part);
  let end = 0;
  return <span data-highlight-part={part}>{ranges.map(range => {
    const before = children.slice(end, range.start);
    end = range.end;
    return <Fragment key={range.start}>{before}<mark data-highlight-color={range.color}>{children.slice(range.start, end)}</mark></Fragment>;
  })}{children.slice(end)}</span>;
}

function readRange(root: HTMLElement | null): TextRange | null {
  const selection = window.getSelection();
  if (!root || !selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  const startElement = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
  const element = startElement?.closest<HTMLElement>('[data-highlight-part]');
  const part = element?.dataset.highlightPart;
  if (!element || !part || !root.contains(element) || !element.contains(range.endContainer)) return null;
  const prefix = document.createRange();
  prefix.selectNodeContents(element);
  prefix.setEnd(range.startContainer, range.startOffset);
  const start = prefix.toString().length;
  return { part, start, end: start + range.toString().length };
}

function applyRange(current: Highlight[], selected: Highlight): Highlight[] {
  const remaining = current.flatMap(range => {
    if (range.part !== selected.part || range.end <= selected.start || range.start >= selected.end) return [range];
    const retained: Highlight[] = [];
    if (range.start < selected.start) retained.push({ ...range, end: selected.start });
    if (range.end > selected.end) retained.push({ ...range, start: selected.end });
    return retained;
  });
  return [...remaining, selected].sort((a, b) => a.start - b.start);
}

export function HighlightTools({ root, ranges, onChange }: {
  root: RefObject<HTMLElement | null>;
  ranges: Highlight[];
  onChange: (ranges: Highlight[]) => void;
}) {
  const { t } = useI18n();
  const [color, setColor] = useState<Color>('yellow');
  const selection = useRef<TextRange | null>(null);
  const tools = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState(false);
  useEffect(() => {
    function update() {
      const range = readRange(root.current);
      if (!range && tools.current?.contains(document.activeElement)) return;
      selection.current = range;
      setSelected(!!range);
    }
    document.addEventListener('selectionchange', update);
    return () => document.removeEventListener('selectionchange', update);
  }, [root]);

  return <div ref={tools} className="highlight-tools">
    <div className="highlight-palette" role="group" aria-label={t('exam.highlightColor')}>
      {colors.map(value => <button key={value} type="button" className="highlight-swatch" data-highlight-color={value}
        aria-label={t(`exam.${value}`)} title={t(`exam.${value}`)} aria-pressed={color === value}
        onMouseDown={event => event.preventDefault()} onClick={() => setColor(value)} />)}
    </div>
    <button className="exam-tool-button" disabled={!selected} onMouseDown={event => event.preventDefault()} onClick={() => {
      const range = readRange(root.current) ?? selection.current;
      if (!range) return;
      onChange(applyRange(ranges, { ...range, color }));
      selection.current = null;
      setSelected(false);
      window.getSelection()?.removeAllRanges();
    }}>{t('exam.highlight')}</button>
    <button className="exam-tool-button" disabled={!ranges.length} onClick={() => onChange([])}>{t('exam.clearHighlight')}</button>
  </div>;
}

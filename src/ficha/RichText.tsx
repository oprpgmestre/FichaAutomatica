import { useEffect, useRef, useState } from 'react';
import { batch, ConflictError, enqueue, grid, SessionError, tabs } from '../google/sheets';
import { a1, range } from './model';

type Fmt = Record<string, any>;
interface Cell { text: string; runs: { startIndex?: number; format: Fmt }[] }

async function readCell(id: string, ref: string): Promise<Cell> {
  const r = await grid(id, ref, 'sheets.data.rowData.values(formattedValue,textFormatRuns)');
  const v = r.sheets[0].data[0].rowData?.[0]?.values?.[0] ?? {};
  return { text: v.formattedValue ?? '', runs: v.textFormatRuns ?? [] };
}
const hex = (c: any) => '#' + ['red', 'green', 'blue'].map(k => Math.round((c?.[k] ?? 0) * 255).toString(16).padStart(2, '0')).join('');
const color = (css: string) => {
  const d = document.createElement('i'); d.style.color = css; document.body.appendChild(d);
  const [r, g, b] = getComputedStyle(d).color.match(/\d+/g)!.map(Number); d.remove();
  return { red: r / 255, green: g / 255, blue: b / 255 };
};

function render(el: HTMLElement, c: Cell) {
  el.textContent = '';
  const starts = [...new Set([0, ...c.runs.map(r => r.startIndex ?? 0)])];
  starts.forEach((start, i) => {
    const f = c.runs.find(r => (r.startIndex ?? 0) === start)?.format ?? {};
    const s = document.createElement('span');
    s.dataset.f = JSON.stringify(f);
    s.textContent = c.text.slice(start, starts[i + 1]);
    s.style.fontWeight = f.bold ? 'bold' : ''; s.style.fontStyle = f.italic ? 'italic' : '';
    s.style.textDecoration = [f.underline && 'underline', f.strikethrough && 'line-through'].filter(Boolean).join(' ');
    const fg = f.foregroundColorStyle?.rgbColor ?? f.foregroundColor; if (fg) s.style.color = hex(fg);
    el.appendChild(s);
  });
}

function extract(root: HTMLElement): Cell {
  let text = ''; const runs: Cell['runs'] = []; let last = '';
  const walk = (node: Node, f: Fmt) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = node.textContent ?? ''; if (!t) return;
      const key = JSON.stringify(f);
      if (key !== last) { runs.push({ startIndex: text.length, format: f }); last = key; }
      text += t; return;
    }
    if (!(node instanceof HTMLElement)) return;
    if (node.tagName === 'BR') { if (node.nextSibling) text += '\n'; return; }
    if ((node.tagName === 'DIV' || node.tagName === 'P') && node !== root && text && !text.endsWith('\n')) text += '\n';
    let n: Fmt = node.dataset.f ? JSON.parse(node.dataset.f) : { ...f };
    const t = node.tagName, s = node.style;
    if (t === 'B' || t === 'STRONG') n.bold = true;
    if (t === 'I' || t === 'EM') n.italic = true;
    if (t === 'U') n.underline = true;
    if (t === 'S' || t === 'STRIKE') n.strikethrough = true;
    if (s.fontWeight) n.bold = s.fontWeight === 'bold' || Number(s.fontWeight) >= 600;
    if (s.fontStyle) n.italic = s.fontStyle === 'italic';
    if (s.textDecorationLine || s.textDecoration) { const d = s.textDecorationLine || s.textDecoration; n.underline = d.includes('underline'); n.strikethrough = d.includes('line-through'); }
    const fg = node.getAttribute('color') || s.color;
    if (fg) { delete n.foregroundColor; n.foregroundColorStyle = { rgbColor: color(fg) }; }
    node.childNodes.forEach(c => walk(c, n));
  };
  walk(root, {});
  return { text, runs: runs.filter(r => r.startIndex! < text.length) };
}

/** Texto formatado de uma célula (negrito, itálico, sublinhado, tachado, cor). */
export function RichText({ id, cell, label, onSession }: { id: string; cell: string; label: string; onSession?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const original = useRef('');
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState('');
  const fail = (e: unknown) => { if (e instanceof SessionError) onSession?.(); setMsg(e instanceof Error ? e.message : String(e)); };
  const load = () => readCell(id, cell).then(c => {
    if (!ref.current) return;
    original.current = c.text; render(ref.current, c); setDirty(false); setMsg('');
  }, fail);
  useEffect(() => { void load(); }, [id, cell]);

  const save = () => enqueue(async () => {
    const next = extract(ref.current!);
    if (next.text.length > 50000) throw new Error('Limite de 50.000 caracteres por célula.');
    if ((await readCell(id, cell)).text !== original.current) throw new ConflictError('O texto mudou na planilha. Copie o seu e toque em Recarregar.');
    const [tab, addr] = cell.split('!'), p = a1(addr);
    await batch(id, [{ updateCells: { range: range((await tabs(id))[tab].sheetId, p.r + 1, p.c + 1, 1, 1), fields: 'userEnteredValue,textFormatRuns',
      rows: [{ values: [{ userEnteredValue: { stringValue: next.text }, textFormatRuns: next.runs }] }] } }]);
    original.current = next.text; setDirty(false); setMsg('Salvo ✓');
  }).catch(fail);
  const cmd = (name: string, value?: string) => { document.execCommand(name, false, value); setDirty(true); };

  return <div className="rich">
    <span className="chip">{label}</span>
    <div className="tools" onMouseDown={e => e.target instanceof HTMLButtonElement && e.preventDefault()}>
      {[['bold', 'N'], ['italic', 'I'], ['underline', 'S'], ['strikeThrough', 'T']].map(([c, l]) => <button key={c} className={c} aria-label={c} onClick={() => cmd(c)}>{l}</button>)}
      <input type="color" aria-label="Cor do texto" onChange={e => cmd('foreColor', e.target.value)} />
      <button onClick={() => (!dirty || confirm('Descartar alterações?')) && load()}>Recarregar</button>
      <button className="primary" disabled={!dirty} onClick={save}>Salvar</button>
    </div>
    <div className="editor" ref={ref} contentEditable role="textbox" aria-multiline aria-label={label} onInput={() => setDirty(true)}
      onPaste={e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); }} />
    {msg && <small>{msg}</small>}
  </div>;
}

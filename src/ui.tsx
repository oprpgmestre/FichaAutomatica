import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Value } from './google/sheets';

/** Campo que grava ao sair ou Enter. */
export function Field({ label, value, onSave, type = 'text', area }: { label: string; value: Value; onSave: (v: string) => void; type?: string; area?: boolean }) {
  const props = {
    key: String(value), defaultValue: String(value), 'aria-label': label,
    onBlur: (e: { target: { value: string } }) => { if (e.target.value !== String(value)) onSave(e.target.value); }
  };
  return <label className="field"><span>{label}</span>
    {area ? <textarea rows={3} {...props} /> : <input type={type} {...props} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} />}
  </label>;
}
export function Select({ label, value, options, onSave, disabled }: { label: string; value: Value; options: Value[]; onSave: (v: string) => void; disabled?: boolean }) {
  const all = String(value) && !options.map(String).includes(String(value)) ? [value, ...options] : options;
  return <label className="field"><span>{label}</span>
    <select value={String(value)} disabled={disabled} onChange={e => onSave(e.target.value)}>
      <option value="">—</option>{all.map(o => <option key={String(o)}>{String(o)}</option>)}
    </select></label>;
}
export const Card = ({ title, children }: { title?: ReactNode; children: ReactNode }) =>
  <section className="card">{title && <h3>{title}</h3>}{children}</section>;

export interface Rolled { total: number; detail: string; crit: boolean; fumble: boolean }
/** crítico/falha = 20 ou 1 natural no d20 */
export function rollDetail(expr: string, random = Math.random): Rolled {
  let total = 0, nat = 0; const parts: string[] = [];
  for (const [, sign, n, faces, flat] of expr.matchAll(/([+-]?)(?:(\d*)d(\d+)|(\d+))/g)) {
    const s = sign === '-' ? -1 : 1;
    if (faces) {
      const r = Array.from({ length: Number(n || 1) }, () => 1 + Math.floor(random() * Number(faces)));
      if (faces === '20' && !nat) nat = r[0];
      parts.push(`${sign}d${faces}[${r}]`); total += s * r.reduce((a, b) => a + b, 0);
    } else { parts.push(sign + flat); total += s * Number(flat); }
  }
  return { total, detail: parts.join(' '), crit: nat === 20, fumble: nat === 1 };
}

/** Mudou o número? devolve quanto, para animar (+2 / −1). */
export function useDelta(value: number) {
  const last = useRef(value);
  const [delta, setDelta] = useState({ d: 0, n: 0 });
  useEffect(() => {
    const d = value - last.current;
    last.current = value;
    if (d) setDelta(x => ({ d, n: x.n + 1 }));
  }, [value]);
  return delta;
}

/** Pop-up nativo (fecha com Esc, botão ou clique fora). */
export function Modal({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className={wide ? 'full' : undefined} aria-label={title}
    onClose={e => { if (e.target === ref.current) onClose(); }} onClick={e => { if (e.target === ref.current) onClose(); }}>
    <div className="sheet"><div className="bar"><h2>{title}</h2><button onClick={onClose} aria-label="Fechar">✕</button></div>{children}</div>
  </dialog>;
}

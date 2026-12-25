/** Blocos que o usuário arrasta e redimensiona (modo "Organizar"). */
import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { usePrefs } from './prefs';

export interface Block { key: string; node: ReactNode; size?: 2 | 3 | 6; unpin?: () => void }
interface Layout { o?: string[]; s?: Record<string, number>; x?: string[] }

export function useLayout(screen: string) {
  const { prefs, set, editing } = usePrefs();
  let layout: Layout = {};
  try { layout = JSON.parse(prefs['layout.' + screen] || '{}'); } catch { /* valor corrompido: usa o padrão */ }
  return { layout, editing, update: (l: Layout) => set({ ['layout.' + screen]: JSON.stringify({ ...layout, ...l }) }) };
}

export function sortBy<T extends { key: string }>(items: T[], order: string[] = []) {
  const pos = (k: string) => { const i = order.indexOf(k); return i < 0 ? order.length : i; };
  return [...items].sort((a, b) => pos(a.key) - pos(b.key));
}
export function moveKey(keys: string[], key: string, to: number) {
  const next = keys.filter(k => k !== key);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, key);
  return next;
}

export function Blocks({ screen, items, className = 'blocks', resizable = true }: { screen: string; items: Block[]; className?: string; resizable?: boolean }) {
  const { layout, editing, update } = useLayout(screen);
  const [live, setLive] = useState<string[]>();
  const drag = useRef('');
  const box = useRef<HTMLDivElement>(null);
  const sorted = sortBy(items, live ?? layout.o);
  const keys = sorted.map(i => i.key);
  // chaves ausentes nesta tela (outro grupo da mesa, p. ex.) mantêm a posição salva
  const save = (next: string[]) => update({ o: [...next, ...(layout.o ?? []).filter(k => !next.includes(k))] });

  const move = (e: PointerEvent) => {
    if (!drag.current || !box.current) return;
    const over = [...box.current.children].find(el => {
      const r = el.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    }) as HTMLElement | undefined;
    const key = over?.dataset.key;
    if (key && key !== drag.current) setLive(moveKey(keys, drag.current, keys.indexOf(key)));
    if (e.clientY < 60) scrollBy(0, -12); else if (e.clientY > innerHeight - 60) scrollBy(0, 12);
  };
  const up = () => { if (drag.current && live) save(live); drag.current = ''; setLive(undefined); };

  return <div className={className} ref={box}>{sorted.map((b, i) => {
    const size = layout.s?.[b.key] ?? b.size ?? 6;
    return <div key={b.key} data-key={b.key} className={`block${editing ? ' editing' : ''}`} style={resizable ? { gridColumn: `span ${size}` } : undefined}
      onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {editing && <div className="handle">
        <button className="grip" aria-label="Arrastar (setas movem)" onPointerDown={e => { drag.current = b.key; e.currentTarget.parentElement!.setPointerCapture(e.pointerId); }}
          onKeyDown={e => {
            const d = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : 0;
            if (d) { e.preventDefault(); save(moveKey(keys, b.key, i + d)); }
          }}>⠿</button>
        {resizable && <button aria-label="Mudar largura" onClick={() => update({ s: { ...layout.s, [b.key]: size === 6 ? 3 : size === 3 ? 2 : 6 } })}>{size === 6 ? '1/1' : size === 3 ? '1/2' : '1/3'}</button>}
        {b.unpin && <button aria-label="Desafixar" onClick={b.unpin}>✕</button>}
      </div>}
      <div className="content" inert={editing}>{b.node}</div>
    </div>;
  })}</div>;
}


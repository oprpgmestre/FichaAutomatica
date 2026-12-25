/** Blocos que o usuário arrasta livremente em 2D e redimensiona (modo "Organizar"). */
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { usePrefs } from './prefs';
import { settle, type Pos } from './settle';

export interface Block { key: string; node: ReactNode; size?: 2 | 3 | 6; col?: 0 | 1; unpin?: () => void }
/** o: ordem no fluxo padrão; s: larguras; x: fixados; p: posições livres [x, y em px, largura] por tela larga (w) ou estreita (n) */
interface Layout { o?: string[]; s?: Record<string, number>; x?: string[]; p?: { w?: Record<string, Pos>; n?: Record<string, Pos> } }
const GAP = 8, STEP = 16;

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

export function Blocks({ screen, items, className = 'blocks', resizable = true }: { screen: string; items: Block[]; className?: string; resizable?: boolean }) {
  const { layout, editing, update } = useLayout(screen);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [drag, setDrag] = useState<{ key: string; x0: number; y0: number; x: number; y: number }>();
  const mode = width && width < 600 ? 'n' : 'w';
  const saved = layout.p?.[mode] ?? {};
  const sorted = sortBy(items, layout.o);
  const free = width > 0 && sorted.some(b => saved[b.key]);
  const blocks = () => [...box.current!.querySelectorAll<HTMLElement>('[data-key]')];

  // mede a largura e as alturas: blocos que crescem empurram os de baixo
  const measure = () => {
    if (!box.current) return;
    setWidth(box.current.clientWidth);
    const next = Object.fromEntries(blocks().map(el => [el.dataset.key!, el.offsetHeight]));
    setHeights(old => Object.keys(next).length === Object.keys(old).length && Object.entries(next).every(([k, h]) => old[k] === h) ? old : next);
  };
  useLayoutEffect(measure);
  useEffect(() => {
    const seen = new ResizeObserver(measure);
    [box.current!, ...blocks()].forEach(el => seen.observe(el));
    return () => seen.disconnect();
  }, [items.map(i => i.key).join(), free]);

  const sizeOf = (b: Block) => layout.s?.[b.key] ?? b.size ?? 6;
  let shown: Record<string, Pos> = {};
  if (free) {
    let bottom = Math.max(0, ...sorted.map(b => saved[b.key] ? saved[b.key][1] + (heights[b.key] ?? 0) + GAP : 0));
    const list = sorted.map(b => {
      let p = saved[b.key];
      if (!p) { p = [0, bottom, resizable ? sizeOf(b) / 6 : 1]; bottom += (heights[b.key] ?? 0) + GAP; }   // bloco novo vai para o fim
      return { key: b.key, pos: p, h: heights[b.key] ?? 0 };
    });
    shown = settle(list, width, GAP);
  }

  /** fotografa o que está na tela, move um bloco (dx, dy em px) e grava; ele fica onde caiu e os outros abrem espaço */
  const place = (key: string, dx: number, dy: number) => {
    const area = box.current!.getBoundingClientRect(), w = area.width;
    const list = blocks().map(el => {
      const k = el.dataset.key!, r = el.getBoundingClientRect();
      let pos: Pos = free && shown[k] ? shown[k] : [(r.left - area.left) / w, r.top - area.top, r.width / w];
      if (k === key) {
        let x = pos[0] * w + dx;
        const max = w - pos[2] * w;
        x = x < 16 ? 0 : x > max - 16 ? max : Math.round(x / GAP) * GAP;   // encosta nas bordas
        pos = [Math.max(0, x) / w, Math.max(0, Math.round((pos[1] + dy) / GAP) * GAP), pos[2]];
      }
      return { key: k, pos, h: el.offsetHeight };
    });
    update({ p: { ...layout.p, [mode]: { ...saved, ...settle(list, w, GAP, key) } } });
  };
  const resize = (b: Block) => {
    const size = sizeOf(b) === 6 ? 3 : sizeOf(b) === 3 ? 2 : 6;
    const p = shown[b.key];
    update({ s: { ...layout.s, [b.key]: size }, ...(free && p ? { p: { ...layout.p, [mode]: { ...saved, [b.key]: [Math.min(p[0], 1 - size / 6), p[1], size / 6] as Pos } } } : {}) });
  };

  const down = (key: string) => (e: PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ key, x0: e.clientX + scrollX, y0: e.clientY + scrollY, x: e.clientX, y: e.clientY });
  };
  const move = (e: PointerEvent) => drag && setDrag({ ...drag, x: e.clientX, y: e.clientY });
  const up = () => {
    if (!drag) return;
    const dx = drag.x + scrollX - drag.x0, dy = drag.y + scrollY - drag.y0;
    setDrag(undefined);
    if (Math.hypot(dx, dy) > 4) place(drag.key, dx, dy);
  };
  // rola a página quando o bloco chega perto da borda
  const pointer = useRef(0);
  pointer.current = drag?.y ?? 0;
  useEffect(() => {
    if (!drag?.key) return;
    let frame = requestAnimationFrame(function step() {
      const dy = pointer.current < 60 ? -12 : pointer.current > innerHeight - 60 ? 12 : 0, before = scrollY;
      if (dy) scrollBy(0, dy);
      if (scrollY !== before) setDrag(d => d && { ...d });
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [drag?.key]);

  const render = (b: Block) => {
    const size = sizeOf(b), p = shown[b.key], dragged = drag?.key === b.key;
    return <div key={b.key} data-key={b.key} className={`block${editing ? ' editing' : ''}${dragged ? ' dragging' : ''}`} style={{
      ...(p ? { position: 'absolute', left: `${p[0] * 100}%`, top: p[1], width: `${p[2] * 100}%` } : resizable ? { gridColumn: `span ${size}` } : {}),
      ...(dragged ? { transform: `translate(${drag.x + scrollX - drag.x0}px,${drag.y + scrollY - drag.y0}px)` } : {})
    }}>
      {editing && <div className="handle">
        <button className="grip" aria-label="Arrastar (setas movem)" onPointerDown={down(b.key)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(undefined)}
          onKeyDown={e => {
            const d = ({ ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as Record<string, number[]>)[e.key];
            if (d) { e.preventDefault(); place(b.key, d[0] * STEP * 2, d[1] * STEP); }
          }}>⠿</button>
        {resizable && <button aria-label="Mudar largura" onClick={() => resize(b)}>{size === 6 ? '1/1' : size === 3 ? '1/2' : '1/3'}</button>}
        {b.unpin && <button aria-label="Desafixar" onClick={b.unpin}>✕</button>}
      </div>}
      <div className="content" inert={editing}>{b.node}</div>
    </div>;
  };

  const columns = !free && sorted.some(b => b.col !== undefined);
  const tall = free ? Math.max(0, ...sorted.map(b => (shown[b.key]?.[1] ?? 0) + (heights[b.key] ?? 0))) : undefined;
  return <>
    {editing && free && <button className="wide" onClick={() => update({ p: { ...layout.p, [mode]: undefined }, o: [] })}>↺ Posições padrão</button>}
    <div ref={box} className={free ? 'free' : columns ? 'bento' : className} style={free ? { height: tall } : undefined}>
      {columns ? [0, 1].map(c => <div className="blocks" key={c}>{sorted.filter(b => (b.col ?? 1) === c).map(render)}</div>) : sorted.map(render)}
    </div>
  </>;
}

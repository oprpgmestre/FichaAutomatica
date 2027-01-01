import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { appRows, enqueue, saveAppRows } from '../google/sheets';
import { num, str, type Ficha, type Item } from './model';
import { arrange, boxAt, COLS, fits, sizeFor, vacate, type Box } from './grade';

export const SLOTS = [['Mão esquerda', 'I25'], ['Mão direita', 'L25'], ['Corpo', 'I30']] as const;
const DETAIL: Record<string, [string, string, string]> = { I25: ['I26', 'I28', 'K28'], L25: ['L26', 'L28', 'N28'] };
const TAB = 'App_Grade', HEADER = ['nome', 'x', 'y', 'w', 'h'];

/** x/y: ponteiro na janela; x0/y0: início na página (a rolagem não descola o item); gx/gy: onde pegou */
interface Drag { name: string; from: string; x: number; y: number; x0: number; y0: number; gx: number; gy: number; moved: boolean }
interface Props { id: string; f: Ficha; set: (ref: string, next: string) => void; stale: (cell: string) => boolean; match: (i: Item) => boolean; onOpen: (i: Item) => void; fotos: Record<string, string>; enviando: string }

/** Foto do item; sem foto, o espaço continua visível. */
export const Foto = ({ url, busy }: { url?: string; busy: boolean }) => <span className={`foto${url ? '' : ' vazia'}${busy ? ' busy' : ''}`}>
  {url ? <img src={url} alt="" draggable={false} referrerPolicy="no-referrer" /> : '📷'}</span>;

export function Grade({ id, f, set, stale, match, onOpen, fotos, enviando }: Props) {
  const [saved, setSaved] = useState<Record<string, Box>>();
  const [drag, setDrag] = useState<Drag>();
  const last = useRef(0);

  // rola a página quando o item arrastado chega perto da borda
  useEffect(() => {
    if (!drag?.moved) return;
    let frame = requestAnimationFrame(function step() {
      const top = (document.querySelector('.ficha header.top')?.getBoundingClientRect().bottom ?? 0) + 24;
      const dy = last.current < top ? -10 : last.current > innerHeight - 48 ? 10 : 0;
      const before = scrollY;
      if (dy) scrollBy(0, dy);
      if (scrollY !== before) setDrag(d => d && { ...d });
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [drag?.moved]);

  useEffect(() => {
    let live = true;
    // na fila: só lê depois das gravações pendentes
    enqueue(() => appRows(id, TAB)).then(rows => live && setSaved(Object.fromEntries(
      rows.filter(r => str(r[0])).map(r => [str(r[0]), { x: num(r[1]), y: num(r[2]), w: num(r[3]), h: num(r[4]) }]))))
      .catch(() => live && setSaved(s => s ?? {}));
    return () => { live = false; };
  }, [id, f.cards]);

  if (!saved) return <p>Carregando inventário…</p>;
  const equipped = SLOTS.map(([, cell]) => str(f.at(`Ficha!${cell}`)));
  // equipado continua no inventário, só ganha a marca
  const boxes = arrange(f.items.map(i => ({ key: i.name, peso: num(i.peso) })), saved);

  const place = (name: string, box: Box) => {
    setSaved({ ...boxes, [name]: box });
    const all = { ...boxes, [name]: box };
    void saveAppRows(id, TAB, HEADER, old => {
      const keep = old.filter(r => str(r[0]) && !(str(r[0]) in all));
      return [...keep, ...Object.entries(all).map(([n, b]) => [n, b.x, b.y, b.w, b.h])];
    }).catch(() => setSaved(saved));
  };
  const others = (name: string) => Object.entries(boxes).filter(([n]) => n !== name).map(([, b]) => b);

  /** equipa, troca de mão ou desequipa: a tela muda na hora, a planilha recebe em seguida */
  const equip = (name: string, from: string, to: string) => {
    if (from === to) return;
    if (from) set(`Ficha!${from}`, '');
    if (!to) return;
    const rest = SLOTS.map(([, cell], n) => cell === from ? '' : equipped[n]);
    vacate(rest, name, num(f.items.find(i => i.name === name)?.qtd), SLOTS.findIndex(([, cell]) => cell === to))
      .forEach(n => set(`Ficha!${SLOTS[n][1]}`, ''));
    set(`Ficha!${to}`, name);
  };

  /** onde o item cairia agora: a prévia e o soltar usam a mesma conta */
  const target = (d: Drag): { slot?: string; box?: Box; ok?: boolean } => {
    const inside = (el: Element) => { const r = el.getBoundingClientRect(); return d.x >= r.left && d.x <= r.right && d.y >= r.top && d.y <= r.bottom; };
    const slot = [...document.querySelectorAll<HTMLElement>('[data-slot]')].find(inside)?.dataset.slot;
    if (slot) return { slot };
    const grid = document.querySelector('.grid');
    if (!grid || !inside(grid)) return {};
    const kept = saved[d.name]?.w ? saved[d.name] : sizeFor(num(f.items.find(i => i.name === d.name)?.peso));
    const size = boxes[d.name] ?? kept;
    const box = boxAt(d.x, d.y, grid.getBoundingClientRect(), size, d.from ? undefined : { x: d.gx, y: d.gy });
    return { box, ok: fits(box, others(d.name)) };
  };
  const over = drag?.moved ? target(drag) : {};
  const rows = Math.max(4, ...[...Object.values(boxes), ...(over.box ? [over.box] : [])].map(b => b.y + b.h)) + 2;   // sempre sobra espaço: o limite é o peso

  const down = (name: string, from: string) => (e: PointerEvent<HTMLElement>) => {
    if (e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    last.current = e.clientY;
    setDrag({ name, from, x: e.clientX, y: e.clientY, x0: e.clientX + scrollX, y0: e.clientY + scrollY, gx: e.clientX - r.left, gy: e.clientY - r.top, moved: false });
  };
  const move = (e: PointerEvent) => {
    last.current = e.clientY;
    if (drag) setDrag({ ...drag, x: e.clientX, y: e.clientY, moved: drag.moved || Math.hypot(e.clientX + scrollX - drag.x0, e.clientY + scrollY - drag.y0) > 8 });
  };
  const up = (e: PointerEvent<HTMLElement>) => {
    if (!drag) return;
    setDrag(undefined);
    if (!drag.moved) { const item = f.items.find(i => i.name === drag.name); if (item) onOpen(item); return; }
    const { slot, box, ok } = target({ ...drag, x: e.clientX, y: e.clientY });
    if (slot) return equip(drag.name, drag.from, slot);
    if (!box) return;
    if (drag.from) equip(drag.name, drag.from, '');   // soltar na grade desequipa
    if (ok) place(drag.name, box);   // lugar ocupado: fica onde estava
  };
  const resize = (name: string, next: Box) => {
    const x = Math.min(next.x, COLS - next.w);
    if (fits({ ...next, x }, others(name))) place(name, { ...next, x });
  };
  const handlers = (name: string, from: string) => ({
    onPointerDown: down(name, from), onPointerMove: move, onPointerUp: up, onPointerCancel: () => setDrag(undefined),
    onKeyDown: (e: { key: string }) => { const i = f.items.find(x => x.name === name); if (i && (e.key === 'Enter' || e.key === ' ')) onOpen(i); },
    style: drag?.name === name && drag.from === from && drag.moved
      ? { transform: `translate(${drag.x + scrollX - drag.x0}px,${drag.y + scrollY - drag.y0}px)`, zIndex: 5, opacity: .65 } : undefined
  });

  return <>
    <div className="slots">{SLOTS.map(([label, cell], n) => {
      const d = DETAIL[cell];
      const state = over.slot === cell ? ' over' : drag?.moved ? ' ready' : '';
      return <div className={`slot${state}`} data-slot={cell} key={cell}>
        <small>{label}</small>
        {equipped[n] ? <button key={equipped[n]} className="tile" {...handlers(equipped[n], cell)}><Foto url={fotos[equipped[n]]} busy={enviando === equipped[n]} />{equipped[n]}</button> : <span className="chip">{over.slot === cell ? 'solte aqui' : 'arraste aqui'}</span>}
        {equipped[n] && d && (stale(cell) ? <small>Dano <b>…</b></small>
          : <small>Dano <b>{String(f.at(`Ficha!${d[0]}`)) || '—'}</b><br />base {String(f.at(`Ficha!${d[1]}`)) || '—'} · nv {String(f.at(`Ficha!${d[2]}`)) || '—'}</small>)}
      </div>;
    })}</div>
    {str(f.at('Ficha!I31')) && <p className="pre chip">{str(f.at('Ficha!I31'))}</p>}
    <div className="grid" style={{ gridTemplateRows: `repeat(${rows}, var(--cell))` }}>
      {over.box && <div className={over.ok ? 'snap' : 'snap no'} aria-hidden style={{ gridArea: `${over.box.y + 1} / ${over.box.x + 1} / span ${over.box.h} / span ${over.box.w}` }} />}
      {f.items.map(i => {
        const b = boxes[i.name], h = handlers(i.name, ''), worn = equipped.includes(i.name);
        return <div key={i.row} className={`cellitem${match(i) ? '' : ' dim'}${worn ? ' worn' : ''}`} style={{ gridArea: `${b.y + 1} / ${b.x + 1} / span ${b.h} / span ${b.w}`, ...h.style }}
          role="button" tabIndex={0} aria-label={worn ? `${i.name} (equipado)` : i.name} onPointerDown={h.onPointerDown} onPointerMove={h.onPointerMove} onPointerUp={h.onPointerUp}
          onPointerCancel={h.onPointerCancel} onKeyDown={h.onKeyDown}>
          {worn && <em className="badge">Equipado</em>}<Foto url={fotos[i.name]} busy={enviando === i.name} /><b>{i.name}</b><small>{num(i.qtd) > 1 ? `×${i.qtd} · ` : ''}{num(i.peso)} kg</small>
          <button className="size" aria-label={`Mudar tamanho de ${i.name}`} onPointerDown={e => e.stopPropagation()}
            onClick={() => resize(i.name, { ...b, ...nextSize(b) })}>⤡</button>
        </div>;
      })}
    </div>
    <p className="chip">Arraste para organizar ou equipar · toque para abrir · ⤡ muda o tamanho.</p>
  </>;
}

const SIZES = [[1, 1], [2, 1], [1, 2], [2, 2], [3, 1], [1, 3], [3, 2]];
const nextSize = (b: Box) => {
  const [w, h] = SIZES[(SIZES.findIndex(([w, h]) => w === b.w && h === b.h) + 1) % SIZES.length];
  return { w, h };
};

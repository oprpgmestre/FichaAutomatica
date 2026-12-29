import { lazy, Suspense, useMemo, useState, type FormEvent } from 'react';
import * as sync from '../sync';
import { Field, Modal, Skel } from '../ui';
import { Grade, SLOTS } from './Grade';
import { vacate } from './grade';
import { addAbility, addAllNoChoice, createItem, deleteCard, grant, moveToTop, planAll, useAbility, abilityKey, evaluate, noChoice, resumo, ITEM_CELLS, str, type NewItem } from './model';
import type { Ctx } from './FichaView';

const LABEL = { name: 'Nome', desc: 'Descrição', efeito: 'Efeito', especial: 'Especial', qtd: 'Quantidade', dano: 'Dano', nivel: 'Nível', peso: 'Peso (kg)' } as const;
const Mapa = lazy(() => import('./Arvores').then(m => ({ default: m.Mapa })));
const has = (q: string, ...t: string[]) => t.join(' ').toLowerCase().includes(q.toLowerCase());

export function Habilidades({ id, f, run, db, busy, status }: Ctx) {
  const e = useMemo(() => evaluate(f, db), [f.cards, db]);
  const free = useMemo(() => noChoice(e).length, [e]);
  return <>
    <p className="chip">{resumo(e)}</p>
    <Suspense fallback={<Skel h={420} />}><Mapa f={f} db={db} busy={busy} status={status} add={key => run(() => addAbility(id, key), d => grant(d, e.items.filter((i: any) => abilityKey(i) === key)))} own={(a, close) => <div className="bar">
      <button className="primary" disabled={busy} onClick={() => run(() => useAbility(id, f, a))}>Usar</button>
      <button disabled={busy} onClick={() => run(() => moveToTop(id, 'hab', a.row, a.name))}>Levar ao topo</button>
      <button className="danger" disabled={busy} onClick={() => { if (confirm(`Apagar a habilidade "${a.name}"?`)) { close(); run(() => deleteCard(id, 'hab', a.row, a.name)); } }}>Apagar</button>
    </div>} /></Suspense>
    {free > 0 && <button className="wide" disabled={busy} onClick={() => run(() => addAllNoChoice(id), d => grant(d, planAll(f, db)))}>{busy ? 'Gravando…' : `Pegar todas sem escolha (${free})`}</button>}
  </>;
}

const EMPTY: NewItem = { name: '', desc: '', efeito: '', especial: '', qtd: 1, dano: '', nivel: 0, peso: '' };

export function Inventario({ id, f, set, run }: Ctx) {
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<number>();
  const create = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.currentTarget)) as unknown as NewItem;
    const n = (v: unknown, pad: number) => v === '' || isNaN(Number(v)) ? pad : Math.max(0, Number(v));
    run(() => createItem(id, { ...d, qtd: n(d.qtd, 1), nivel: n(d.nivel, 0) }));
    setAdding(false);
  };
  const item = f.items.find(i => i.row === open);
  const equip = (cell: string, on: boolean) => {
    if (!item) return;
    if (on) return set(`Ficha!${cell}`, '');
    const equipped = SLOTS.map(([, c]) => str(f.at(`Ficha!${c}`)));
    vacate(equipped, item.name, Number(item.qtd) || 1, SLOTS.findIndex(([, c]) => c === cell)).forEach(n => set(`Ficha!${SLOTS[n][1]}`, ''));
    set(`Ficha!${cell}`, item.name);
  };
  const [, used, max] = /([\d.,]+)\s*\/\s*([\d.,]+)/.exec(String(f.at('Ficha!O43')))?.map(x => Number(x.replace(',', '.'))) ?? [];
  return <>
    <div className="bar"><span className="grow">Peso: <b>{String(f.at('Ficha!O43'))}</b></span>
      <button className="primary" onClick={() => setAdding(true)}>＋ Novo item</button></div>
    {max > 0 && <div className="meter"><i style={{ width: `${Math.min(100, used / max * 100)}%`, background: used > max ? 'var(--red)' : undefined }} /></div>}
    <Field label="Dinheiro" type="number" value={f.at('Ficha!U43')} onSave={v => set('Ficha!U43', Number(v))} />
    {adding && <Modal title="Novo item" onClose={() => setAdding(false)}><form onSubmit={create}>
      {ITEM_CELLS.map(([k]) => <label className="field" key={k}><span>{LABEL[k]}</span><input name={k} required={k === 'name'} defaultValue={String(EMPTY[k])} /></label>)}
      <div className="bar">
        <button type="button" className="grow" onClick={() => setAdding(false)}>Cancelar</button>
        <button className="primary grow">Criar item</button>
      </div>
    </form></Modal>}
    <input className="wide" type="search" placeholder="Pesquisar item" value={q} onChange={e => setQ(e.target.value)} />
    <Grade id={id} f={f} set={set} stale={cell => sync.peek(id, `Ficha!${cell}`) !== undefined} match={i => has(q, i.name, str(i.desc))} onOpen={i => setOpen(i.row)} />
    {item && <Modal title={item.name} onClose={() => setOpen(undefined)}>
      <div className="bar">{SLOTS.map(([label, cell]) => {
        const on = str(f.at(`Ficha!${cell}`)) === item.name;
        return <button key={cell} className="grow" aria-pressed={on} onClick={() => equip(cell, on)}>{label}</button>;
      })}</div>
      {ITEM_CELLS.filter(([k]) => k !== 'name').map(([k, off, col]) => <Field key={k} label={LABEL[k]} area={off === 2} value={item[k]}
        onSave={v => set(`Ficha!${col}${item.row + off}`, (k === 'qtd' || k === 'nivel' || k === 'peso') && v !== '' && !isNaN(Number(v)) ? Number(v) : v)} />)}
      <div className="bar">
        <button onClick={() => { setOpen(undefined); run(() => moveToTop(id, 'item', item.row, item.name)); }}>Levar ao topo</button>
        <button className="danger" onClick={() => { if (confirm(`Apagar o item "${item.name}"?`)) { setOpen(undefined); run(() => deleteCard(id, 'item', item.row, item.name)); } }}>Apagar</button>
      </div>
    </Modal>}
  </>;
}

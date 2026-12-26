import { useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { Background, Handle, Position, ReactFlow, type Edge, type Node, type NodeProps, type ReactFlowInstance } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Modal } from '../ui';
import { abilityKey, evaluate, noChoice, type Ability, type Db, type Ficha } from './model';
import { HUB, layout, NODE, withOwnCards, type Placed } from './arvoreLayout';

const cost = (i: any) => [i.acao, i.custo].filter((x: unknown) => x && x !== '-').join(' · ');
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

type Data = Placed & { found: boolean; show: (it: any, el: Element) => void; hide: () => void };

function Skill({ data }: NodeProps<Node<Data>>) {
  const { it, found, show, hide } = data, timer = useRef(0);
  const stop = () => { clearTimeout(timer.current); hide(); };
  return <div className={`node ${it.status}${found ? ' found' : ''}`}
    onPointerEnter={ev => ev.pointerType === 'mouse' && show(it, ev.currentTarget)}
    onPointerDown={ev => { const el = ev.currentTarget; if (ev.pointerType !== 'mouse') timer.current = window.setTimeout(() => show(it, el), 450); }}
    onPointerMove={ev => ev.pointerType !== 'mouse' && clearTimeout(timer.current)}
    onPointerUp={() => clearTimeout(timer.current)} onPointerCancel={stop} onPointerLeave={stop} onContextMenu={ev => ev.preventDefault()}>
    <Handle type="target" position={Position.Left} isConnectable={false} />
    <span>{it.status === 'possuida' ? '✓ ' : ''}{it.nome}</span>
    <Handle type="source" position={Position.Right} isConnectable={false} />
  </div>;
}
function Title({ data }: NodeProps<Node<Data>>) {
  return <div className="flow-title">
    <Handle type="target" position={Position.Left} isConnectable={false} />
    {data.text}
    <Handle type="source" position={Position.Right} isConnectable={false} />
  </div>;
}
function Root() {
  return <div className="flow-root"><Handle type="source" position={Position.Right} isConnectable={false} /></div>;
}
const TYPES = { skill: Skill, title: Title, root: Root };

export const resumo = (e: ReturnType<typeof evaluate>) => `Nível ${String(e.ctx.nivel)}${e.ctx.fruta ? ` · ${e.ctx.pontosSobra} pt de Akuma` : ''}`;

type Status = { error: string; note: string };
/** `own`: ações sobre um cartão que o personagem já tem (usar, levar ao topo, apagar). */
interface MapProps { f: Ficha; db: Db; busy: boolean; status: Status; add?: (key: string) => void; own?: (card: Ability, close: () => void) => ReactNode }

/** Canvas com busca; usado direto na aba Habilidades e no pop-up da Mesa. */
export function Mapa({ f, db, busy, status, add, own }: MapProps) {
  const e = useMemo(() => evaluate(f, db), [f.cards, db]);
  const [old, setOld] = useState(false), [crew, setCrew] = useState(false);
  const [q, setQ] = useState(''), [found, setFound] = useState('');
  const [active, setActive] = useState(0), [shut, setShut] = useState(false);   // sugestão marcada; lista fechada com Esc
  const [sel, setSel] = useState('');
  const [tip, setTip] = useState<{ it: any; style: CSSProperties }>();
  const flow = useRef<ReactFlowInstance<Node<Data>, Edge>>(null);
  const items = useMemo(() => withOwnCards(e.items, f.abilities), [e, f.abilities]);
  const map = useMemo(() => layout(items, e.res.cotas, old, crew), [items, e, old, crew]);

  const show = (it: any, el: Element) => {
    const r = el.getBoundingClientRect(), w = Math.min(300, innerWidth - 16);
    const left = Math.max(8, Math.min(r.left, innerWidth - w - 8));
    setTip({ it, style: { width: w, left, ...(r.top > innerHeight / 2 ? { bottom: innerHeight - r.top + 6 } : { top: r.bottom + 6 }) } });
  };
  const hide = () => setTip(undefined);
  const nodes: Node<Data>[] = map.nodes.map(n => ({
    id: n.id, type: n.kind, position: { x: n.x, y: n.y }, data: { ...n, found: n.id === found, show, hide },
    width: n.kind === 'skill' ? NODE.w : n.kind === 'title' ? HUB.w : 1, height: n.kind === 'skill' ? NODE.h : n.kind === 'title' ? HUB.h : 1
  }));
  const owned = new Set(map.nodes.filter(n => n.it?.status === 'possuida').map(n => n.id));
  const edges: Edge[] = map.links.map(l => ({ id: `${l.source}>${l.target}`, ...l, type: 'straight', className: l.dashed ? 'dashed' : owned.has(l.source) ? 'on' : '' }));

  // busca no nome, no efeito e na origem; nome vem primeiro
  const term = norm(q.trim());
  const hits = term ? map.nodes.filter(n => n.kind === 'skill' && norm(`${n.text} ${n.it.efeito} ${n.it.origemTexto}`).includes(term))
    .sort((a, b) => Number(norm(b.text).includes(term)) - Number(norm(a.text).includes(term))).slice(0, 6) : [];
  const open = !!term && !shut;
  const keys = (ev: KeyboardEvent<HTMLInputElement>) => {
    const step = ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowUp' ? -1 : 0;
    if (step) {
      ev.preventDefault();
      if (!open) return setShut(false);
      if (hits.length) setActive((active + step + hits.length) % hits.length);
    } else if (ev.key === 'Escape' && open) {
      ev.preventDefault(); ev.stopPropagation();   // fecha só a lista, não o pop-up da Mesa
      setShut(true);
    }
  };
  const focus = (n: Placed) => {
    setFound(n.id); setQ('');
    (document.activeElement as HTMLElement | null)?.blur();
    flow.current?.setCenter(n.x + NODE.w / 2, n.y + NODE.h / 2, { zoom: 1.1, duration: 500 });
  };

  const picked = map.nodes.find(n => n.id === sel)?.it;
  const card = picked?.status === 'possuida' ? f.abilities.find(a => picked.row ? a.row === picked.row : `${a.name}|${a.origin}` === abilityKey(picked)) : undefined;
  return <>
    <div className="canvas">
      <form className="find" onSubmit={ev => { ev.preventDefault(); if (open && hits[active]) focus(hits[active]); }}>
        <div><input type="search" placeholder="Buscar habilidade" aria-label="Buscar habilidade" value={q} onKeyDown={keys}
          role="combobox" aria-expanded={open} aria-controls="sugestoes" aria-autocomplete="list" aria-activedescendant={open && hits[active] ? `sugestao-${active}` : undefined}
          onChange={ev => { setQ(ev.target.value); setActive(0); setShut(false); }} />
          <button type="button" aria-pressed={old} onClick={() => setOld(!old)}>Mostrar antigas</button>
          <button type="button" aria-pressed={crew} onClick={() => setCrew(!crew)}>Todos os laços</button></div>
        {open && <ul id="sugestoes" role="listbox">{hits.map((n, i) => <li key={n.id} role="presentation"><button type="button" role="option" tabIndex={-1} id={`sugestao-${i}`}
          aria-selected={i === active} onPointerMove={() => setActive(i)} onClick={() => focus(n)}>{n.text} <small>{n.it.tipo}</small></button></li>)}
          {!hits.length && <li className="chip">Nada no mapa com esse nome.</li>}</ul>}
      </form>
      {!map.nodes.length && <p className="empty chip">{e.items.some((i: any) => i.status !== 'fora')
        ? 'Nada para mostrar agora.' : 'Nenhuma habilidade disponível. Defina classe, raça e profissão em Evolução ▸ Escolhas.'}</p>}
      <ReactFlow nodes={nodes} edges={edges} nodeTypes={TYPES} forceColorMode="dark" onInit={i => { flow.current = i; }} fitView fitViewOptions={{ minZoom: .35, maxZoom: 1 }}
        minZoom={.1} maxZoom={2}
        nodesDraggable={false} nodesConnectable={false} nodesFocusable edgesFocusable={false}
        onNodeClick={(_, n) => { if (n.data.it) { hide(); setSel(n.id); } }} onMoveStart={hide}>
        <Background gap={24} />
      </ReactFlow>
    </div>
    {tip && <div className="tip" style={tip.style} role="tooltip">
      <b>{tip.it.nome}</b> <span className="chip">{cost(tip.it)}</span>
      <p className="pre">{String(tip.it.efeito)}</p>
      {tip.it.motivo && <p className="warn">{tip.it.motivo}</p>}
    </div>}
    {picked && <Modal title={picked.nome} onClose={() => setSel('')}>
      <p className="chips">{[picked.acao, picked.custo, picked.nivel != null && picked.tipo !== 'Haki' ? `Nível ${picked.nivel}` : '', picked.pre ? `Requer ${picked.pre}` : '', picked.origemTexto]
        .filter(x => x && x !== '-').map(x => <span className="pill" key={String(x)}>{String(x)}</span>)}</p>
      <p className="pre">{String(picked.efeito)}</p>
      {picked.extra && picked.extra !== '-' && <p className="pre chip">{String(picked.extra)}</p>}
      {picked.motivo && <p className="warn">{picked.motivo}</p>}
      {status.error && <p className="error" role="alert">{status.error}</p>}
      {status.note && <p className="note" role="status">{status.note}</p>}
      {card?.row && own ? own(card, () => setSel('')) : add && <button className="primary wide" disabled={busy || picked.status !== 'disponivel'} onClick={() => { setSel(''); add(abilityKey(picked)); }}>
        {picked.status === 'possuida' ? 'Já escolhida' : busy ? 'Gravando…' : 'Escolher'}</button>}
    </Modal>}
  </>;
}

interface Props extends MapProps { close: () => void; addAll?: () => void }

export function Arvores({ close, addAll, ...map }: Props) {
  const { f, db, busy, status } = map;
  const e = evaluate(f, db), free = addAll ? noChoice(e).length : 0;
  return <Modal title={`Habilidades · ${resumo(e)}`} wide onClose={close}>
    {addAll && <button className="primary" disabled={busy || !free} onClick={addAll}>{busy ? 'Gravando…' : free ? `Pegar todas sem escolha (${free})` : 'Nada sem escolha'}</button>}
    {status.error && <p className="error" role="alert">{status.error}</p>}
    {status.note && <p className="note" role="status">{status.note}</p>}
    {e.res.pendencia && <p className="warn">{e.res.pendencia}</p>}
    <Mapa {...map} />
  </Modal>;
}

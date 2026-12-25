import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { Background, Handle, Position, ReactFlow, type Edge, type Node, type NodeProps, type ReactFlowInstance } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Modal } from '../ui';
import { abilityKey, evaluate, noChoice, type Db, type Ficha } from './model';
import { layout, NODE, type Placed } from './arvoreLayout';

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
    <span>{it.status === 'possuida' ? '✓ ' : it.status === 'bloqueada' ? '🔒 ' : ''}{it.nome}</span>
    <Handle type="source" position={Position.Right} isConnectable={false} />
  </div>;
}
function Text({ data }: NodeProps<Node<Data>>) {
  return <div className={data.kind === 'title' ? 'flow-title' : 'flow-label'}>
    <Handle type="target" position={Position.Left} isConnectable={false} />
    {data.text}
    <Handle type="source" position={Position.Right} isConnectable={false} />
  </div>;
}
const TYPES = { skill: Skill, title: Text, label: Text };

export const resumo = (e: ReturnType<typeof evaluate>) => `Nível ${String(e.ctx.nivel)}${e.ctx.fruta ? ` · ${e.ctx.pontosSobra} pt de Akuma` : ''}`;

type Status = { error: string; note: string };
interface MapProps { f: Ficha; db: Db; busy: boolean; status: Status; add?: (key: string) => void }

/** Canvas com busca; usado direto na aba Habilidades e no pop-up da Mesa. */
export function Mapa({ f, db, busy, status, add }: MapProps) {
  const e = useMemo(() => evaluate(f, db), [f.cards, db]);
  const [old, setOld] = useState(false), [crew, setCrew] = useState(false);
  const [q, setQ] = useState(''), [found, setFound] = useState('');
  const [sel, setSel] = useState('');
  const [tip, setTip] = useState<{ it: any; style: CSSProperties }>();
  const flow = useRef<ReactFlowInstance<Node<Data>, Edge>>(null);
  const map = useMemo(() => layout(e.items, e.res.cotas, old, crew), [e, old, crew]);

  const show = (it: any, el: Element) => {
    const r = el.getBoundingClientRect(), w = Math.min(300, innerWidth - 16);
    const left = Math.max(8, Math.min(r.left, innerWidth - w - 8));
    setTip({ it, style: { width: w, left, ...(r.top > innerHeight / 2 ? { bottom: innerHeight - r.top + 6 } : { top: r.bottom + 6 }) } });
  };
  const hide = () => setTip(undefined);
  const nodes: Node<Data>[] = map.nodes.map(n => ({
    id: n.id, type: n.kind, position: { x: n.x, y: n.y }, data: { ...n, found: n.id === found, show, hide },
    ...(n.kind === 'skill' ? { width: NODE.w, height: NODE.h } : {})
  }));
  const owned = new Set(map.nodes.filter(n => n.it?.status === 'possuida').map(n => n.id));
  const edges: Edge[] = map.links.map(l => ({ id: `${l.source}>${l.target}`, ...l, className: l.dashed ? 'dashed' : owned.has(l.source) ? 'on' : '' }));

  const hits = q.trim() ? map.nodes.filter(n => n.kind === 'skill' && norm(n.text).includes(norm(q.trim()))).slice(0, 6) : [];
  const focus = (n: Placed) => {
    setFound(n.id); setQ('');
    (document.activeElement as HTMLElement | null)?.blur();
    flow.current?.setCenter(n.x + NODE.w / 2, n.y + NODE.h / 2, { zoom: 1.1, duration: 500 });
  };

  const picked = e.items.find((i: any) => abilityKey(i) === sel);
  return <>
    <div className="canvas">
      <form className="find" onSubmit={ev => { ev.preventDefault(); if (hits[0]) focus(hits[0]); }}>
        <div><input type="search" placeholder="Buscar habilidade" aria-label="Buscar habilidade" value={q} onChange={ev => setQ(ev.target.value)} />
          <button type="button" aria-pressed={old} onClick={() => setOld(!old)}>Mostrar antigas</button>
          <button type="button" aria-pressed={crew} onClick={() => setCrew(!crew)}>Todos os laços</button></div>
        {q.trim() && <ul>{hits.map(n => <li key={n.id}><button type="button" onClick={() => focus(n)}>{n.text} <small>{n.it.tipo}</small></button></li>)}
          {!hits.length && <li className="chip">Nada no mapa com esse nome.</li>}</ul>}
      </form>
      {!map.nodes.length && <p className="empty chip">{e.items.some((i: any) => i.status !== 'fora')
        ? 'Nada para pegar agora.' : 'Nenhuma habilidade disponível. Defina classe, raça e profissão em Evolução ▸ Escolhas.'}</p>}
      <ReactFlow nodes={nodes} edges={edges} nodeTypes={TYPES} forceColorMode="dark" onInit={i => { flow.current = i; }}
        defaultViewport={{ x: 16, y: innerWidth < 600 ? 124 : 76, zoom: innerWidth < 600 ? .75 : 1 }} minZoom={.15} maxZoom={2}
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
      {add && <button className="primary wide" disabled={busy || picked.status !== 'disponivel'} onClick={() => add(abilityKey(picked))}>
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

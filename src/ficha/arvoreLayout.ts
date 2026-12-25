/** Posições e arestas do canvas de habilidades (puro, sem React). */
export const NODE = { w: 200, h: 56 };
const GAP = { x: 56, y: 12 }, CLUSTER = 72, ROW_MAX = 1500, HEAD = 40, LABEL = 24;

export type Placed = { id: string; kind: 'title' | 'label' | 'skill'; x: number; y: number; text: string; it?: any };
export interface Link { source: string; target: string; dashed?: boolean }

const TREES = [
  ['Classe', 'Classe', '', 'levels'], ['Classe menor', 'Classe menor', '', 'grid'], ['Trilha', 'Trilha', '', 'chain'],
  ['Profissão', 'Profissão', '', 'grid'], ['Raça', 'Raça', '', 'grid'], ['Truque', 'Truque', '', 'grid'],
  ['Laço de tripulação', 'Laço de tripulação', '', 'grid'], ['Haki da Observação', 'Haki', 'observação', 'chain'],
  ['Haki do Armamento', 'Haki', 'armamento', 'chain'], ['Haki do Conquistador', 'Haki', 'conquistador', 'grid'],
  ['Akuma no Mi', 'Akuma no Mi', '', 'tree']
] as const;
const COTA: Record<string, string> = { 'Classe menor': 'menor', 'Truque': 'truque', 'Profissão': 'extra' };

export const nodeId = (it: { nome: string; origemTexto: string }) => `${it.nome}|${it.origemTexto}`;
export const isOld = (it: any) => !!it.legado || (it.tipo === 'Classe' && it.nivel == null);

type Cluster = { title: string; nodes: Placed[]; links: Link[] };
const skill = (it: any, x: number, y: number): Placed => ({ id: nodeId(it), kind: 'skill', x, y, text: it.nome, it });

function grid(list: any[], y0 = 0) {
  const cols = Math.min(3, Math.ceil(Math.sqrt(list.length)));
  return list.map((it, i) => skill(it, (i % cols) * (NODE.w + GAP.y), y0 + Math.floor(i / cols) * (NODE.h + GAP.y)));
}

/** Colunas por nível/estágio. `dashed`: só progressão de nível, sem pré-requisito entre habilidades. */
function columns(key: string, list: any[], dashed: boolean): Omit<Cluster, 'title'> {
  const step = (i: any) => isOld(i) ? Infinity : Number(i.tipo === 'Haki' ? i.estagio : i.nivel) || 0;
  const steps = [...new Set(list.map(step))].sort((a, b) => a - b);
  const nodes: Placed[] = [], links: Link[] = [];
  steps.forEach((s, c) => {
    const x = c * (NODE.w + GAP.x), col = list.filter(i => step(i) === s), id = `${key}#${s}`;
    const text = s === Infinity ? 'Antigas' : list[0].tipo === 'Haki' ? (s >= 4 ? 'Maestria' : `Estágio ${s}`) : `Nível ${s}`;
    nodes.push({ id, kind: 'label', x, y: 0, text }, ...col.map((it, r) => skill(it, x, LABEL + r * (NODE.h + GAP.y))));
    if (!c || s === Infinity) return;
    if (dashed) links.push({ source: `${key}#${steps[c - 1]}`, target: id, dashed: true });
    else list.filter(i => step(i) === steps[c - 1]).forEach(a => col.forEach(b => links.push({ source: nodeId(a), target: nodeId(b) })));
  });
  return { nodes, links };
}

/** Akuma no Mi: filhos à direita do pré-requisito; habilidades soltas embaixo. */
function tree(list: any[]): Omit<Cluster, 'title'> {
  const names = new Set(list.map(i => i.nome)), seen = new Set<string>();
  const nodes: Placed[] = [], links: Link[] = [];
  let row = 0;
  const branch = (it: any, depth: number) => {
    seen.add(it.nome);
    nodes.push(skill(it, depth * (NODE.w + GAP.x), row * (NODE.h + GAP.y)));
    const kids = list.filter(k => k.pre === it.nome && !seen.has(k.nome));
    if (!kids.length) row++;
    kids.forEach(k => { links.push({ source: nodeId(it), target: nodeId(k) }); branch(k, depth + 1); });
  };
  const roots = list.filter(i => !names.has(i.pre));
  const parents = roots.filter(r => list.some(k => k.pre === r.nome));
  parents.forEach(r => branch(r, 0));
  const loose = list.filter(i => !seen.has(i.nome) && !parents.includes(i));
  nodes.push(...grid(loose, row ? row * (NODE.h + GAP.y) + GAP.x / 2 : 0));
  return { nodes, links };
}

/**
 * Só entram os grupos com ao menos uma habilidade que pode ser pega agora.
 * Laço de tripulação: só as já escolhidas, ou o grupo inteiro com `allCrew`.
 */
export function layout(all: any[], cotas: Record<string, number[]>, showOld: boolean, allCrew = false) {
  const crew = (i: any) => i.tipo === 'Laço de tripulação';
  const items = all.filter(i => i.status !== 'fora' && (showOld || !isOld(i)) && (!crew(i) || allCrew || i.status === 'possuida'));
  const clusters: Cluster[] = [];
  for (const [title, type, det, mode] of TREES) {
    const list = items.filter(i => i.tipo === type && (!det || i.det === det));
    const by = ['Profissão', 'Raça', 'Truque', 'Trilha', 'Classe'].includes(type) ? (i: any) => String(i.det) : () => '';
    for (const group of new Set(list.map(by))) {
      const l = list.filter(i => by(i) === group);
      if (type !== 'Laço de tripulação' && !l.some(i => i.status === 'disponivel')) continue;
      const quota = COTA[title] && cotas[COTA[title]]?.[1] ? cotas[COTA[title]] : null;
      const name = [title, group].filter(Boolean).join(' · ') + (quota ? `  ${quota[0]} / ${quota[1]}` : '');
      const built = mode === 'grid' ? { nodes: grid(l), links: [] } : mode === 'tree' ? tree(l) : columns(title + group, l, mode === 'levels');
      clusters.push({ title: name, ...built });
    }
  }
  const nodes: Placed[] = [], links: Link[] = [];
  let x = 0, y = 0, tall = 0;
  for (const c of clusters) {
    const w = Math.max(...c.nodes.map(n => n.x)) + NODE.w, h = HEAD + Math.max(...c.nodes.map(n => n.y)) + NODE.h;
    if (x && x + w > ROW_MAX) { x = 0; y += tall + CLUSTER; tall = 0; }
    nodes.push({ id: `t:${c.title}`, kind: 'title', x, y, text: c.title }, ...c.nodes.map(n => ({ ...n, x: n.x + x, y: n.y + y + HEAD })));
    links.push(...c.links);
    x += w + CLUSTER;
    tall = Math.max(tall, h);
  }
  return { nodes, links };
}

/** Árvore radial de habilidades: galhos saindo de um centro invisível (puro, sem React). */
export const NODE = { w: 200, h: 56 };
export const HUB = { w: 200, h: 34 };
const RING = 150, GAP = 16, ROOT = 'centro';

export type Placed = { id: string; kind: 'root' | 'title' | 'skill'; x: number; y: number; text: string; it?: any };
export type Link = { source: string; target: string; dashed?: boolean };

const TREES = [
  ['Classe', 'Classe', ''], ['Classe menor', 'Classe menor', ''], ['Trilha', 'Trilha', ''], ['Profissão', 'Profissão', ''],
  ['Raça', 'Raça', ''], ['Truque', 'Truque', ''], ['Laço de tripulação', 'Laço de tripulação', ''],
  ['Haki da Observação', 'Haki', 'observação'], ['Haki do Armamento', 'Haki', 'armamento'], ['Haki do Conquistador', 'Haki', 'conquistador'],
  ['Akuma no Mi', 'Akuma no Mi', ''], ['Outras', 'Outras', '']
] as const;
const COTA: Record<string, string> = { 'Classe menor': 'menor', 'Truque': 'truque', 'Profissão': 'extra' };

export const nodeId = (it: { nome: string; origemTexto: string }) => `${it.nome}|${it.origemTexto}`;
export const isOld = (it: any) => !!it.legado || (it.tipo === 'Classe' && it.nivel == null);

/** Cartões da ficha que o banco não explica (ou repetidos) viram o galho "Outras": nada some. */
export function withOwnCards(items: any[], cards: { row: number; name: string; effect: string; action: string; cost: string; extra: string; origin: string }[]) {
  const known = new Set(items.filter(i => i.status === 'possuida').map(nodeId));
  return [...items, ...cards.filter(c => !known.delete(`${c.name}|${c.origin}`)).map(c => ({
    nome: c.name, efeito: c.effect, acao: c.action, custo: c.cost, extra: c.extra, origemTexto: c.origin,
    tipo: 'Outras', det: '', status: 'possuida', row: c.row
  }))];
}

type Twig = { node: Placed; kids: Twig[] };
const twig = (it: any): Twig => ({ node: { id: it.tipo === 'Outras' ? `${nodeId(it)}#${it.row}` : nodeId(it), kind: 'skill', x: 0, y: 0, text: it.nome, it }, kids: [] });
const leaves = (t: Twig): number => t.kids.reduce((n, k) => n + leaves(k), 0) || 1;

/** Liga cada habilidade ao seu pré-requisito (nível/estágio anterior ou `pre`); as demais saem do galho. */
function grow(hub: Twig, type: string, list: any[], links: Link[]) {
  const link = (a: Twig, b: Twig, dashed?: boolean) => links.push({ source: a.node.id, target: b.node.id, ...(dashed ? { dashed } : {}) });
  const all = list.map(twig);
  if (type === 'Akuma no Mi') {
    const byName = new Map(all.map(t => [t.node.text, t]));
    for (const t of all) {
      let parent = byName.get(t.node.it.pre);
      for (let p = parent, i = 0; p && i <= all.length; p = byName.get(p.node.it.pre), i++) if (p === t) parent = undefined;   // ciclo no banco
      (parent ?? hub).kids.push(t);
      link(parent ?? hub, t);
    }
    return;
  }
  const step = (t: Twig) => isOld(t.node.it) ? Infinity : Number(type === 'Haki' ? t.node.it.estagio : t.node.it.nivel) || 0;
  const chain = ['Classe', 'Trilha', 'Haki', 'Raça'].includes(type) && all[0].node.it.det !== 'conquistador';
  const steps = [...new Set(all.map(step))].sort((a, b) => a - b);
  let previous: Twig[] = [];
  for (const s of chain ? steps : [0]) {
    const now = chain ? all.filter(t => step(t) === s) : all;
    const parents = s === Infinity || !previous.length ? [hub] : previous;
    now.forEach((t, i) => {
      parents[i % parents.length].kids.push(t);
      // Trilha e Haki exigem o passo anterior; Classe e Raça só avançam de nível
      if (type === 'Trilha') parents.forEach(p => link(p, t)); else link(parents[i % parents.length], t, type === 'Classe' || type === 'Raça');
    });
    if (s !== Infinity) previous = now;
  }
}

/** Afasta retângulos sobrepostos; `x`/`y` são os centros. */
function separate(nodes: Placed[]) {
  const size = (n: Placed) => n.kind === 'skill' ? NODE : HUB;
  for (let round = 0, moved = true; moved && round < 600; round++) {
    moved = false;
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j];
      const ox = (size(a).w + size(b).w) / 2 + GAP - Math.abs(a.x - b.x), oy = (size(a).h + size(b).h) / 2 + GAP - Math.abs(a.y - b.y);
      if (ox <= 0 || oy <= 0) continue;
      moved = true;
      if (ox / NODE.w < oy / NODE.h) { const d = (ox / 2 + .5) * (a.x < b.x ? -1 : 1); a.x += d; b.x -= d; }
      else { const d = (oy / 2 + .5) * (a.y < b.y || (a.y === b.y && i < j) ? -1 : 1); a.y += d; b.y -= d; }
    }
  }
}

/**
 * Possuídas sempre; das demais, só as que dá para pegar agora.
 * "Antigas" e Laço de tripulação compráveis só entram quando pedidos.
 */
export function layout(all: any[], cotas: Record<string, number[]>, showOld: boolean, allCrew = false) {
  const items = all.filter(i => i.status === 'possuida' || (i.status === 'disponivel' && (showOld || !isOld(i)) && (allCrew || i.tipo !== 'Laço de tripulação')));
  const seen = new Set<string>(), links: Link[] = [], branches: Twig[] = [];
  for (const [title, type, det] of TREES) {
    const list = items.filter(i => i.tipo === type && (!det || i.det === det) && (type === 'Outras' || (!seen.has(nodeId(i)) && !!seen.add(nodeId(i)))));
    const by = ['Profissão', 'Raça', 'Truque', 'Trilha', 'Classe'].includes(type) ? (i: any) => String(i.det) : () => '';
    for (const group of new Set(list.map(by))) {
      const quota = COTA[title] && cotas[COTA[title]]?.[1] ? cotas[COTA[title]] : null;
      const text = [title, group].filter(Boolean).join(' · ') + (quota ? `  ${quota[0]} / ${quota[1]}` : '');
      const hub: Twig = { node: { id: `t:${text}`, kind: 'title', x: 0, y: 0, text }, kids: [] };
      grow(hub, type, list.filter(i => by(i) === group), links);
      branches.push(hub);
    }
  }
  // cada galho recebe uma fatia do círculo proporcional às suas pontas
  const total = branches.reduce((n, b) => n + leaves(b), 0);
  const inner = Math.max(RING, total * 9);
  const nodes: Placed[] = [];
  const place = (t: Twig, from: number, to: number, depth: number) => {
    const angle = (from + to) / 2, r = inner + depth * RING;
    nodes.push({ ...t.node, x: Math.cos(angle) * r * 1.25, y: Math.sin(angle) * r });
    let a = from;
    for (const k of t.kids) { const span = (to - from) * leaves(k) / leaves(t); place(k, a, a + span, depth + 1); a += span; }
  };
  let angle = -Math.PI / 2;
  for (const b of branches) { const span = 2 * Math.PI * leaves(b) / total; place(b, angle, angle + span, 0); angle += span; }
  separate(nodes);
  // o centro não aparece; é de onde os galhos saem
  const root: Placed[] = branches.length ? [{ id: ROOT, kind: 'root', x: 0, y: 0, text: '' }] : [];
  links.unshift(...branches.map(b => ({ source: ROOT, target: b.node.id })));
  return { nodes: [...root, ...nodes.map(n => { const s = n.kind === 'skill' ? NODE : HUB; return { ...n, x: n.x - s.w / 2, y: n.y - s.h / 2 }; })], links };
}

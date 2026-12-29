/** Porta de Config/LeitorFicha/Repositorio/Acoes/Grupos/EscritorFicha (Mesa do Mestre). */
import { batch, enqueue, meta, put, read, sheetId, tabs, write, type Grid, type Value } from '../google/sheets';

export const SEM_GRUPO = 'Sem grupo';
export const ATRIBUTOS = ['AGILIDADE', 'DESTREZA', 'FORÇA', 'VIGOR', 'INTELIGÊNCIA', 'SABEDORIA', 'CARISMA'];
export const PERICIAS: [string, number][] = ([
  ['Acrobacia', 'Iniciativa', 'Furtividade', 'Reflexos'], ['Crime', 'Pontaria', 'Pilotagem', 'Prestidigitação'],
  ['Atletismo', 'Lutar'], ['Correr', 'Fortitude', 'Nadar'],
  ['Armamento', 'Atualidades', 'Conhecimentos gerais', 'História', 'Medicina', 'Navegação'],
  ['Intuição', 'Investigação', 'Percepção', 'Sobrevivência'], ['Adestrar', 'Enganar', 'Flertar', 'Intimidar', 'Persuadir', 'Vontade']
]).flatMap((l, a) => l.map(p => [p, a] as [string, number]));

// ordem = colunas A..BD de BD_NPCs
export const COLS = ['nome', 'vida', 'vidaMax', 'sanidade', 'sanidadeMax', 'estamina', 'estaminaMax', 'slot', 'slotMax', 'pe', 'peMax',
  'inspiracao', 'defesa', 'deslocamento', 'atualizado', 'situacao', 'link', 'id', ...ATRIBUTOS, ...PERICIAS.map(p => p[0]), 'nivel', 'grupo'];
const MAX = 300, GRUPOS_MAX = 100;
export type Registro = Record<string, Value>;

export const norm = (t: unknown) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export const numero = (v: unknown): number | '' => {
  if (typeof v === 'boolean') return v ? 1 : 0;
  const t = String(v ?? '').replace(',', '.').trim();
  return t !== '' && !isNaN(Number(t)) ? Number(t) : '';
};
export const ehExemplo = (r: Registro) => /^EXEMPLO/i.test(String(r.id));
export const nomeUnico = (base: string, usados: Set<string>) => {
  let nome = base;
  for (let n = 2; usados.has(norm(nome)); n++) nome = `${base} (${n})`;
  return nome;
};

// ---------- leitura da ficha (bloco Ficha!B1:U40) ----------
const STATUS = { vida: 'Vida', sanidade: 'Sanidade', estamina: 'Estamina', slot: 'Slot', pe: 'PE', inspiracao: 'Inspiração' };
export type Status = keyof typeof STATUS;

export function lerBloco(bloco: Grid, titulo: string): Registro {
  const cel = (linha: number, col: string): Value => bloco[linha - 1]?.[col.charCodeAt(0) - 66] ?? '';
  const achar = (col: string, rotulo: string, de: number, ate: number) => {
    for (let l = de; l <= ate; l++) if (norm(cel(l, col)) === norm(rotulo)) return l;
    return 0;
  };
  const d: Registro = {}, avisos: string[] = [], faltam: string[] = [];
  const nome = String(cel(2, 'B')).trim();
  d.nome = !nome || /^\[.*\]$/.test(nome) ? titulo : nome;
  const ln = achar('B', 'NÍVEL ATUAL', 21, 40);
  d.nivel = ln ? numero(cel(ln, 'D')) : '';
  if (d.nivel === '') avisos.push('não encontrado: NÍVEL ATUAL (usando d4)');
  for (const [chave, rotulo] of Object.entries(STATUS)) {
    const l = achar('I', rotulo, 8, 14);
    if (!l) { faltam.push(rotulo); continue; }
    d[chave] = numero(cel(l, 'K'));
    if (chave !== 'inspiracao') d[chave + 'Max'] = numero(cel(l, 'L'));
  }
  if (faltam.length) avisos.push('não encontrado: ' + faltam.join(', '));
  if (d.vida === undefined || d.vida === '') throw new Error('Não encontrei a Vida na aba Ficha. A ficha é da versão certa?');
  const def = achar('I', 'DEFESA', 8, 30), des = achar('K', 'Deslocamento', 8, 30);
  d.defesa = def ? numero(cel(def + 1, 'I')) : '';
  const dv = des ? cel(des + 1, 'K') : '';
  d.deslocamento = typeof dv === 'number' ? `${dv} m` : String(dv).trim();
  if (!def) avisos.push('não encontrado: DEFESA');
  if (!des) avisos.push('não encontrado: Deslocamento');
  const procurados = new Map([...ATRIBUTOS, ...PERICIAS.map(p => p[0])].map(n => [norm(n), n]));
  for (const [rot, tot, ate] of [['B', 'C', 26], ['U', 'T', 28]] as const)
    for (let l = 9; l <= ate; l++) {
      const chave = procurados.get(norm(cel(l, rot))), v = numero(cel(l, tot));
      if (chave && d[chave] === undefined && v !== '') d[chave] = v;
    }
  const semValor = [...procurados.values()].filter(n => d[n] === undefined);
  if (semValor.length) avisos.push('perícias/atributos sem valor: ' + semValor.slice(0, 4).join(', ') + (semValor.length > 4 ? ` e mais ${semValor.length - 4}` : ''));
  d.situacao = avisos.length ? '⚠ ' + avisos.join(' · ') : 'OK';
  return d;
}
/** Foco (Ficha!X5) e fotos (Extras!C30 saudável, C32 ferido) das fichas lidas nesta sessão. */
export interface Extra { foco: string; fotos: [string, string] }
export const extras = new Map<string, Extra>();
const guardar = (id: string, foco: Value | undefined, img: Grid) =>
  extras.set(id, { foco: String(foco ?? ''), fotos: [String(img[0]?.[0] ?? ''), String(img[2]?.[0] ?? '')] });
export async function lerExtras(id: string) {
  const [x, img] = await read(id, ['Ficha!X5', 'Extras!C30:C32']);
  guardar(id, x[0]?.[0], img);
}
/** Uma requisição por ficha; o título só é buscado quando o personagem está sem nome. */
async function lerFicha(id: string) {
  const [g, img] = await read(id, ['Ficha!A1:X40', 'Extras!C30:C32']).catch(e => {
    throw /parse range/i.test(e.message) ? new Error('A planilha não tem as abas "Ficha" e "Extras". É mesmo o link de uma ficha?') : e;
  });
  guardar(id, g[4]?.[23], img);
  const nome = String(g[1]?.[1] ?? '').trim();
  const titulo = !nome || /^\[.*\]$/.test(nome) ? (await meta(id)).title : nome;
  return lerBloco(g.map(r => r.slice(1, 21)), titulo);
}

// ---------- teste: d20 + atributo d4|d6 + perícia ----------
export function teste(r: Registro, pericia: string, nivelMaior: number) {
  const p = PERICIAS.find(x => x[0] === pericia);
  if (!p) return '';
  const atr = Number(r[ATRIBUTOS[p[1]]]) || 0, bonus = Number(r[pericia]) || 0;
  return expressao(atr, bonus, Number(r.nivel) >= nivelMaior);
}
/** d20 + (atributo)d4|d6 + bônus, como a fórmula Ficha!K21. */
export function expressao(atr: number, bonus: number, d6: boolean) {
  const sinal = (n: number) => (n > 0 ? '+' : '') + n;
  return 'd20' + (atr ? sinal(atr) + (d6 ? 'd6' : 'd4') : '') + (bonus ? sinal(bonus) : '');
}

// ---------- mesa ----------
export async function carregar(id: string) {
  const [bd, grupos, config] = await read(id, ['BD_NPCs!A2:BD301', 'BD_Grupos!A2:A101', 'Config!B5:B9']);
  return {
    registros: paraRegistros(bd), grupos: grupos.map(l => String(l[0] ?? '').trim()).filter(Boolean),
    intervalo: Number(config[3]?.[0]) || 0, nivelMaior: Number(config[4]?.[0]) || 10
  };
}
export type Mesa = Awaited<ReturnType<typeof carregar>>;
const paraRegistros = (bd: Grid): Registro[] => bd.filter(l => String(l[17] ?? '').trim())
  .map(l => Object.fromEntries(COLS.map((c, i) => [c, l[i] ?? ''])));
const linhas = (regs: Registro[], sobra: number) => [...regs.map(r => COLS.map(c => r[c] ?? '')),
  ...Array.from({ length: Math.max(0, sobra) }, () => COLS.map(() => ''))];

/** Relê BD_NPCs, aplica a mudança e regrava (como gravarRegistros_). Corrige os dropdowns que mostravam o nome antigo. */
function mudar(id: string, change: (regs: Registro[]) => Registro[] | null) {
  return enqueue(async () => {
    const [bd] = await read(id, ['BD_NPCs!A2:BD301']);
    const antes = paraRegistros(bd);
    const depois = change(antes.map(r => ({ ...r })));
    if (!depois) return;
    if (depois.length > MAX) throw new Error(`Limite de ${MAX} personagens atingido.`);
    await put(id, [{ range: 'BD_NPCs!A2', values: linhas(depois, bd.length - depois.length) }]);
    const trocas = new Map<string, string>();
    antes.forEach(a => {
      const d = depois.find(x => x.id === a.id);
      if (!d || d.nome !== a.nome) trocas.set(String(a.nome), String(d?.nome ?? ''));
    });
    if (!trocas.size) return;
    const cells = ['NPCs!B6', 'Grupos!B6'], now = await read(id, cells);
    const data = cells.flatMap((range, i) => {
      const v = String(now[i][0]?.[0] ?? '');
      return trocas.has(v) ? [{ range, values: [[trocas.get(v)!]] }] : [];
    });
    if (data.length) await put(id, data);
  });
}

const agora = () => new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).replace(',', '');
function aplicar(r: Registro, dados: Registro, regs: Registro[]) {
  const usados = new Set(regs.filter(x => x.id !== r.id).map(x => norm(x.nome)));
  return Object.assign(r, dados, { nome: nomeUnico(String(dados.nome), usados), atualizado: agora() });
}

/** Lê fichas (uma com problema não derruba as outras). Só grava se algo mudou. */
export async function sincronizar(mesaId: string, somente?: string[]) {
  const { registros } = await carregar(mesaId);
  const alvo = registros.filter(r => !ehExemplo(r) && (!somente || somente.includes(String(r.id))));
  const lidos = new Map<string, Registro | string>();
  for (let i = 0; i < alvo.length; i += 4)
    await Promise.all(alvo.slice(i, i + 4).map(async r => {
      try { lidos.set(String(r.id), await lerFicha(String(r.id))); }
      catch (e) { lidos.set(String(r.id), '⚠ ' + (e as Error).message); }
    }));
  await mudar(mesaId, regs => {
    let mudou = false;
    regs.forEach(r => {
      const d = lidos.get(String(r.id));
      if (d === undefined) return;
      const antes = JSON.stringify(COLS.filter(c => c !== 'atualizado').map(c => String(r[c])));
      if (typeof d === 'string') r.situacao = d; else aplicar(r, d, regs);
      if (antes !== JSON.stringify(COLS.filter(c => c !== 'atualizado').map(c => String(r[c])))) mudou = true;
    });
    return mudou ? regs : null;
  });
  const falhas = [...lidos.values()].filter(d => typeof d === 'string').length;
  return `${lidos.size - falhas} ficha(s) atualizada(s)${falhas ? `, ${falhas} com problema` : ''}.`;
}

const linkDe = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`;

/** Adiciona (ou, com `substitui`, troca o link de um personagem cadastrado). */
export async function cadastrar(mesaId: string, link: string, grupo: string, substitui?: string) {
  const id = sheetId(link);
  if (!id) throw new Error('Isso não parece um link de planilha do Google.');
  const { registros } = await carregar(mesaId);
  if (registros.some(r => r.id === id)) return sincronizar(mesaId, [id]);
  const dados = await lerFicha(id);
  await mudar(mesaId, regs => {
    const base = substitui ? regs.find(r => r.id === substitui) : undefined;
    const novo: Registro = base ?? { grupo };
    Object.assign(novo, { id, link: linkDe(id) });
    aplicar(novo, dados, regs);
    return base ? regs : [...regs, novo];
  });
  return `"${dados.nome}" ${substitui ? 'atualizado' : 'adicionado'}.`;
}

export async function remover(mesaId: string, id: string) {
  await mudar(mesaId, regs => regs.filter(r => r.id !== id));
  const [c] = await read(mesaId, ['Config!B5']);
  if (c[0]?.[0] === id) await put(mesaId, [{ range: 'Config!B5', values: [['']] }]);
}

// ---------- grupos ----------
function nomeGrupo(texto: string) {
  const nome = texto.replace(/\s+/g, ' ').trim();
  if (!nome) throw new Error('Digite o nome do grupo.');
  if (nome.length > 40) throw new Error('Use um nome de grupo com até 40 caracteres.');
  if (['todos', 'sem grupo'].includes(norm(nome))) throw new Error(`"${nome}" é um nome reservado.`);
  return nome;
}
/** Regrava BD_Grupos e as listas suspensas da aba Grupos (D6 e G6). */
function mudarGrupos(mesaId: string, change: (g: string[]) => string[]) {
  return enqueue(async () => {
    const [atual] = await read(mesaId, ['BD_Grupos!A2:A101']);
    const next = change(atual.map(l => String(l[0] ?? '').trim()).filter(Boolean));
    await put(mesaId, [{ range: 'BD_Grupos!A2', values: Array.from({ length: GRUPOS_MAX }, (_, i) => [next[i] ?? '']) }]);
    const aba = (await tabs(mesaId)).Grupos;
    if (!aba) return;
    const lista = (col: number, itens: string[]) => ({ setDataValidation: {
      range: { sheetId: aba.sheetId, startRowIndex: 5, endRowIndex: 6, startColumnIndex: col, endColumnIndex: col + 1 },
      rule: { condition: { type: 'ONE_OF_LIST', values: itens.map(userEnteredValue => ({ userEnteredValue })) }, strict: true, showCustomUi: true } } });
    await batch(mesaId, [lista(3, [...next, SEM_GRUPO]), lista(6, ['Todos', ...next, SEM_GRUPO])]);
  });
}
export const criarGrupo = (mesaId: string, texto: string) => {
  const nome = nomeGrupo(texto);
  return mudarGrupos(mesaId, g => {
    if (g.some(x => norm(x) === norm(nome))) throw new Error(`O grupo "${nome}" já existe.`);
    if (g.length >= GRUPOS_MAX) throw new Error(`Limite de ${GRUPOS_MAX} grupos.`);
    return [...g, nome];
  });
};
export async function renomearGrupo(mesaId: string, de: string, para: string) {
  const nome = nomeGrupo(para);
  await mudarGrupos(mesaId, g => {
    if (g.some(x => x !== de && norm(x) === norm(nome))) throw new Error(`O grupo "${nome}" já existe.`);
    return g.map(x => x === de ? nome : x);
  });
  await mudar(mesaId, regs => regs.map(r => norm(r.grupo) === norm(de) ? { ...r, grupo: nome } : r));
}
export async function excluirGrupo(mesaId: string, nome: string) {
  await mudar(mesaId, regs => regs.map(r => norm(r.grupo) === norm(nome) ? { ...r, grupo: '' } : r));
  await mudarGrupos(mesaId, g => g.filter(x => x !== nome));
}
export const mover = (mesaId: string, id: string, grupo: string) =>
  mudar(mesaId, regs => regs.map(r => r.id === id ? { ...r, grupo } : r));

// ---------- status ("vida -5, pe =3") ----------
const APELIDOS: Record<string, Status> = { vida: 'vida', hp: 'vida', sanidade: 'sanidade', san: 'sanidade', estamina: 'estamina', est: 'estamina',
  slot: 'slot', pe: 'pe', inspiracao: 'inspiracao', insp: 'inspiracao' };
export interface Pedido { chave: Status; soma: boolean; valor: number }
export function interpretar(texto: string): Pedido[] {
  const partes = texto.split(/[,;\n]/).map(t => t.trim()).filter(Boolean);
  if (!partes.length) throw new Error('Nada digitado. Exemplo: vida -5, estamina -2');
  return partes.map(parte => {
    const m = /^([A-Za-zÀ-ÿ]+)\s*([+\-=]?)\s*(\d+(?:[.,]\d+)?)$/.exec(parte);
    const chave = m && APELIDOS[norm(m[1])];
    if (!m || !chave) throw new Error(`Não entendi "${parte}". Use vida -5, pe +1, slot =2…`);
    return { chave, soma: m[2] === '+' || m[2] === '-', valor: (m[2] === '-' ? -1 : 1) * Number(m[3].replace(',', '.')) };
  });
}
async function escrever(fichaId: string, pedidos: Pedido[]) {
  const [bloco] = await read(fichaId, ['Ficha!I8:K14']);
  const cells = pedidos.map(p => {
    const i = bloco.findIndex(l => norm(l[0]) === norm(STATUS[p.chave]));
    if (i < 0) throw new Error(`Não achei "${STATUS[p.chave]}" no STATUS da ficha.`);
    const antes = bloco[i][2] ?? '';
    let depois = Math.max(0, p.soma ? (numero(antes) || 0) + p.valor : p.valor);
    if (p.chave === 'inspiracao') depois = Math.min(1, depois);
    return { range: `Ficha!K${8 + i}`, expected: antes, next: depois };
  });
  await write(fichaId, cells);
}
// ---------- status otimista: a tela muda na hora e o envio junta os cliques ----------
interface Pendente { id: string; chave: Status; base: number; valor: number; soma: boolean }
const pendentes = new Map<string, Pendente>(), enviando = new Map<string, Pendente>();
let fila: Promise<unknown> = Promise.resolve();

/** `regs` é o que está na tela (já com o que falta enviar). */
export function pedir(regs: Registro[], ids: string[], pedidos: Pedido[]) {
  for (const r of regs.filter(x => ids.includes(String(x.id)))) for (const p of pedidos) {
    const k = `${r.id}|${p.chave}`, antes = pendentes.get(k), atual = Number(r[p.chave]) || 0;
    let valor = Math.max(0, p.soma ? atual + p.valor : p.valor);
    if (p.chave === 'inspiracao') valor = Math.min(1, valor);
    pendentes.set(k, { id: String(r.id), chave: p.chave, base: antes?.base ?? atual, valor, soma: p.soma && (antes?.soma ?? true) });
  }
}
export const temPendentes = () => pendentes.size > 0;
export function comPendentes(regs: Registro[]) {
  const todos = [...enviando.values(), ...pendentes.values()];
  return todos.length ? regs.map(r => Object.assign({ ...r }, ...todos.filter(p => p.id === r.id).map(p => ({ [p.chave]: p.valor })))) : regs;
}
/** Separa o que há para enviar: somas vão como diferença, para não apagar o que o jogador mudou. */
export function retirar() {
  const lote = new Map<string, Pedido[]>(), tirados = [...pendentes];
  pendentes.clear();
  for (const [k, p] of tirados) {
    enviando.set(k, p);
    lote.set(p.id, [...(lote.get(p.id) ?? []), { chave: p.chave, soma: p.soma, valor: p.soma ? p.valor - p.base : p.valor }]);
  }
  return { lote, fim: () => tirados.forEach(([k, p]) => enviando.get(k) === p && enviando.delete(k)) };
}
/** Um envio por vez; no fim, uma única releitura das fichas alteradas. */
export function enviar(mesaId: string): Promise<void> {
  const { lote, fim } = retirar();
  const vez = fila.then(async () => {
    const erros: string[] = [];
    try {
      for (const [id, pedidos] of lote) {
        try { await escrever(id, pedidos); } catch (e) { erros.push((e as Error).message); }
      }
      if (lote.size) await sincronizar(mesaId, [...lote.keys()]);
    } finally { fim(); }
    if (erros.length) throw new Error(`${erros.length} ficha(s) não alterada(s): ${erros[0]}`);
  });
  fila = vez.catch(() => {});
  return vez;
}

export const ordenarGrupos = (mesaId: string, ordem: string[]) =>
  mudarGrupos(mesaId, g => [...ordem.filter(x => g.includes(x)), ...g.filter(x => !ordem.includes(x))]);

export const configurar = (mesaId: string, cell: 'B8' | 'B9', v: number) =>
  enqueue(() => put(mesaId, [{ range: `Config!${cell}`, values: [[v]] }]));

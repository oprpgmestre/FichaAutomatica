import { ATRIBUTOS, norm } from '../mesa/model';
import { batch, ConflictError, enqueue, grid, put, read, tabs, write, type Grid, type Value } from '../google/sheets';
import { rg_avaliar_, rg_montarBanco_, rg_norm_ } from '../rules/regras';

export const CARD0 = 46, STEP = 6;
export const num = (v: unknown) => Number(v) || 0;
export const str = (v: unknown) => String(v ?? '').trim();

export function a1(ref: string) {
  const m = /^([A-Z]+)(\d+)$/.exec(ref)!;
  return { r: Number(m[2]) - 1, c: [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 };
}

export interface Ability { row: number; name: string; effect: string; action: string; extra: string; cost: string; origin: string }
export interface Item { row: number; name: string; desc: string; efeito: string; especial: string; qtd: Value; dano: string; nivel: Value; peso: Value }
// [campo, linha do cartão, coluna] — mesmo layout de Config.gs
export const ITEM_CELLS = [['name', 0, 'L'], ['desc', 2, 'L'], ['efeito', 2, 'O'], ['especial', 2, 'T'], ['qtd', 4, 'L'], ['dano', 4, 'M'], ['nivel', 4, 'O'], ['peso', 4, 'S']] as const;

export function parseCards(cards: Grid) {
  const abilities: Ability[] = [], items: Item[] = [];
  const cell = (r: number, col: string) => cards[r]?.[a1(col + '1').c - 1] ?? '';   // a faixa começa em B
  for (let i = 0; i < cards.length; i += STEP) {
    const row = CARD0 + i;
    if (str(cell(i, 'B'))) abilities.push({
      row, name: str(cell(i, 'B')), effect: str(cell(i + 2, 'B')), action: str(cell(i + 2, 'I')),
      extra: str(cell(i + 4, 'B')), cost: str(cell(i + 4, 'I')), origin: str(cell(i + 4, 'J'))
    });
    if (str(cell(i, 'L'))) {
      const it: any = { row };
      ITEM_CELLS.forEach(([k, off, col]) => { it[k] = cell(i + off, col); });
      it.name = str(it.name);
      items.push(it);
    }
  }
  return { abilities, items };
}

export async function loadFicha(id: string) {
  const [main, cards, utils, extras, details] = await read(id, ['Ficha!A1:X44', `Ficha!B${CARD0}:U`, 'Utils!A1:K37', 'Extras!A1:I41', 'Detalhes!A1:Q']);
  const sheets: Record<string, Grid> = { Ficha: main, Utils: utils, Extras: extras, Detalhes: details };
  /** valor bruto de "Aba!A1" */
  const at = (ref: string): Value => {
    const [tab, cell] = ref.split('!'), p = a1(cell);
    if (tab === 'Ficha' && p.r >= CARD0 - 1) return cards[p.r - CARD0 + 1]?.[p.c - 1] ?? '';
    return sheets[tab][p.r]?.[p.c] ?? '';
  };
  return { at, cards, details, ...parseCards(cards) };
}
export type Ficha = Awaited<ReturnType<typeof loadFicha>>;

// ---------- base de dados (db_*), em memória ----------
const DB = {
  Regras: 'db_Regras', Marcos: 'db_Marcos', Exclusivas: 'db_Exclusivas', 'Bônus': 'db_Bônus', 'Profissões': 'db_Profissoes', Classes: 'db_Classes',
  Focos: 'db_Focos', 'Raças': 'db_Racas', Corpos: 'db_Corpos', Trilhas: 'db_Trilhas', 'Perícias': 'db_Pericias', Frutas: 'db_Frutas',
  classe: 'db_HabClasse', menor: 'db_HabClasseMenor', trilha: 'db_HabTrilha', profissao: 'db_HabProfissao', raca: 'db_HabRaca', truque: 'db_HabTruque',
  laco: 'db_HabLaco', hobs: 'db_HabHakiObservacao', harm: 'db_HabHakiArmamento', hcon: 'db_HabHakiConquistador', akuma: 'db_HabAkuma'
};
export type Db = Record<keyof typeof DB, { h: Value[]; rows: Grid }>;
const cache = new Map<string, Promise<Db>>();
const resistencias = new Map<string, Promise<Grid>>();
export const clearDb = () => { cache.clear(); resistencias.clear(); };
export function loadDb(id: string): Promise<Db> {
  let p = cache.get(id);
  if (!p) {
    p = read(id, Object.values(DB)).then(all => Object.fromEntries(Object.keys(DB).map((k, i) =>
      [k, { h: all[i][0] ?? [], rows: all[i].slice(1).filter(r => r.some(x => x !== '')) }])) as Db);
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}

// ---------- regras e pendências (mesmo que Habilidades_.gs) ----------
export function evaluate(f: Ficha, db: Db) {
  const esc = [2, 3, 4, 5, 6].map(r => str(f.at(`Utils!B${r}`)));
  const attrs: Record<string, number> = {};
  const title = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
  [9, 14, 19, 22].forEach(r => { attrs[title(str(f.at(`Ficha!B${r}`)))] = num(f.at(`Ficha!C${r}`)); });
  [9, 16, 21].forEach(r => { attrs[title(str(f.at(`Ficha!U${r}`)))] = num(f.at(`Ficha!T${r}`)); });
  const marcos: Record<string, number[]> = { menor: [], truque: [], versatil: [] };
  db.Marcos.rows.forEach(r => marcos[r[0] === 'Classe menor' ? 'menor' : r[0] === 'Truque' ? 'truque' : 'versatil'].push(Number(r[1])));
  const items = rg_montarBanco_(Object.fromEntries(['classe', 'menor', 'trilha', 'profissao', 'raca', 'truque', 'laco', 'hobs', 'harm', 'hcon', 'akuma']
    .map(k => [k, db[k as keyof Db].rows])));
  const owned = f.abilities.map(a => ({ nome: a.name, origemTexto: a.origin }));
  const own = new Set(owned.map(o => o.nome + '|' + o.origemTexto));
  const spent = items.reduce((s, it) => s + (it.tipo === 'Akuma no Mi' && own.has(it.nome + '|' + it.origemTexto) ? it.pontos : 0), num(f.at('Ficha!U41')));
  const ctx = {
    nivel: f.at('Ficha!D28'), prof: esc[0], cls: esc[1], raca: esc[2], corpo: esc[3], tril: esc[4],
    fruta: str(f.at('Ficha!P34')), hobs: f.at('Ficha!P31'), harm: f.at('Ficha!S31'), hcon: f.at('Ficha!U31'),
    attrs, pontosSobra: num(f.at('Ficha!P39')) - spent, marcos,
    r: Object.fromEntries(db.Regras.rows.map(r => [r[2], r[1]])),
    exclusivas: db.Exclusivas.rows.map(r => [String(r[0]), String(r[1])]), possuidas: owned
  };
  return { ctx, items, res: rg_avaliar_(ctx, items, owned) };
}

export async function updatePending(id: string) {
  const [f, db] = await Promise.all([loadFicha(id), loadDb(id)]);
  const { res } = evaluate(f, db);
  await put(id, [{ range: 'Utils!K11', values: [[res.pendencia]] }, { range: 'Utils!K15:K16', values: [[res.fora], [res.excesso]] }]);
}

// ---------- ações ----------
export async function rest(id: string, f: Ficha) {
  const cells = [9, 11, 12, 13].filter(r => typeof f.at(`Ficha!L${r}`) === 'number')   // Sanidade não é restaurada
    .map(r => ({ range: `Ficha!K${r}`, expected: f.at(`Ficha!K${r}`), next: f.at(`Ficha!L${r}`) }));
  if (cells.length) await write(id, cells);
}

export async function useAbility(id: string, f: Ficha, a: Ability): Promise<string> {
  const akuma = a.origin.startsWith('Akuma no Mi');
  const text = akuma ? a.extra : a.cost;
  let row = 12, label = 'Slot(s)';
  if (!akuma) {
    if (/(?<![a-zà-ÿ])pe(?![a-zà-ÿ])/i.test(text)) { row = 13; label = 'PE'; }
    else if (/e?stamina/i.test(text)) { row = 11; label = 'Estamina'; }
    else return 'Esta habilidade não tem custo de PE ou Estamina.';
  }
  const cost = Number(/\d+/.exec(text)?.[0] ?? 0);
  if (cost <= 0) return akuma ? 'Habilidade usada (não consome Slot).' : 'Esta habilidade não tem custo a descontar.';
  const now = num(f.at(`Ficha!K${row}`));
  if (now < cost) throw new Error(`Falta ${label}. Necessário: ${cost}. Atual: ${now}.`);
  await write(id, [{ range: `Ficha!K${row}`, expected: f.at(`Ficha!K${row}`), next: now - cost }]);
  return `Gastou ${cost} de ${label}.`;
}

export const rgb = (hex: string) => {
  const n = parseInt(hex.replace('#', ''), 16) || 0;
  return { red: (n >> 16 & 255) / 255, green: (n >> 8 & 255) / 255, blue: (n & 255) / 255 };
};
export const range = (sheetId: number, row: number, col: number, rows: number, cols: number) =>
  ({ sheetId, startRowIndex: row - 1, endRowIndex: row - 1 + rows, startColumnIndex: col - 1, endColumnIndex: col - 1 + cols });
export const checkbox = (r: object) => ({ setDataValidation: { range: r, rule: { condition: { type: 'BOOLEAN' } } } });

/** Cor de fundo de A1 da aba (usada para "apagar" blocos). */
export async function background(id: string, tab: string) {
  const r = await grid(id, `${tab}!A1`, 'sheets.data.rowData.values.effectiveFormat.backgroundColor');
  return r.sheets[0].data[0].rowData?.[0]?.values?.[0]?.effectiveFormat?.backgroundColor ?? rgb('#0f1115');
}
export const wipe = (r: object, bg: object) => [{ unmergeCells: { range: r } },
  { repeatCell: { range: r, cell: { userEnteredFormat: { backgroundColor: bg } }, fields: 'userEnteredValue,userEnteredFormat,dataValidation,textFormatRuns,note' } }];

async function sameCard(id: string, row: number, col: 'B' | 'L', name: string) {
  const [g] = await read(id, [`Ficha!${col}${row}`]);
  if (str(g[0]?.[0]) !== name) throw new ConflictError('Esse cartão mudou de lugar na planilha. Atualizei a tela; tente de novo.');
}

export const deleteCard = (id: string, kind: 'hab' | 'item', row: number, name: string) => enqueue(async () => {
  const col = kind === 'hab' ? 'B' : 'L';
  await sameCard(id, row, col, name);
  const [t, bg] = await Promise.all([tabs(id), background(id, 'Ficha')]);
  await batch(id, wipe(range(t.Ficha.sheetId, row, kind === 'hab' ? 2 : 12, STEP, kind === 'hab' ? 9 : 10), bg));
  if (kind === 'item') {
    const eq = await read(id, ['Ficha!I25', 'Ficha!L25', 'Ficha!I30']);
    const data = ['I25', 'L25', 'I30'].filter((_, i) => str(eq[i][0]?.[0]) === name).map(c => ({ range: `Ficha!${c}`, values: [['']] }));
    if (data.length) await put(id, data);
  }
  await updatePending(id);
});

/** "Pesquisar": leva o cartão para o topo da lista na planilha (troca de lugar). */
export const moveToTop = (id: string, kind: 'hab' | 'item', row: number, name: string) => enqueue(async () => {
  if (row === CARD0) return;
  await sameCard(id, row, kind === 'hab' ? 'B' : 'L', name);
  let t = await tabs(id);
  if (!t._Temp) { await batch(id, [{ addSheet: { properties: { title: '_Temp', hidden: true } } }]); t = await tabs(id); }
  const [col, width] = kind === 'hab' ? [2, 9] : [12, 10];
  const top = range(t.Ficha.sheetId, CARD0, col, STEP, width), found = range(t.Ficha.sheetId, row, col, STEP, width);
  const temp = range(t._Temp.sheetId, 1, 1, STEP, width);
  const copy = (source: object, destination: object) => ({ copyPaste: { source, destination, pasteType: 'PASTE_NORMAL' } });
  await batch(id, [copy(top, temp), copy(found, top), copy(temp, found), ...wipe(temp, rgb('#ffffff'))]);
});

// ---------- criação de cartões (CardsBase / LayoutAutoAjuste) ----------
const HEIGHTS = [26, 18, 24, 18, 24, 8];
// [linha do cartão, coluna inicial, largura] dos campos de texto que crescem
const LONG = [[0, 2, 9], [2, 2, 7], [2, 9, 2], [4, 2, 5], [0, 12, 10], [2, 12, 3], [2, 15, 5], [2, 20, 2]];
export function cardHeights(widths: number[], values: Record<string, Value>) {
  const h = [...HEIGHTS];
  for (const [off, col, span] of LONG) {
    const text = String(values[`${off}:${col}`] ?? '');
    if (!text) continue;
    const px = widths.slice(col - 1, col - 1 + span).reduce((a, b) => a + b, 0);
    const perLine = Math.max(Math.floor(Math.max(px - 14, 20) / 6.2), 1);
    const lines = text.split('\n').reduce((n, p) => n + Math.max(Math.ceil(p.length / perLine), 1), 0);
    h[off] = Math.max(h[off], lines * 17 + 8, 22);
  }
  return h;
}

/** Copia o molde de Utils para os primeiros espaços livres e preenche, tudo num único batchUpdate. `fields`: [linha, coluna, valor] */
async function addCards(id: string, kind: 'hab' | 'item', list: [number, number, Value][][]) {
  const [[cards], t] = await Promise.all([read(id, [`Ficha!B${CARD0}:U`]), tabs(id)]);
  const [col, width, mold] = kind === 'hab' ? [2, 9, 2] : [12, 10, 10];
  const f = t.Ficha, requests: object[] = [];
  const cell = (v: Value) => v === '' || v == null ? {} : { userEnteredValue: typeof v === 'number' ? { numberValue: v } : typeof v === 'boolean' ? { boolValue: v } : { stringValue: String(v) } };
  let i = 0, last = f.rows;
  for (const fields of list) {
    while (str(cards[i]?.[col - 2])) i += STEP;
    const row = CARD0 + i, end = row + STEP - 1;
    i += STEP;
    if (end > last) { requests.push({ appendDimension: { sheetId: f.sheetId, dimension: 'ROWS', length: end - last } }); last = end; }
    requests.push({ copyPaste: { source: range(t.Utils.sheetId, mold, 14, 5, width), destination: range(f.sheetId, row, col, 5, width), pasteType: 'PASTE_NORMAL' } });
    cardHeights(f.widths, Object.fromEntries(fields.map(([off, c, v]) => [`${off}:${c}`, v]))).forEach((pixelSize, n) => requests.push({ updateDimensionProperties: {
      range: { sheetId: f.sheetId, dimension: 'ROWS', startIndex: row - 1 + n, endIndex: row + n }, properties: { pixelSize }, fields: 'pixelSize' } }));
    if (kind === 'hab') requests.push(checkbox(range(f.sheetId, row + 4, 7, 1, 1)));
    fields.forEach(([off, c, v]) => requests.push({ updateCells: { range: range(f.sheetId, row + off, c, 1, 1), fields: 'userEnteredValue', rows: [{ values: [cell(v)] }] } }));
  }
  if (requests.length) await batch(id, requests);
}

export type NewItem = Omit<Item, 'row'>;
export const createItem = (id: string, item: NewItem) => enqueue(async () => {
  const name = str(item.name);
  if (!name) throw new Error('Dê um nome ao item.');
  const [cards] = await read(id, [`Ficha!B${CARD0}:U`]);
  if (parseCards(cards).items.some(i => i.name === name)) throw new Error(`Já existe um item chamado "${name}".`);
  await addCards(id, 'item', [ITEM_CELLS.map(([k, off, col]) => [off, a1(col + '1').c + 1, item[k]])]);
});

// ---------- habilidades (Habilidades_.gs) ----------
export const abilityKey = (it: { nome: string; origemTexto: string }) => `${it.nome}|${it.origemTexto}`;

/** habSemEscolha_: disponíveis em que não há o que decidir */
export function noChoice({ ctx, items, res }: ReturnType<typeof evaluate>) {
  const cotas = res.cotas, prof = rg_norm_(ctx.prof);
  const free = items.filter((i: any) => i.status === 'disponivel');
  const names = new Set(free.map((i: any) => i.nome)), group: Record<string, number> = {};
  const chain = (i: any) => i.tipo === 'Classe' || i.tipo === 'Trilha';
  free.filter(chain).forEach((i: any) => { group[i.origemTexto + '|' + i.nivel] = (group[i.origemTexto + '|' + i.nivel] || 0) + 1; });
  const count = (tipo: string) => free.filter((i: any) => i.tipo === tipo).length;
  return free.filter((it: any) => {
    if (ctx.exclusivas.some(([a, b]) => (it.nome === a && names.has(b)) || (it.nome === b && names.has(a)))) return false;
    if (chain(it)) return it.nivel != null && group[it.origemTexto + '|' + it.nivel] === 1;
    if (it.tipo === 'Classe menor') return count(it.tipo) <= cotas.menor[1] - cotas.menor[0];
    if (it.tipo === 'Truque') return count(it.tipo) <= cotas.truque[1] - cotas.truque[0];
    if (it.tipo === 'Profissão') return rg_norm_(it.det) === prof;
    return it.tipo === 'Raça' || it.tipo === 'Haki';
  });
}

const abilityFields = (it: any): [number, number, Value][] => [[0, 2, it.nome], [2, 2, it.efeito], [2, 9, it.acao], [3, 2, it.tipo === 'Akuma no Mi' ? 'Slots por uso' : 'Efeito extra'],
  [4, 2, it.extra], [4, 9, it.custo], [4, 10, it.origemTexto], [4, 7, false]];

/** Ficha com as habilidades já na tela, antes da planilha responder (row 0 = ainda gravando). */
export const grant = (f: Ficha, list: any[]): Ficha => ({ ...f, cards: [...f.cards], abilities: [...f.abilities, ...list.map(it => ({
  row: 0, name: str(it.nome), effect: str(it.efeito), action: str(it.acao), extra: str(it.extra), cost: str(it.custo), origin: str(it.origemTexto) }))] });

/** Todas as habilidades sem escolha, incluindo as que se liberam em sequência. */
export function planAll(f: Ficha, db: Db) {
  const picked: any[] = [];
  for (let round = 0, now = f; round < 8; round++) {
    const e = evaluate(now, db);
    const have = new Set(e.ctx.possuidas.map(p => p.nome));
    const next = noChoice(e).filter((i: any) => !have.has(i.nome) && !!have.add(i.nome));
    if (!next.length) break;
    picked.push(...next);
    now = grant(now, next);
  }
  return picked;
}

export const addAbility = (id: string, key: string) => enqueue(async () => {
  const db = await loadDb(id);
  const e = evaluate(await loadFicha(id), db);
  const it = e.items.find((x: any) => abilityKey(x) === key);
  if (!it) throw new Error('Habilidade não encontrada.');
  if (it.status !== 'disponivel') throw new Error(it.status === 'possuida' ? 'Você já tem esta habilidade.' : it.motivo || 'Habilidade indisponível.');
  if (e.ctx.possuidas.some(p => p.nome === it.nome)) throw new Error(`"${it.nome}" já está na ficha.`);
  await addCards(id, 'hab', [abilityFields(it)]);
  await updatePending(id);
  return `"${it.nome}" adicionada.`;
});

export const addAllNoChoice = (id: string) => enqueue(async () => {
  const db = await loadDb(id);
  const list = planAll(await loadFicha(id), db);
  await addCards(id, 'hab', list.map(abilityFields));
  await updatePending(id);
  return `${list.length} habilidade(s) adicionada(s).`;
});

/** Parte rolável do campo Dano ("2d6 + 3 cortante" → "2d6+3"); vazio se não houver dado. */
export const dadosDe = (dano: string) => /\d*d\d+(\s*[+-]\s*(\d*d\d+|\d+))*/i.exec(dano)?.[0].replace(/\s/g, '').toLowerCase() ?? '';

/** Resistência da raça na aba "Res raças" da planilha Dados (link em Utils!B31). */
export async function resistenciaDaRaca(link: string, raca: string) {
  const dados = /\/d\/([\w-]{15,})/.exec(link)?.[1];
  if (!dados) throw new Error('Falta o link da planilha Dados (⚙ Configurações).');
  let p = resistencias.get(dados);
  if (!p) {
    resistencias.set(dados, p = read(dados, ["'Res raças'!A2:B"]).then(r => r[0]));
    p.catch(() => resistencias.delete(dados));
  }
  const limpo = (v: unknown) => str(v).toLowerCase();
  return (await p).filter(l => limpo(l[0]) === limpo(raca)).map(l => str(l[1])).filter(Boolean).join(' · ');
}

/** Título curto das árvores (fica aqui para o canvas poder carregar sob demanda). */
export const resumo = (e: ReturnType<typeof evaluate>) => `Nível ${String(e.ctx.nivel)}${e.ctx.fruta ? ` · ${e.ctx.pontosSobra} pt de Akuma` : ''}`;

// ---------- atalho p<atributo> nos efeitos: "pforça -2" vale para todas as perícias de Força ----------
// Quem soma os efeitos é a planilha (BONUS_TEXTO), então o atalho entra na fórmula do total de cada perícia.
const ATALHO = new RegExp(`\\bp(${ATRIBUTOS.map(norm).join('|')})\\b`);
export const usaAtalho = (efeito: string) => ATALHO.test(norm(efeito));
/** [coluna do total (1 = A), coluna do nome, linha do atributo, última perícia] */
const PERICIAS_FICHA = [...[[9, 13], [14, 18], [19, 21], [22, 25]].map(r => [3, 'B', r[0], r[1]] as const),
  ...[[9, 15], [16, 20], [21, 27]].map(r => [20, 'U', r[0], r[1]] as const)];
const semAcento = (x: string, s: string) => ['a:áàâã', 'e:éê', 'i:í', 'o:óôõ', 'u:ú', 'c:ç']
  .reduce((f, par) => `REGEXREPLACE(${f}${s}"[${par.slice(2)}]"${s}"${par[0]}")`, `LOWER(${x})`);
/** Fórmula com o termo do atalho; `undefined` se não é a fórmula esperada. Usa o separador que a planilha já usa. */
export function comAtalho(formula: string, nome: string, linha: number) {
  if (!formula.includes('BONUS_TEXTO(')) return undefined;
  if (formula.includes('"p"&')) return formula;
  const s = formula.includes(';') ? ';' : ',';
  return `${formula}+BONUS_TEXTO(${semAcento('$I$31', s)}${s}${semAcento(`"p"&$${nome}$${linha}`, s)})`;
}
export const instalarAtalho = (id: string) => enqueue(async () => {
  const [r, t] = await Promise.all([grid(id, 'Ficha!A9:U27', 'sheets.data.rowData.values.userEnteredValue.formulaValue'), tabs(id)]);
  const linhas = r.sheets[0].data[0].rowData ?? [];
  let achadas = 0;
  const trocas: object[] = [];
  for (const [col, nome, cabeca, ultima] of PERICIAS_FICHA)
    for (let row = cabeca + 1; row <= ultima; row++) {
      const atual: string = linhas[row - 9]?.values?.[col - 1]?.userEnteredValue?.formulaValue ?? '';
      const nova = comAtalho(atual, nome, cabeca);
      if (nova) achadas++;
      if (nova && nova !== atual) trocas.push({ updateCells: { range: range(t.Ficha.sheetId, row, col, 1, 1), fields: 'userEnteredValue',
        rows: [{ values: [{ userEnteredValue: { formulaValue: nova } }] }] } });
    }
  if (!achadas) throw new Error('Não reconheci as fórmulas das perícias; o atalho p<atributo> não foi ativado.');
  if (trocas.length) await batch(id, trocas);
  return trocas.length;
});

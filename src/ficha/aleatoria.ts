/** Distribuição aleatória de atributos e perícias numa ficha em branco. */
import { put, read } from '../google/sheets';
import { a1, clearDb, loadDb, num, str, updatePending, type Db } from './model';
import { norm } from '../mesa/model';

// [primeira linha (o atributo), última linha] — esquerda: base D, distribuído E; direita: base S, distribuído R
const BLOCOS = [...[[9, 13], [14, 18], [19, 21], [22, 25]].map(r => ['D', 'E', ...r] as const),
  ...[[9, 15], [16, 20], [21, 27]].map(r => ['S', 'R', ...r] as const)];

/** `ordem`: prioridade na ficha otimizada (menor primeiro; sem ela, entra por último) */
export interface Vaga { ref: string; base: number; ordem?: number }

/** Um ponto por vez, numa vaga sorteada que ainda esteja abaixo do limite. */
export function distribuir(vagas: Vaga[], pontos: number, limite: number, random = Math.random) {
  const out = new Map(vagas.map(v => [v.ref, 0]));
  for (let p = 0; p < pontos; p++) {
    const livres = vagas.filter(v => v.base + out.get(v.ref)! < limite);
    if (!livres.length) break;
    const melhor = Math.min(...livres.map(v => v.ordem ?? 9)), fila = livres.filter(v => (v.ordem ?? 9) === melhor);
    const { ref } = fila[Math.floor(random() * fila.length)];
    out.set(ref, out.get(ref)! + 1);
  }
  return out;
}

export const CAMPOS = [['Profissão', 'Profissões'], ['Classe', 'Classes'], ['Raça', 'Raças'], ['Tipo de corpo', 'Corpos']] as const;
export const nomes = (db: Db, t: keyof Db) => db[t].rows.map(r => str(r[0])).filter(n => n && n !== 'Nenhum');
export const regra = (db: Db, k: string) => num(db.Regras.rows.find(r => r[2] === k)?.[1]) || 10;
export const trilhasDa = (db: Db, classe: string) => db.Trilhas.rows.filter(r => str(r[1]) === classe).map(r => str(r[0]));

/** [Profissão, Classe, Raça, Corpo, Trilha]; vazio = sortear */
export interface Opcoes { escolhas?: string[]; otimizada?: boolean }

/** Sorteia o que não foi escolhido e decide o destino de cada bônus. */
export function escolher(db: Db, nivel: number, { escolhas = [], otimizada }: Opcoes, random = Math.random) {
  const um = (l: string[]) => l[Math.floor(random() * l.length)] ?? '';
  const sel = CAMPOS.map(([, t], i) => escolhas[i] || um(nomes(db, t)));
  sel[4] = nivel >= regra(db, 'trilha_nivel_min') ? escolhas[4] || um(trilhasDa(db, sel[1])) : '';

  const linha = (t: keyof Db, nome: string) => db[t].rows.find(r => str(r[0]) === nome);
  const lista = (v: unknown) => str(v).split(',').map(x => x.trim()).filter(x => x && x !== 'Nenhum');
  // prioridades da ficha otimizada: tudo o que a Classe favorece, depois a Raça, depois a Profissão
  const niveis = otimizada ? [['Classes', sel[1]], ['Raças', sel[2]], ['Profissões', sel[0]]].map(([t, n]) => {
    const r = linha(t as keyof Db, n);
    return db[t as keyof Db].h.flatMap((h, c) => /^(Atributo \+|Perícia \+)/.test(str(h)) ? lista(r?.[c]).map(norm) : []);
  }) : [];
  const ordem = (nome: string) => { const i = niveis.findIndex(n => n.includes(norm(nome))); return i < 0 ? 9 : i; };

  const origens = ['Profissão', 'Classe', 'Raça', 'Tipo de corpo'];
  const usados: string[] = [];
  const aloc = db['Bônus'].rows.map(r => {
    const origem = str(r[1]), valor = num(r[3]), tabela = str(r[4]) as keyof Db, col = str(r[5]);
    let opcoes = lista(linha(tabela, sel[origens.indexOf(origem)])?.[db[tabela].h.indexOf(col)]);
    // os +2 de raça não repetem a mesma perícia
    const repete = origem === 'Raça' && valor === 2;
    if (repete) opcoes = opcoes.filter(o => !usados.includes(o));
    if (otimizada && opcoes.length) {
      // bônus vai para o mais prioritário; penalidade, para o menos
      const alvo = (valor < 0 ? Math.max : Math.min)(...opcoes.map(ordem));
      opcoes = opcoes.filter(o => ordem(o) === alvo);
    }
    const escolhida = um(opcoes);
    if (repete) usados.push(escolhida);
    return escolhida;
  });
  return { sel, aloc, ordem };
}

export async function aleatorizar(id: string, nivel: number, nome: string, opcoes: Opcoes = {}) {
  const faixa = 'Ficha!A1:X44';
  const ler = async () => {
    const [g] = await read(id, [faixa]);
    return (ref: string) => { const p = a1(ref); return g[p.r]?.[p.c] ?? ''; };
  };
  const antes = await ler();
  // nunca embaralha uma ficha que já tem pontos distribuídos
  if (num(antes('D30')) || num(antes('D31'))) throw new Error('Essa ficha já tem pontos distribuídos. Use uma cópia nova do modelo.');
  const db = await loadDb(id);
  if (!nomes(db, 'Classes').length) { clearDb(); throw new Error('A cópia ainda não lê a base de dados. Abra a planilha, clique em “Permitir acesso” no #REF! e tente de novo.'); }
  const { sel, aloc, ordem } = escolher(db, nivel, opcoes);
  await put(id, [{ range: 'Ficha!D28', values: [[nivel]] }, ...(nome ? [{ range: 'Ficha!B2', values: [[nome]] }] : []),
    { range: 'Utils!B2:B6', values: sel.map(x => [x]) }, { range: 'Utils!C13:C28', values: Array.from({ length: 16 }, (_, i) => [aloc[i] ?? '']) }]);

  const at = await ler();   // as fórmulas já recalcularam para o novo nível
  const [[niveis]] = await read(id, ['db_Niveis!A2']);
  if (typeof at('C30') !== 'number' || typeof at('C31') !== 'number' || str(niveis?.[0]).startsWith('#') || !niveis)
    throw new Error('A cópia ainda não lê a base de dados. Abra a planilha, clique em “Permitir acesso” no #REF! e tente de novo.');

  const atributos: Vaga[] = [], pericias: Vaga[] = [];
  for (const [base, col, de, ate] of BLOCOS) for (let r = de; r <= ate; r++)
    (r === de ? atributos : pericias).push({ ref: `${col}${r}`, base: num(at(`${base}${r}`)), ordem: ordem(str(at(`${col === 'E' ? 'B' : 'U'}${r}`))) });
  const a = distribuir(atributos, num(at('C30')), num(at('X2')) || 99);
  const p = distribuir(pericias, num(at('C31')), num(at('X3')) || 99);
  await put(id, [...a, ...p].map(([ref, v]) => ({ range: `Ficha!${ref}`, values: [[v]] })));
  await updatePending(id);
}

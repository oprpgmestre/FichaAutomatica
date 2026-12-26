/** Distribuição aleatória de atributos e perícias numa ficha em branco. */
import { put, read } from '../google/sheets';
import { a1, num, str, updatePending } from './model';

// [primeira linha (o atributo), última linha] — esquerda: base D, distribuído E; direita: base S, distribuído R
const BLOCOS = [...[[9, 13], [14, 18], [19, 21], [22, 25]].map(r => ['D', 'E', ...r] as const),
  ...[[9, 15], [16, 20], [21, 27]].map(r => ['S', 'R', ...r] as const)];

export interface Vaga { ref: string; base: number }

/** Um ponto por vez, numa vaga sorteada que ainda esteja abaixo do limite. */
export function distribuir(vagas: Vaga[], pontos: number, limite: number, random = Math.random) {
  const out = new Map(vagas.map(v => [v.ref, 0]));
  for (let p = 0; p < pontos; p++) {
    const livres = vagas.filter(v => v.base + out.get(v.ref)! < limite);
    if (!livres.length) break;
    const { ref } = livres[Math.floor(random() * livres.length)];
    out.set(ref, out.get(ref)! + 1);
  }
  return out;
}

export async function aleatorizar(id: string, nivel: number, nome: string) {
  const faixa = 'Ficha!A1:X44';
  const ler = async () => {
    const [g] = await read(id, [faixa]);
    return (ref: string) => { const p = a1(ref); return g[p.r]?.[p.c] ?? ''; };
  };
  const antes = await ler();
  // nunca embaralha uma ficha que já tem pontos distribuídos
  if (num(antes('D30')) || num(antes('D31'))) throw new Error('Essa ficha já tem pontos distribuídos. Use uma cópia nova do modelo.');
  await put(id, [{ range: 'Ficha!D28', values: [[nivel]] }, ...(nome ? [{ range: 'Ficha!B2', values: [[nome]] }] : [])]);

  const at = await ler();   // as fórmulas já recalcularam para o novo nível
  const [[niveis]] = await read(id, ['db_Niveis!A2']);
  if (typeof at('C30') !== 'number' || typeof at('C31') !== 'number' || str(niveis?.[0]).startsWith('#') || !niveis)
    throw new Error('A cópia ainda não lê a base de dados. Abra a planilha, clique em “Permitir acesso” no #REF! e tente de novo.');

  const atributos: Vaga[] = [], pericias: Vaga[] = [];
  for (const [base, col, de, ate] of BLOCOS) for (let r = de; r <= ate; r++)
    (r === de ? atributos : pericias).push({ ref: `${col}${r}`, base: num(at(`${base}${r}`)) });
  const a = distribuir(atributos, num(at('C30')), num(at('X2')) || 99);
  const p = distribuir(pericias, num(at('C31')), num(at('X3')) || 99);
  await put(id, [...a, ...p].map(([ref, v]) => ({ range: `Ficha!${ref}`, values: [[v]] })));
  await updatePending(id);
}

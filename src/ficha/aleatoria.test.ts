import { expect, test } from 'vitest';
import { distribuir, escolher } from './aleatoria';
import type { Db } from './model';

test('gasta todos os pontos sem passar do limite', () => {
  const vagas = [{ ref: 'E9', base: 1 }, { ref: 'E14', base: 0 }, { ref: 'R9', base: 3 }];
  const out = distribuir(vagas, 3, 3);
  expect([...out.values()].reduce((a, b) => a + b)).toBe(3);
  vagas.forEach(v => expect(v.base + out.get(v.ref)!).toBeLessThanOrEqual(3));
  expect([...distribuir(vagas, 99, 3).values()]).toEqual([2, 3, 0]);
});

test('escolhas: respeita o que foi fixado e otimiza na ordem Classe, Raça, Profissão', () => {
  const t = (h: string[], ...rows: (string | number)[][]) => ({ h, rows });
  const db = {
    Regras: t([], ['', 10, 'trilha_nivel_min']),
    'Profissões': t(['Profissão', 'x', 'Atributo +1', 'Perícia +2'], ['Caçador', '', 'Sabedoria', 'Sobrevivência']),
    Classes: t(['Classe', 'Atributo +1 (A)', 'Perícia +2 (1)'], ['Guerreiro', 'Força, Destreza', 'Lutar'], ['Ladino', 'Agilidade', 'Reflexos']),
    'Raças': t(['Raça', 'Atributo +1 (A)', 'Atributo -1'], ['Gigante', 'Vigor, Força', 'Força, Carisma']),
    Corpos: t(['Corpo'], ['Corpo 1']), Trilhas: t(['Trilha', 'Classe'], ['Espadachim', 'Guerreiro']),
    'Bônus': t([], [1, 'Classe', '', 1, 'Classes', 'Atributo +1 (A)'], [2, 'Raça', '', 1, 'Raças', 'Atributo +1 (A)'], [3, 'Raça', '', -1, 'Raças', 'Atributo -1'])
  } as unknown as Db;
  const r = escolher(db, 10, { escolhas: ['', 'Guerreiro'], otimizada: true });
  expect(r.sel).toEqual(['Caçador', 'Guerreiro', 'Gigante', 'Corpo 1', 'Espadachim']);
  expect(r.aloc[1]).toBe('Força');     // bônus da raça reforça a classe
  expect(r.aloc[2]).toBe('Carisma');   // penalidade cai fora das prioridades
  expect([r.ordem('lutar'), r.ordem('Vigor'), r.ordem('Sabedoria'), r.ordem('Carisma')]).toEqual([0, 1, 2, 9]);
  expect(escolher(db, 5, {}).sel[4]).toBe('');
  const out = distribuir([{ ref: 'a', base: 0, ordem: 1 }, { ref: 'b', base: 0, ordem: 0 }, { ref: 'c', base: 0 }], 4, 3);
  expect([...out.values()]).toEqual([1, 3, 0]);
});

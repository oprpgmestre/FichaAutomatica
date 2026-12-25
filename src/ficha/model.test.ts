import { expect, test } from 'vitest';
import { a1, parseCards } from './model';
import { rg_avaliar_, rg_montarBanco_ } from '../rules/regras';

test('endereços e cartões', () => {
  expect(a1('U44')).toEqual({ r: 43, c: 20 });
  const rows = Array.from({ length: 6 }, () => Array(20).fill(''));
  rows[0][0] = 'Soco'; rows[4][8] = 'Classe (X)'; rows[0][10] = 'Espada'; rows[4][11] = '1d6'; rows[4][17] = 2;
  const { abilities, items } = parseCards(rows);
  expect(abilities[0]).toMatchObject({ row: 46, name: 'Soco', origin: 'Classe (X)' });
  expect(items[0]).toMatchObject({ name: 'Espada', dano: '1d6', peso: 2 });
});
test('motor de regras carregado', () => {
  const items = rg_montarBanco_({ classe: [['X', 'Soco', 'e', '-', 'Ação', '1 PE', 1]] });
  const res = rg_avaliar_({ nivel: 1, cls: 'X', r: {}, marcos: {}, attrs: {} }, items, []);
  expect(res.pendencia).toContain('1 de classe');
});

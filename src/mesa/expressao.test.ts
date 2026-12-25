import { expect, it } from 'vitest';
import { expressao } from './model';

it('monta o teste como a fórmula da ficha', () => {
  expect(expressao(2, 0, false)).toBe('d20+2d4');
  expect(expressao(3, 2, true)).toBe('d20+3d6+2');
  expect(expressao(-1, -2, false)).toBe('d20-1d4-2');
  expect(expressao(0, 0, true)).toBe('d20');
});

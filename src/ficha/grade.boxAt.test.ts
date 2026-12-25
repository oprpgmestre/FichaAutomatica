import { expect, it } from 'vitest';
import { boxAt } from './grade';

const grid = { left: 10, top: 100, width: 360 };   // células de 60px

it('encaixa pelo canto do item arrastado e não sai da grade', () => {
  expect(boxAt(10 + 150, 100 + 80, grid, { w: 2, h: 1 }, { x: 90, y: 30 })).toEqual({ x: 1, y: 1, w: 2, h: 1 });
  expect(boxAt(900, 0, grid, { w: 2, h: 2 }, { x: 0, y: 0 })).toEqual({ x: 4, y: 0, w: 2, h: 2 });
});

it('vindo de um slot, usa a célula sob o ponteiro', () => {
  expect(boxAt(10 + 179, 100 + 61, grid, { w: 1, h: 1 })).toEqual({ x: 2, y: 1, w: 1, h: 1 });
});

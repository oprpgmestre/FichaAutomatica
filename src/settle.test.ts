import { expect, it } from 'vitest';
import { settle } from './settle';

const b = (key: string, x: number, y: number, w = .5, h = 100) => ({ key, pos: [x, y, w] as [number, number, number], h });

it('lado a lado fica como está; quem colide desce', () => {
  expect(settle([b('a', 0, 0), b('c', .5, 0), b('d', 0, 50)], 400, 8)).toEqual({ a: [0, 0, .5], c: [.5, 0, .5], d: [0, 108, .5] });
});

it('o bloco solto fica onde caiu e o outro abre espaço', () => {
  expect(settle([b('a', 0, 0), b('solto', 0, 40)], 400, 8, 'solto')).toEqual({ solto: [0, 40, .5], a: [0, 148, .5] });
});

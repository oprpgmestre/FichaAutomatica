import { expect, test } from 'vitest';
import { distribuir } from './aleatoria';

test('gasta todos os pontos sem passar do limite', () => {
  const vagas = [{ ref: 'E9', base: 1 }, { ref: 'E14', base: 0 }, { ref: 'R9', base: 3 }];
  const out = distribuir(vagas, 3, 3);
  expect([...out.values()].reduce((a, b) => a + b)).toBe(3);
  vagas.forEach(v => expect(v.base + out.get(v.ref)!).toBeLessThanOrEqual(3));
  expect([...distribuir(vagas, 99, 3).values()]).toEqual([2, 3, 0]);
});

import { describe, expect, it } from 'vitest';
import { focado, modDados, rollDetail } from './ui';

describe('dados', () => {
  it('marca crítico e falha pelo d20 natural e soma modificadores', () => {
    expect(rollDetail('d20+2d4+3', () => .999)).toMatchObject({ total: 31, crit: true, fumble: false });
    expect(rollDetail('d20-1d4-1', () => 0)).toMatchObject({ total: -1, crit: false, fumble: true });
    expect(rollDetail('1d4', () => 0)).toMatchObject({ total: 1, fumble: false });
  });
});

describe('Foco', () => {
  const seq = (...v: number[]) => () => v.shift()!;
  it('re-rola o d20 enquanto sair 2 a 5', () => {
    expect(rollDetail('d20+1d4', seq(.1, .2, .1, .999, 0), true)).toMatchObject({ total: 21, detail: 'd20[3→5→3→20] +d4[1]', crit: true, dice: [{ old: [3, 5, 3], value: 20 }, { faces: 4, value: 1 }] });
    expect(rollDetail('d20', seq(.26), true).total).toBe(6);
    expect(rollDetail('d20', seq(0), true).fumble).toBe(true);
    expect(rollDetail('d20', seq(.1)).total).toBe(3);
  });
  it('só vale no nível 10+ e para o atributo listado', () => {
    expect(focado('Vigor e Força', 10, 'FORÇA')).toBe(true);
    expect(focado('Vigor, Força', 9, 'Força')).toBe(false);
    expect(focado('Vigor, Força', 12, 'Agilidade')).toBe(false);
  });
});

it('crítico e furtivo multiplicam a quantidade de dados, arredondando para baixo', () => {
  expect(modDados('3d6', 1.5)).toBe('4d6');
  expect(modDados('3d6', 2 * 1.5)).toBe('9d6');
  expect(modDados('6d6+1d4+2', 2, -1)).toBe('12d6+2d4+2-1');
});

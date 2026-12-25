import { describe, expect, it } from 'vitest';
import { rollDetail } from './ui';

describe('dados', () => {
  it('marca crítico e falha pelo d20 natural e soma modificadores', () => {
    expect(rollDetail('d20+2d4+3', () => .999)).toMatchObject({ total: 31, crit: true, fumble: false });
    expect(rollDetail('d20-1d4-1', () => 0)).toMatchObject({ total: -1, crit: false, fumble: true });
    expect(rollDetail('1d4', () => 0)).toMatchObject({ total: 1, fumble: false });
  });
});

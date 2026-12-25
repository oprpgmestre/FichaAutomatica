import { describe, expect, it } from 'vitest';
import { derivar, mix, PADRAO } from './cores';

describe('cores da planilha', () => {
  it('reproduz os tons derivados do script', () => {
    expect(mix('#000000', '#ffffff', .5)).toBe('#808080');
    expect(derivar(PADRAO).slice(4)).toEqual(['#413a25', '#29344b', '#795f1a']);
  });
});

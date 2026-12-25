import { describe, expect, it } from 'vitest';
import { arrange, fits } from './grade';

describe('grade do inventário', () => {
  it('não sobrepõe e respeita posições salvas', () => {
    const items = [{ key: 'a', peso: 10 }, { key: 'b', peso: 2 }, { key: 'c', peso: 0 }];
    const out = arrange(items, { c: { x: 0, y: 0, w: 1, h: 1 } });
    expect(out.c).toEqual({ x: 0, y: 0, w: 1, h: 1 });
    expect(out.a).toEqual({ x: 1, y: 0, w: 3, h: 2 });
    for (const k of Object.keys(out)) expect(fits(out[k], Object.keys(out).filter(o => o !== k).map(o => out[o]))).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { COLS, comPendentes, pedir, retirar, interpretar, lerBloco, teste } from './model';

describe('mesa', () => {
  it('mantém o layout A..BD', () => {
    expect(COLS.length).toBe(56);
    expect([COLS[17], COLS[54], COLS[55]]).toEqual(['id', 'nivel', 'grupo']);
  });
  it('monta o teste e interpreta pedidos', () => {
    expect(teste({ 'FORÇA': 2, Lutar: 3, nivel: 9 }, 'Lutar', 10)).toBe('d20+2d4+3');
    expect(teste({ 'FORÇA': 2, Lutar: -1, nivel: 10 }, 'Lutar', 10)).toBe('d20+2d6-1');
    expect(interpretar('vida -5, PE =3')).toEqual([{ chave: 'vida', soma: true, valor: -5 }, { chave: 'pe', soma: false, valor: 3 }]);
  });
  it('lê o bloco da ficha', () => {
    const g: any[][] = Array.from({ length: 40 }, () => Array(20).fill(''));
    const set = (l: number, c: string, v: unknown) => { g[l - 1][c.charCodeAt(0) - 66] = v; };
    set(9, 'I', 'Vida'); set(9, 'K', 7); set(9, 'L', 10); set(28, 'B', 'Nível atual'); set(28, 'D', 4); set(15, 'I', 'Defesa'); set(16, 'I', 12);
    expect(lerBloco(g, 'Arquivo')).toMatchObject({ nome: 'Arquivo', vida: 7, vidaMax: 10, nivel: 4, defesa: 12 });
  });
});

describe('status otimista', () => {
  it('junta cliques, mostra na hora e envia a diferença', () => {
    const regs = [{ id: 'a', vida: 2, pe: 3 }];
    pedir(regs, ['a'], interpretar('vida -5'));
    pedir(comPendentes(regs), ['a'], interpretar('vida +3, pe =1'));
    expect(comPendentes(regs)[0]).toMatchObject({ vida: 3, pe: 1 });
    const { lote, fim } = retirar();
    expect(lote.get('a')).toEqual([{ chave: 'vida', soma: true, valor: 1 }, { chave: 'pe', soma: false, valor: 1 }]);
    fim();
    expect(comPendentes(regs)).toBe(regs);
  });
});

import { expect, it } from 'vitest';
import { layout } from './arvoreLayout';

const hab = (nome: string, tipo: string, extra: object = {}) =>
  ({ nome, tipo, det: 'x', origemTexto: tipo, status: 'disponivel', nivel: null, pre: '', ...extra });
const names = (r: ReturnType<typeof layout>) => r.nodes.filter(n => n.kind === 'skill').map(n => n.text);

it('oculta grupos sem nada para pegar e mantém o contexto dos demais', () => {
  const r = layout([hab('a', 'Trilha', { nivel: 10, status: 'possuida' }), hab('b', 'Trilha', { nivel: 15 }),
    hab('c', 'Raça', { status: 'bloqueada' }), hab('d', 'Truque', { status: 'fora' })], {}, false);
  expect(names(r)).toEqual(['a', 'b']);
  expect(r.links).toEqual([{ source: 'a|Trilha', target: 'b|Trilha' }]);
});

it('antigas só com o toggle', () => {
  const list = [hab('nova', 'Classe', { nivel: 1 }), hab('velha', 'Classe', { legado: true })];
  expect(names(layout(list, {}, false))).toEqual(['nova']);
  expect(names(layout(list, {}, true))).toEqual(['nova', 'velha']);
});

it('liga a Akuma pelo pré-requisito', () => {
  const r = layout([hab('base', 'Akuma no Mi'), hab('filha', 'Akuma no Mi', { pre: 'base' }), hab('solta', 'Akuma no Mi')], {}, false);
  expect(names(r).sort()).toEqual(['base', 'filha', 'solta']);
  expect(r.links).toEqual([{ source: 'base|Akuma no Mi', target: 'filha|Akuma no Mi' }]);
});

it('laço de tripulação: só o escolhido, até pedir todos', () => {
  const list = [hab('meu', 'Laço de tripulação', { status: 'possuida' }), hab('outro', 'Laço de tripulação')];
  expect(names(layout(list, {}, false))).toEqual(['meu']);
  expect(names(layout(list, {}, false, true))).toEqual(['meu', 'outro']);
  expect(names(layout([list[1]], {}, false))).toEqual([]);
});

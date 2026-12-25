import { expect, it } from 'vitest';
import { HUB, layout, NODE, withOwnCards } from './arvoreLayout';

const hab = (nome: string, tipo: string, extra: object = {}) =>
  ({ nome, tipo, det: 'x', origemTexto: tipo, status: 'disponivel', nivel: null, pre: '', ...extra });
const names = (r: ReturnType<typeof layout>) => r.nodes.filter(n => n.kind === 'skill').map(n => n.text).sort();

it('mostra possuídas e compráveis, oculta o resto', () => {
  const r = layout([hab('a', 'Trilha', { nivel: 10, status: 'possuida' }), hab('b', 'Trilha', { nivel: 15 }),
    hab('c', 'Raça', { status: 'bloqueada' }), hab('d', 'Truque', { status: 'fora' }), hab('e', 'Truque', { status: 'possuida' })], {}, false);
  expect(names(r)).toEqual(['a', 'b', 'e']);
  expect(r.links).toContainEqual({ source: 'a|Trilha', target: 'b|Trilha' });
});

it('antigas e laços compráveis só quando pedidos; possuídas sempre', () => {
  const list = [hab('nova', 'Classe', { nivel: 1 }), hab('velha', 'Classe', { legado: true }), hab('minha', 'Classe', { status: 'possuida' }),
    hab('meu laço', 'Laço de tripulação', { status: 'possuida' }), hab('outro laço', 'Laço de tripulação')];
  expect(names(layout(list, {}, false))).toEqual(['meu laço', 'minha', 'nova']);
  expect(names(layout(list, {}, true, true))).toEqual(['meu laço', 'minha', 'nova', 'outro laço', 'velha']);
});

it('liga a Akuma pelo pré-requisito e aguenta ciclo', () => {
  const r = layout([hab('base', 'Akuma no Mi'), hab('filha', 'Akuma no Mi', { pre: 'base' })], {}, false);
  expect(r.links).toContainEqual({ source: 'base|Akuma no Mi', target: 'filha|Akuma no Mi' });
  expect(names(layout([hab('p', 'Akuma no Mi', { pre: 'q' }), hab('q', 'Akuma no Mi', { pre: 'p' })], {}, false))).toEqual(['p', 'q']);
});

it('cartão fora do banco ou repetido vai para Outras', () => {
  const card = (name: string, row: number) => ({ row, name, effect: '', action: '', cost: '', extra: '', origin: 'Truque' });
  const list = withOwnCards([hab('a', 'Truque', { status: 'possuida' })], [card('a', 45), card('a', 51), card('caseira', 57)]);
  const r = layout(list, {}, false);
  expect(names(r)).toEqual(['a', 'a', 'caseira']);
  expect(new Set(r.nodes.map(n => n.id)).size).toBe(r.nodes.length);
});

it('não sobrepõe nós', () => {
  const list = ['Classe', 'Classe menor', 'Truque', 'Akuma no Mi', 'Profissão'].flatMap(t => Array.from({ length: 30 }, (_, i) => hab(`${t}${i}`, t, { nivel: i % 4 })));
  const nodes = layout(list, {}, true).nodes.filter(n => n.kind !== 'root');
  const size = (k: string) => k === 'skill' ? NODE : HUB;
  const clash = nodes.some((a, i) => nodes.slice(i + 1).some(b =>
    Math.abs(a.x + size(a.kind).w / 2 - b.x - size(b.kind).w / 2) < (size(a.kind).w + size(b.kind).w) / 2 &&
    Math.abs(a.y + size(a.kind).h / 2 - b.y - size(b.kind).h / 2) < (size(a.kind).h + size(b.kind).h) / 2));
  expect(clash).toBe(false);
});

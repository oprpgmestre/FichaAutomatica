import { beforeEach, expect, test, vi } from 'vitest';
import { ConflictError, LIMIT, RETRY, SessionError, read, sheetId, write } from './sheets';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let cell: unknown;
let posts: any[];
beforeEach(() => {
  cell = 10; posts = []; RETRY.baseMs = 0; LIMIT.intervaloMs = 0;
  vi.stubGlobal('fetch', vi.fn(async (_u: string, o: RequestInit) => {
    if (o.method === 'POST') { const b = JSON.parse(o.body as string); posts.push(b); cell = b.data[0].values[0][0]; return json({}); }
    return json({ valueRanges: [cell === '' ? {} : { values: [[cell]] }] });
  }));
});

test('extrai o ID do link', () => {
  expect(sheetId('https://docs.google.com/spreadsheets/d/14O1eiexcbO841Dm2tlh/edit#gid=0')).toBe('14O1eiexcbO841Dm2tlh');
  expect(sheetId('qualquer coisa')).toBe('');
});
test('grava em fila e detecta conflito', async () => {
  await Promise.all([write('x', [{ range: 'A1', expected: 10, next: 9 }]), write('x', [{ range: 'A1', expected: 9, next: 8 }])]);
  expect(cell).toBe(8);
  expect(posts[0].valueInputOption).toBe('RAW');
  cell = 3;
  await expect(write('x', [{ range: 'A1', expected: 8, next: 7 }])).rejects.toBeInstanceOf(ConflictError);
  expect(cell).toBe(3);
});
test('célula vazia vale ""', async () => {
  cell = '';
  await write('x', [{ range: 'A1', expected: '', next: 1 }]);
  expect(cell).toBe(1);
});
test('repete em 429 e avisa sessão expirada', async () => {
  const f = vi.fn().mockResolvedValueOnce(json({}, 429)).mockResolvedValueOnce(json({ valueRanges: [{}] })).mockResolvedValueOnce(json({}, 401));
  vi.stubGlobal('fetch', f);
  expect(await read('x', ['A1'])).toEqual([[]]);
  await expect(read('x', ['A1'])).rejects.toBeInstanceOf(SessionError);
});
test('401 renova o token e repete a chamada', async () => {
  const auth = await import('./auth');
  const renew = vi.spyOn(auth, 'renew').mockResolvedValueOnce(true);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json({}, 401)).mockResolvedValueOnce(json({ valueRanges: [{}] })));
  expect(await read('x', ['A1'])).toEqual([[]]);
  expect(renew).toHaveBeenCalledOnce();
});
test('no máximo 3 leituras ao mesmo tempo', async () => {
  let agora = 0, pico = 0;
  vi.stubGlobal('fetch', async () => { pico = Math.max(pico, ++agora); await new Promise(r => setTimeout(r, 5)); agora--; return json({ valueRanges: [{}] }); });
  await Promise.all(Array.from({ length: 10 }, (_, i) => read('x', [`A${i + 1}`])));
  expect(pico).toBe(3);
});
test('leituras idênticas simultâneas viram uma requisição', async () => {
  let n = 0;
  vi.stubGlobal('fetch', async () => { n++; return json({ valueRanges: [{}] }); });
  await Promise.all([read('x', ['B1']), read('x', ['B1'])]);
  expect(n).toBe(1);
});

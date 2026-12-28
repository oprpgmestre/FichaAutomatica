import { afterEach, expect, it, vi } from 'vitest';
import { logRolls, readRolls, toRoll } from './rollLog';

afterEach(() => vi.unstubAllGlobals());
const roll = (n: number) => ({ ...toRoll('Luffy', `Lutar ${n}`, { total: n, detail: `d20[${n}]`, crit: n === 7, fumble: false, dice: [] }), at: `2026-01-01T00:00:0${n}Z` });

it('guarda as 10 mais recentes numa gravação só e ignora planilha sem a aba', async () => {
  let cells: unknown[][] = [], puts = 0;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const json = (x: unknown) => new Response(JSON.stringify(x));
    if (url.includes('semaba')) return new Response('{}', { status: 400 });
    if (init.method === 'POST') { puts++; cells = JSON.parse(String(init.body)).data[0].values; return json({}); }
    if (url.includes('batchGet')) return json({ valueRanges: [{ values: cells }] });
    return json({ sheets: [{ properties: { sheetId: 1, title: '_Temp' } }] });
  });
  await Promise.all([1, 2, 3, 4].map(n => logRolls('a', [roll(n)])));
  expect(puts).toBe(1);
  await logRolls('a', [5, 6, 7].map(roll));
  await logRolls('a', [8, 9].map(roll));
  await logRolls('a', [roll(1), roll(2)].map((r, i) => ({ ...r, at: `2025-01-0${i + 1}` })));
  const list = await readRolls(['a', 'semaba']);
  expect(list.map(r => r.what)).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1, 2].map(n => `Lutar ${n}`));
  expect(list[2]).toMatchObject({ result: '7 (crítico)', dice: 'd20[7]' });
  expect(cells).toHaveLength(10);
});

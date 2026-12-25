import { afterEach, expect, it, vi } from 'vitest';
import { changeLinks, loadLinks } from './drive';

afterEach(() => vi.unstubAllGlobals());

it('cria o arquivo na área do app uma vez e depois só atualiza', async () => {
  let file: string | undefined, content = '[]', created = 0;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const json = (x: unknown) => new Response(JSON.stringify(x));
    if (url.includes('spaces=appDataFolder')) return json({ files: file ? [{ id: file }] : [] });
    if (init.method === 'POST') { created++; expect(String(init.body)).toContain('appDataFolder'); file = 'f1'; return json({ id: file }); }
    if (init.method === 'PATCH') { content = String(init.body); return json({}); }
    return new Response(content);
  });
  expect(await loadLinks()).toEqual([]);
  const a = { id: 'a', kind: 'ficha' as const, name: 'A' }, b = { id: 'b', kind: 'mesa' as const, name: 'B' };
  await Promise.all([changeLinks(l => [...l, a]), changeLinks(l => [...l, b])]);
  expect(await loadLinks()).toEqual([a, b]);
  expect(created).toBe(1);
});

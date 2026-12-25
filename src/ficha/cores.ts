/** Porta de Cores.gs: troca os tons de destaque das abas da ficha. */
import { batch, enqueue, grid, put, read, tabs } from '../google/sheets';
import { rgb, str } from './model';

export const PRESETS = [['Âmbar', '#F5B301', '#5B8DEF'], ['Ciano', '#1FB6D4', '#F5B301'], ['Verde', '#30C27A', '#B18CFF'], ['Vermelho', '#E5484D', '#F5B301'],
  ['Roxo', '#9B6BFF', '#30C27A'], ['Rosa', '#F0508C', '#5B8DEF'], ['Laranja', '#FF7A2F', '#4DB3FF'], ['Azul', '#4C8DFF', '#F5B301']];
export const PADRAO = ['#f5b301', '#5b8def', '#e3eaf6', '#14161b'];
const PAINEL2 = '#1f232c';
const ok = (s: string) => /^#?[0-9a-f]{6}$/i.test(s.trim());
const hex = (s: string) => { const t = s.trim().toLowerCase(); return t.startsWith('#') ? t : '#' + t; };

export function mix(a: string, b: string, t: number) {
  const ch = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return '#' + [0, 1, 2].map(i => Math.round(ch(a, i) * (1 - t) + ch(b, i) * t).toString(16).padStart(2, '0')).join('');
}
/** acc, acc2, edit, on_acc + tons derivados */
export const derivar = ([acc, acc2, edit, on]: string[]) => [acc, acc2, edit, on, mix(PAINEL2, acc, .16), mix(PAINEL2, acc2, .16), mix(PAINEL2, acc, .42)];
const toHex = (c?: { red?: number; green?: number; blue?: number }) =>
  c ? '#' + [c.red, c.green, c.blue].map(v => Math.round((v ?? 0) * 255).toString(16).padStart(2, '0')).join('') : '';

export const aplicarCoresPlanilha = (id: string, cores: string[]) => enqueue(async () => {
  if (!cores.every(ok)) throw new Error('Use cores no formato #RRGGBB.');
  const novas = cores.map(hex);
  const [atual] = await read(id, ['Utils!B34:B37']);
  const lidas = [0, 1, 2, 3].map(i => str(atual[i]?.[0]));
  const antigas = derivar(lidas.every(ok) ? lidas.map(hex) : PADRAO);
  const mapa = new Map<string, string>();
  derivar(novas).forEach((n, i) => { if (antigas[i] !== n) mapa.set(antigas[i], n); });

  const t = await tabs(id);
  const requests: object[] = [];
  for (const nome of ['Ficha', 'Extras', 'Detalhes', 'Utils']) {
    if (!t[nome] || !mapa.size) continue;
    const r = await grid(id, nome, 'sheets.data.rowData.values.userEnteredFormat(backgroundColor,textFormat.foregroundColor)');
    const linhas = r.sheets[0].data[0].rowData ?? [];
    const pintar = (campo: 'bg' | 'fg') => linhas.forEach((linha: any, row: number) => {
      const novos: (string | undefined)[] = (linha.values ?? []).map((v: any) =>
        mapa.get(toHex(campo === 'bg' ? v.userEnteredFormat?.backgroundColor : v.userEnteredFormat?.textFormat?.foregroundColor)));
      for (let c = 0; c < novos.length;) {
        const cor = novos[c];
        let fim = c + 1;
        while (fim < novos.length && novos[fim] === cor) fim++;
        if (cor) requests.push({ repeatCell: {
          range: { sheetId: t[nome].sheetId, startRowIndex: row, endRowIndex: row + 1, startColumnIndex: c, endColumnIndex: fim },
          cell: { userEnteredFormat: campo === 'bg' ? { backgroundColorStyle: { rgbColor: rgb(cor) } } : { textFormat: { foregroundColorStyle: { rgbColor: rgb(cor) } } } },
          fields: campo === 'bg' ? 'userEnteredFormat.backgroundColorStyle' : 'userEnteredFormat.textFormat.foregroundColorStyle'
        } });
        c = fim;
      }
    });
    pintar('bg'); pintar('fg');
  }
  if (t.Ficha && t.Extras) requests.push(...([['Ficha', 0], ['Extras', 1]] as const).map(([n, i]) =>
    ({ updateSheetProperties: { properties: { sheetId: t[n].sheetId, tabColorStyle: { rgbColor: rgb(novas[i]) } }, fields: 'tabColorStyle' } })));
  if (requests.length) await batch(id, requests);
  await put(id, [{ range: 'Extras!C5', values: [['']] }, { range: 'Extras!C7', values: novas.map(c => [c]) }, { range: 'Utils!B34', values: novas.map(c => [c]) }]);
  return mapa.size ? 'Cores aplicadas na planilha.' : 'As cores já estavam aplicadas.';
});

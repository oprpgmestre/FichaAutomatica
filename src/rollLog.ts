/** As 10 últimas rolagens ficam em _Temp!M1:Q10 (A:J é a área usada para mover cartões). */
import { batch, enqueue, put, read, tabs, type Grid, type Value } from './google/sheets';
import type { Rolled } from './ui';

export interface Roll { at: string; who: string; what: string; result: Value; dice: string }
const RANGE = '_Temp!M1:Q10';
export const KEEP = 10;

export const latest = (lists: Roll[][]) => lists.flat().sort((a, b) => b.at.localeCompare(a.at)).slice(0, KEEP);
const parse = (g: Grid): Roll[] => g.filter(r => r?.[0]).map(r => ({ at: String(r[0]), who: String(r[1] ?? ''), what: String(r[2] ?? ''), result: r[3] ?? '', dice: String(r[4] ?? '') }));
export const toRoll = (who: string, what: string, r: Rolled): Roll =>
  ({ at: new Date().toISOString(), who, what, dice: r.detail, result: r.crit ? `${r.total} (crítico)` : r.fumble ? `${r.total} (falha crítica)` : r.total });

const waiting = new Map<string, Roll[]>(), listeners = new Set<() => void>();
export const onLogged = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** Rolagens seguidas vão juntas numa só gravação. Falha no histórico não atrapalha o jogo. */
export function logRolls(id: string, rolls: Roll[]): Promise<void> {
  const open = waiting.get(id);
  if (open) { open.push(...rolls); return Promise.resolve(); }
  waiting.set(id, [...rolls]);
  return enqueue(async () => {
    const t = await tabs(id);
    if (!t._Temp) await batch(id, [{ addSheet: { properties: { title: '_Temp', hidden: true } } }]);
    // a coluna Q pode não existir numa _Temp antiga
    else if (t._Temp.cols < 17) await batch(id, [{ appendDimension: { sheetId: t._Temp.sheetId, dimension: 'COLUMNS', length: 17 - t._Temp.cols } }]);
    const [old] = await read(id, [RANGE]);
    const added = waiting.get(id)!;
    waiting.delete(id);
    const rows: Grid = latest([added, parse(old)]).map(r => [r.at, r.who, r.what, r.result, r.dice]);
    await put(id, [{ range: RANGE, values: Array.from({ length: KEEP }, (_, i) => rows[i] ?? ['', '', '', '', '']) }]);
    listeners.forEach(f => f());
  }).catch(e => { waiting.delete(id); console.warn('Histórico de rolagens:', e); });
}

/** Junta o histórico de várias planilhas; as sem acesso ou sem a aba são ignoradas. */
export async function readRolls(ids: string[]): Promise<Roll[]> {
  const all = await Promise.allSettled(ids.map(async id => parse((await read(id, [RANGE]))[0])));
  return latest(all.map(r => r.status === 'fulfilled' ? r.value : []));
}

/** As 5 últimas rolagens ficam em _Temp!M1:P5 (A:J é a área usada para mover cartões). */
import { batch, enqueue, put, read, tabs, type Grid, type Value } from './google/sheets';
import type { Rolled } from './ui';

export interface Roll { at: string; who: string; what: string; result: Value }
const RANGE = '_Temp!M1:P5', KEEP = 5;

export const latest = (lists: Roll[][]) => lists.flat().sort((a, b) => b.at.localeCompare(a.at)).slice(0, KEEP);
const parse = (g: Grid): Roll[] => g.filter(r => r?.[0]).map(r => ({ at: String(r[0]), who: String(r[1] ?? ''), what: String(r[2] ?? ''), result: r[3] ?? '' }));
export const toRoll = (who: string, what: string, r: Rolled): Roll =>
  ({ at: new Date().toISOString(), who, what, result: r.crit ? `${r.total} (crítico)` : r.fumble ? `${r.total} (falha crítica)` : r.total });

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
    const [old] = await read(id, [RANGE]);
    const added = waiting.get(id)!;
    waiting.delete(id);
    const rows: Grid = latest([added, parse(old)]).map(r => [r.at, r.who, r.what, r.result]);
    await put(id, [{ range: RANGE, values: Array.from({ length: KEEP }, (_, i) => rows[i] ?? ['', '', '', '']) }]);
    listeners.forEach(f => f());
  }).catch(e => { waiting.delete(id); console.warn('Histórico de rolagens:', e); });
}

/** Junta o histórico de várias planilhas; as sem acesso ou sem a aba são ignoradas. */
export async function readRolls(ids: string[]): Promise<Roll[]> {
  const all = await Promise.allSettled(ids.map(async id => parse((await read(id, [RANGE]))[0])));
  return latest(all.map(r => r.status === 'fulfilled' ? r.value : []));
}

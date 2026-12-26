/** Lógica da grade do inventário (sem interface). */
export const COLS = 6;
export interface Box { x: number; y: number; w: number; h: number }

/** tamanho padrão pelo peso; o jogador pode mudar */
export const sizeFor = (peso: number) => peso > 6 ? { w: 3, h: 2 } : peso > 3 ? { w: 2, h: 2 } : peso > 1 ? { w: 2, h: 1 } : { w: 1, h: 1 };
export const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const fits = (box: Box, others: Box[]) => box.x >= 0 && box.y >= 0 && box.x + box.w <= COLS && !others.some(o => overlaps(box, o));

export function firstFree(w: number, h: number, others: Box[]): Box {
  for (let y = 0; ; y++) for (let x = 0; x + w <= COLS; x++) if (fits({ x, y, w, h }, others)) return { x, y, w, h };
}

/** posições salvas primeiro; o resto (ou o que colidir) vai para o primeiro espaço livre */
export function arrange(items: { key: string; peso: number }[], saved: Record<string, Box>) {
  const out: Record<string, Box> = {}, taken: Box[] = [], rest: typeof items = [];
  for (const i of items) {
    const box = saved[i.key];
    if (box && box.w > 0 && box.h > 0 && fits(box, taken)) { out[i.key] = box; taken.push(box); }
    else rest.push(i);
  }
  for (const i of rest) {
    const s = saved[i.key]?.w > 0 ? saved[i.key] : sizeFor(i.peso);
    const box = firstFree(Math.min(s.w, COLS), Math.max(1, s.h), taken);
    out[i.key] = box; taken.push(box);
  }
  return out;
}

/** Célula onde o item cairia. Com `grab` (ponto do item onde o dedo está) alinha pelo canto; sem ele, pelo ponteiro. */
export function boxAt(x: number, y: number, grid: { left: number; top: number; width: number }, size: { w: number; h: number }, grab?: { x: number; y: number }): Box {
  const cw = grid.width / COLS, round = grab ? Math.round : Math.floor;
  return {
    w: size.w, h: size.h,
    x: Math.max(0, Math.min(COLS - size.w, round((x - (grab?.x ?? 0) - grid.left) / cw))),
    y: Math.max(0, round((y - (grab?.y ?? 0) - grid.top) / cw))
  };
}

/** Slots a esvaziar ao equipar no slot `to`: nunca há mais cópias equipadas do que a quantidade do item. */
export function vacate(equipped: string[], name: string, qtd: number, to: number) {
  const others = equipped.flatMap((n, i) => n === name && i !== to ? [i] : []);
  return others.slice(0, Math.max(0, others.length + 1 - Math.max(1, qtd)));
}

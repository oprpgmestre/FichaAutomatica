/** [x como fração da largura, y em px, largura como fração] */
export type Pos = [number, number, number];

/** Sem sobreposição: quem colide desce. `first` (o bloco que acabou de ser solto) não sai do lugar. */
export function settle(list: { key: string; pos: Pos; h: number }[], width: number, gap: number, first?: string) {
  const done: { x: number; y: number; w: number; h: number }[] = [], out: Record<string, Pos> = {};
  const order = [...list].sort((a, b) => Number(b.key === first) - Number(a.key === first) || a.pos[1] - b.pos[1] || a.pos[0] - b.pos[0]);
  for (const { key, pos, h } of order) {
    const x = pos[0] * width, w = pos[2] * width;
    let y = pos[1], hit;
    while ((hit = done.find(d => x < d.x + d.w - 2 && d.x < x + w - 2 && y < d.y + d.h && d.y < y + h))) y = hit.y + hit.h + gap;
    done.push({ x, y, w, h });
    out[key] = [pos[0], Math.round(y), pos[2]];
  }
  return out;
}

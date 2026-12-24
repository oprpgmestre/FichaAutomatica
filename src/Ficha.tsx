import { read, write, type Value } from './google/sheets';
import { useSheet } from './useSheet';

const STATUS = ['Vida', 'Sanidade', 'Estamina', 'Slot', 'PE', 'Inspiração'];
const FIRST_ROW = 9;

export function Ficha({ id, onSession }: { id: string; onSession: () => void }) {
  const { data, error, busy, refresh, save } = useSheet(id, async () => {
    const [name, level, status] = await read(id, ['Ficha!B2', 'Ficha!D28', 'Ficha!K9:L14']);
    return {
      name: String(name[0]?.[0] ?? ''),
      level: level[0]?.[0] ?? '',
      status: STATUS.map((_, i) => ({ now: status[i]?.[0] ?? '', max: status[i]?.[1] ?? '' }))
    };
  }, onSession);

  const set = (i: number, expected: Value, next: number) => save(
    d => ({ ...d, status: d.status.map((s, j) => j === i ? { ...s, now: next } : s) }),
    () => write(id, [{ range: `Ficha!K${FIRST_ROW + i}`, expected, next }]));

  return <section>
    <header className="bar">
      <h2>{data ? data.name || 'Sem nome' : 'Carregando…'}</h2>
      {data && <span className="chip">Nível {String(data.level)}</span>}
      <button onClick={() => refresh()} disabled={busy}>{busy ? 'Sincronizando…' : 'Atualizar'}</button>
    </header>
    {error && <p className="error" role="alert">{error}</p>}
    {data?.status.map((s, i) => {
      const now = Number(s.now) || 0, max = Number(s.max) || 0;
      if (STATUS[i] === 'Inspiração')
        return <div className="stat" key={i}><b>Inspiração</b>
          <button className="star" aria-pressed={now >= 1} onClick={() => set(i, s.now, now >= 1 ? 0 : 1)}>{now >= 1 ? '★' : '☆'}</button></div>;
      return <div className="stat" key={i}>
        <b>{STATUS[i]}</b>
        <button aria-label={`Diminuir ${STATUS[i]}`} onClick={() => set(i, s.now, Math.max(0, now - 1))}>−</button>
        <input key={String(s.now)} type="number" inputMode="numeric" min={0} defaultValue={String(s.now)} aria-label={STATUS[i]}
          onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
          onBlur={e => { const n = Number(e.target.value); if (e.target.value !== '' && n >= 0 && n !== s.now) set(i, s.now, n); }} />
        <span>/ {String(s.max)}</span>
        <button aria-label={`Aumentar ${STATUS[i]}`} onClick={() => set(i, s.now, now + 1)}>+</button>
        <progress max={max || 1} value={Math.min(now, max)} />
      </div>;
    })}
  </section>;
}

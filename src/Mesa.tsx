import { read, sheetId } from './google/sheets';
import { useSheet } from './useSheet';

// colunas de BD_NPCs (ver Config.gs): A nome, B vida, C máx., R id, BC nível, BD grupo
export function Mesa({ id, onOpen, onSession }: { id: string; onOpen: (id: string) => void; onSession: () => void }) {
  const { data, error, busy, refresh } = useSheet(id, async () => {
    const [rows] = await read(id, ['BD_NPCs!A2:BD301']);
    return rows.filter(r => String(r[17] ?? '').trim()).map(r => ({
      id: String(r[17]), name: String(r[0]), hp: r[1] ?? '', max: r[2] ?? '', level: r[54] ?? '', group: String(r[55] || 'Sem grupo')
    }));
  }, onSession);

  return <section>
    <header className="bar"><h2>Mesa do Mestre</h2>
      <button onClick={() => refresh()} disabled={busy}>{busy ? 'Sincronizando…' : 'Atualizar'}</button></header>
    {error && <p className="error" role="alert">{error}</p>}
    {data?.length === 0 && <p>Nenhum personagem na mesa.</p>}
    {data?.map(p => <button className="row" key={p.id} disabled={!sheetId(p.id)} onClick={() => onOpen(p.id)}>
      <b>{p.name}</b><span>{p.group} · Nv {String(p.level)}</span><span>Vida {String(p.hp)}/{String(p.max)}</span>
    </button>)}
  </section>;
}

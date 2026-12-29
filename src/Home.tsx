/** Tela de entrada e, depois do login, as planilhas salvas da conta. */
import { useEffect, useState, type FormEvent } from 'react';
import { changeLinks, loadLinks, type Link } from './google/drive';
import { meta, SessionError, sheetId } from './google/sheets';
import { Icon } from './icons';
import { NovaFicha } from './NovaFicha';
import { Esqueleto } from './ui';

const KINDS = [['ficha', 'ficha', 'Fichas'], ['mesa', 'mesa', 'Mesas']] as const;

export function Login({ ready, onLogin, error }: { ready: boolean; onLogin: () => void; error: string }) {
  return <div className="login">
    <section className="card">
      <img src="icon-192.png" alt="" width="88" height="88" />
      <h1>Ficha & Mesa</h1>
      <p className="chip">Sua aventura, salva na sua planilha.</p>
      <button className="google" disabled={!ready} onClick={onLogin}><Icon name="perfil" /> Entrar com Google</button>
      {error && <p className="error" role="alert">{error}</p>}
      <p><a href="privacidade.html" target="_blank" rel="noreferrer">Política de Privacidade</a></p>
    </section>
  </div>;
}

export function Home({ onSession }: { onSession: () => void }) {
  const [links, setLinks] = useState<Link[]>();
  const [adding, setAdding] = useState<Link['kind']>();
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const fail = (e: Error) => {
    if (e instanceof SessionError) return onSession();
    setError(e.message.includes('403') ? 'Permita o acesso aos dados do app no Drive (saia, entre de novo e marque todas as caixas).' : e.message);
  };
  useEffect(() => { loadLinks().then(setLinks, e => { setLinks([]); fail(e); }); }, []);

  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const id = sheetId(String(new FormData(e.currentTarget).get('link')));
    if (!id) return setError('Link de planilha inválido.');
    setBusy(true); setError('');
    try {
      const m = await meta(id);
      const kind = m.tabs.includes('BD_NPCs') ? 'mesa' : m.tabs.includes('Ficha') ? 'ficha' : undefined;
      if (!kind) throw new Error('Essa planilha não é uma Ficha nem a Mesa do Mestre.');
      if (kind !== adding) throw new Error(`Esse link é de uma ${kind}. Use “Adicionar ${kind}”.`);
      // abre mesmo que o Drive não deixe salvar
      await changeLinks(l => [...l.filter(x => x.id !== id), { id, kind, name: m.title }]).catch(() => {});
      location.hash = id;
    } catch (err) { fail(err as Error); } finally { setBusy(false); }
  };
  const remove = (link: Link) => confirm(`Tirar “${link.name}” da lista? A planilha não é apagada.`)
    && changeLinks(l => l.filter(x => x.id !== link.id)).then(setLinks, fail);

  return <div className="home">
    <h1>Ficha & Mesa</h1>
    <div className="bar">{KINDS.map(([kind, label]) => <button key={kind} className="primary grow" aria-expanded={adding === kind}
      onClick={() => { setError(''); setAdding(adding === kind ? undefined : kind); }}>＋ Adicionar {label}</button>)}</div>
    <button className="wide" onClick={() => setCreating(true)}>✚ Nova ficha</button>
    {creating && <NovaFicha close={() => setCreating(false)} onDone={id => { location.hash = id; }} />}
    {adding && <form key={adding} className="card" onSubmit={add}>
      <label className="field"><span>Link da {adding}</span><input name="link" autoFocus placeholder="https://docs.google.com/spreadsheets/d/…" /></label>
      <div className="bar">
        <button type="button" className="grow" onClick={() => setAdding(undefined)}>Cancelar</button>
        <button className="primary grow" disabled={busy} aria-busy={busy}>{busy ? 'Conferindo…' : 'Adicionar e abrir'}</button>
      </div>
    </form>}
    {error && <p className="error" role="alert">{error}</p>}
    {!links && <Esqueleto tipo="lista" />}
    {links?.length === 0 && <p className="chip">Nenhuma planilha salva nesta conta ainda.</p>}
    {KINDS.map(([kind, , title]) => {
      const list = links?.filter(l => l.kind === kind) ?? [];
      return list.length > 0 && <section key={kind}>
        <h3>{title}</h3>
        {list.map(l => <div className="saved" key={l.id}>
          <button className="card grow" onClick={() => { location.hash = l.id; }}><Icon name={kind === 'ficha' ? 'perfil' : 'dado'} /> {l.name}</button>
          <button aria-label={`Remover ${l.name}`} onClick={() => remove(l)}>✕</button>
        </div>)}
      </section>;
    })}
  </div>;
}

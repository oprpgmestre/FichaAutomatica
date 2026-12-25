import { StrictMode, useCallback, useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { getToken, initAuth, signIn } from './google/auth';
import { activity, meta, sheetId } from './google/sheets';
import { SyncStatus } from './SyncStatus';
import { Dice } from './Dice';
import { track } from './sync';
import { FichaView } from './ficha/FichaView';
import { Mesa } from './mesa/Mesa';
import { PrefsProvider, usePrefs } from './prefs';
import { Settings } from './Settings';
import './styles.css';

// guarda o convite de instalação do navegador (Android, Windows, Linux, macOS)
let installEvent: (Event & { prompt: () => void }) | undefined;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e as typeof installEvent; });

function Tools({ id, ficha }: { id: string; ficha: boolean }) {
  const { editing, setEditing } = usePrefs();
  const [open, setOpen] = useState(false);
  return <>
    <span className="grow" />
    <button aria-pressed={editing} onClick={() => setEditing(!editing)}>{editing ? '✓ Concluir' : '✥ Organizar'}</button>
    <button aria-label="Configurações" onClick={() => setOpen(true)}>⚙</button>
    {open && <Settings id={id} ficha={ficha} close={() => setOpen(false)} onInstall={installEvent && (() => installEvent?.prompt())} />}
  </>;
}

registerSW({ immediate: true });
activity.on = track;

// o ID fica na URL (favoritos/atalhos), nada é gravado no aparelho
const fromHash = () => sheetId(location.hash.slice(1));

function App() {
  const [ready, setReady] = useState(false);
  const [logged, setLogged] = useState(false);
  const [id, setId] = useState(fromHash);
  const [found, setFound] = useState<{ id: string; kind: 'ficha' | 'mesa' }>();
  const kind = found?.id === id ? found.kind : undefined;
  const [error, setError] = useState('');
  const [session, setSession] = useState(0);

  useEffect(() => { initAuth().then(() => setReady(true), e => setError(e.message)); }, []);
  useEffect(() => {
    const on = () => setId(fromHash());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    if (!id || !getToken()) return;
    let alive = true;
    setError('');
    meta(id).then(m => {
      if (!alive) return;
      if (m.tabs.includes('BD_NPCs')) setFound({ id, kind: 'mesa' });
      else if (m.tabs.includes('Ficha')) setFound({ id, kind: 'ficha' });
      else setError('Essa planilha não é uma Ficha nem a Mesa do Mestre.');
    }, e => { if (!alive) return; setError(e.message); if (!getToken()) setLogged(false); });
    return () => { alive = false; };
  }, [id, logged]);

  const onSession = useCallback(() => setLogged(false), []);
  const login = () => signIn().then(() => { setError(''); setLogged(true); setSession(n => n + 1); }, e => setError(e.message));
  const open = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next = sheetId(String(new FormData(e.currentTarget).get('link')));
    if (next) location.hash = next; else setError('Link de planilha inválido.');
  };

  return <main>
    {!logged && <div className="bar"><button className="primary" disabled={!ready} onClick={login}>Entrar com Google</button></div>}
    {error && <p className="error" role="alert">{error}</p>}
    {logged && !id && <form className="bar" onSubmit={open}>
      <input name="link" placeholder="Cole o link da Ficha ou da Mesa" aria-label="Link da planilha" />
      <button className="primary">Abrir</button>
    </form>}
    <PrefsProvider id={logged && kind ? id : ''}>
      {logged && id && <div className="bar"><button onClick={() => history.length > 1 ? history.back() : (location.hash = '')}>← Voltar</button>{kind && <Tools id={id} ficha={kind === 'ficha'} />}</div>}
    {/* mantém a tela montada se a sessão expirar */}
    {kind === 'ficha' && <FichaView key={id + session} id={id} onSession={onSession} />}
    {kind === 'mesa' && <Mesa key={id + session} id={id} onOpen={x => { location.hash = x; }} onSession={onSession} />}
    </PrefsProvider>
    <SyncStatus />
    <Dice />
  </main>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

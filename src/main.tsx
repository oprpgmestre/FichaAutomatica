import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { getToken, getUser, hasSession, initAuth, renew, restore, setUser, signIn, signOut } from './google/auth';
import { loadUser } from './google/drive';
import { activity, meta, sheetId } from './google/sheets';
import { SyncStatus } from './SyncStatus';
import { Dice } from './Dice';
import { Esqueleto } from './ui';
import { track } from './sync';
import { FichaView } from './ficha/FichaView';
import { Mesa } from './mesa/Mesa';
import { PrefsProvider, usePrefs } from './prefs';
import { Settings } from './Settings';
import { Home, Login } from './Home';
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
  const [logged, setLogged] = useState(restore);
  // havia sessão vencida: tenta renovar antes de mostrar o login
  const [checking, setChecking] = useState(() => !logged && hasSession());
  const [user, setName] = useState(getUser);
  const [id, setId] = useState(fromHash);
  const [found, setFound] = useState<{ id: string; kind: 'ficha' | 'mesa' }>();
  const kind = found?.id === id ? found.kind : undefined;
  const [error, setError] = useState('');
  const [session, setSession] = useState(0);

  useEffect(() => {
    initAuth().then(async () => {
      setReady(true);
      if (checking && await renew()) setLogged(true);
      setChecking(false);
    }, e => { setError(e.message); setChecking(false); });
  }, []);
  useEffect(() => {
    if (logged && !user) loadUser().then(u => { setUser(u); setName(u); }, () => {});
  }, [logged]);
  useEffect(() => {
    const on = () => setId(fromHash());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    if (!id || !getToken()) return;
    let alive = true;
    setError('');
    // já aberta antes: abre direto, sem gastar outra leitura (e o cache aparece mesmo sem cota)
    const chave = `ficha.cache.tipo.${id}`;
    const lembrar = (kind: 'ficha' | 'mesa') => { setFound({ id, kind }); try { localStorage.setItem(chave, kind); } catch { /* segue sem cache */ } };
    try {
      const salvo = localStorage.getItem(chave);
      if (salvo === 'mesa' || salvo === 'ficha') return setFound({ id, kind: salvo });
    } catch { /* sem armazenamento */ }
    meta(id).then(m => {
      if (!alive) return;
      if (m.tabs.includes('BD_NPCs')) lembrar('mesa');
      else if (m.tabs.includes('Ficha')) lembrar('ficha');
      else setError('Essa planilha não é uma Ficha nem a Mesa do Mestre.');
    }, e => { if (!alive) return; setError(e.message); if (!getToken()) setLogged(false); });
    return () => { alive = false; };
  }, [id, logged]);

  const onSession = useCallback(() => setLogged(false), []);
  const logout = () => { signOut(); setName(undefined); setFound(undefined); setLogged(false); location.hash = ''; };
  const login = () => signIn().then(() => { setError(''); setLogged(true); setSession(n => n + 1); }, e => setError(e.message));
  return <main>
    {/* sessão expirada com a tela aberta: só o botão, sem desmontar nada */}
    {!logged && checking && <p className="chip">Restaurando sua sessão…</p>}
    {!logged && !checking && !kind && <Login ready={ready} onLogin={login} error={error} />}
    {!logged && kind && <div className="bar"><button className="primary" disabled={!ready} onClick={login}>Entrar com Google</button></div>}
    {error && (logged || kind) && <p className="error" role="alert">{error}</p>}
    {logged && !id && <div className="bar"><span className="grow chip">{user?.name || user?.email}</span><button onClick={logout}>Sair</button></div>}
    {logged && !id && <Home key={session} onSession={onSession} />}
    <PrefsProvider id={logged && kind ? id : ''}>
      {logged && id && <div className="bar"><button onClick={() => history.length > 1 ? history.back() : (location.hash = '')}>← Voltar</button>{kind && <Tools id={id} ficha={kind === 'ficha'} />}</div>}
    {logged && id && !kind && !error && <Esqueleto tipo="ficha" />}
    {/* mantém a tela montada se a sessão expirar */}
    {kind === 'ficha' && <FichaView key={id + session} id={id} onSession={onSession} />}
    {kind === 'mesa' && <Mesa key={id + session} id={id} onOpen={x => { location.hash = x; }} onSession={onSession} />}
    </PrefsProvider>
    <SyncStatus />
    <Dice />
  </main>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

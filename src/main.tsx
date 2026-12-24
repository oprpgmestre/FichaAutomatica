import { StrictMode, useCallback, useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { getToken, initAuth, signIn } from './google/auth';
import { meta, sheetId } from './google/sheets';
import { Ficha } from './Ficha';
import { Mesa } from './Mesa';
import './styles.css';

registerSW({ immediate: true });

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
    {logged && id && <button onClick={() => history.length > 1 ? history.back() : (location.hash = '')}>← Voltar</button>}
    {/* mantém a tela montada se a sessão expirar */}
    {kind === 'ficha' && <Ficha key={id + session} id={id} onSession={onSession} />}
    {kind === 'mesa' && <Mesa key={id + session} id={id} onOpen={x => { location.hash = x; }} onSession={onSession} />}
  </main>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

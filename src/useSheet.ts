import { useCallback, useEffect, useRef, useState } from 'react';
import { SessionError } from './google/sheets';

const EVERY_MS = 60_000;

/** Carrega, atualiza (botão, ao voltar ao app e a cada 60 s) e grava de forma otimista. */
/** `cache`: nome para guardar a última leitura neste aparelho e mostrá-la na hora ao reabrir. */
export function useSheet<T>(key: string, load: () => Promise<T>, onSession: () => void, cache?: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const gen = useRef(0);       // descarta leituras antigas
  const writing = useRef(0);
  const fn = useRef(load); fn.current = load;

  const fail = useCallback((e: unknown) => {
    if (e instanceof SessionError) onSession();
    setError(e instanceof Error ? e.message : String(e));
  }, [onSession]);

  const refresh = useCallback(async (keepError = false) => {
    if (writing.current) return false;
    const mine = ++gen.current;
    setBusy(true);
    try {
      const d = await fn.current();
      if (mine !== gen.current) return false;
      setData(d); if (!keepError) setError('');
      if (cache) try { localStorage.setItem(`ficha.cache.${cache}`, JSON.stringify(d)); } catch { /* sem espaço: segue sem cache */ }
      return true;
    }
    catch (e) { if (mine === gen.current) fail(e); }
    finally { if (mine === gen.current) setBusy(false); }
    return false;
  }, [fail, cache]);

  const save = useCallback(async (optimistic: (d: T) => T, send: () => Promise<void>) => {
    gen.current++; writing.current++;
    setBusy(true); setError('');
    setData(d => d && optimistic(d));
    let failed = false;
    try { await send(); }
    catch (e) { failed = true; fail(e); }
    finally {
      if (--writing.current === 0) { setBusy(false); void refresh(failed); }
    }
  }, [fail, refresh]);

  useEffect(() => {
    let salvo: T | undefined;
    if (cache) try { salvo = JSON.parse(localStorage.getItem(`ficha.cache.${cache}`) ?? 'null') ?? undefined; } catch { /* cache ilegível */ }
    setData(salvo); void refresh();
    const tick = () => { if (!document.hidden) void refresh(); };
    const timer = setInterval(tick, EVERY_MS);
    document.addEventListener('visibilitychange', tick);
    return () => { gen.current++; clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
  }, [key, refresh]);

  return { data, error, busy, refresh, save };
}

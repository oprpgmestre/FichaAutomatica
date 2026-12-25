import { retry, useSync } from './sync';

export function SyncStatus() {
  const { state, message } = useSync();
  if (state === 'idle') return <div aria-live="polite" />;
  return <div className={`sync ${state}`} aria-live="polite">
    {state === 'error' ? <button onClick={retry} title={message}>⚠ Não salvo · tentar de novo<small>{message}</small></button>
      : state === 'saving' ? <span><i className="spin" /> Salvando…</span> : <span>✓ Salvo</span>}
  </div>;
}

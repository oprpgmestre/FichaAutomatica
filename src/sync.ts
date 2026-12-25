/**
 * Gravação em segundo plano: a tela muda na hora, o envio espera uma pausa (debounce).
 * Tudo fica só em memória.
 */
import { useSyncExternalStore } from 'react';
import { ConflictError, SessionError, write, type Value } from './google/sheets';

export const DELAY = { ms: 800 };
export type State = 'idle' | 'saving' | 'saved' | 'error';
interface Entry { id: string; ref: string; expected: Value; next: Value; after?: () => Promise<unknown> }
/** avisa a tela que as células chegaram à planilha; ela relê e chama release() */
type Saved = (release: () => void) => void;

const pending = new Map<string, Entry>(), inflight = new Map<string, Entry>(), sent = new Map<string, Entry>();
const listeners = new Set<() => void>(), savedListeners = new Map<string, Saved>();
let direct = 0, message = '', failed = false, version = 0, state: State = 'idle';
let timer: ReturnType<typeof setTimeout> | undefined, fade: ReturnType<typeof setTimeout> | undefined;

const key = (id: string, ref: string) => `${id}|${ref}`;
function emit() {
  const busy = pending.size > 0 || inflight.size > 0 || direct > 0;
  const next: State = failed ? 'error' : busy ? 'saving' : state === 'saving' || state === 'saved' ? 'saved' : 'idle';
  if (next === 'saved' && state !== 'saved') {
    clearTimeout(fade);
    fade = setTimeout(() => { if (state !== 'saved') return; state = 'idle'; version++; listeners.forEach(f => f()); }, 2500);
  }
  state = next; version++;
  listeners.forEach(f => f());
}

/** valor que a tela deve mostrar no lugar do que veio da planilha */
export function peek(id: string, ref: string): Value | undefined {
  const k = key(id, ref);
  return (pending.get(k) ?? inflight.get(k) ?? sent.get(k))?.next;
}

export function queue(id: string, ref: string, base: Value, next: Value, after?: Entry['after']) {
  const k = key(id, ref), old = pending.get(k);
  const expected = old ? old.expected : (inflight.get(k) ?? sent.get(k))?.next ?? base;
  if (next === expected) pending.delete(k);       // voltou ao que era: nada a enviar
  else pending.set(k, { id, ref, expected, next, after: after ?? old?.after });
  failed = false; message = '';
  clearTimeout(timer);
  timer = setTimeout(flush, DELAY.ms);
  emit();
}

/** Envia o que está pendente. Entra na fila de gravação imediatamente (mantém a ordem). */
export function flush(): void {
  clearTimeout(timer);
  const byId = new Map<string, [string, Entry][]>();
  for (const [k, e] of pending) {
    if (inflight.has(k)) continue;               // espera o envio anterior da mesma célula
    byId.set(e.id, [...(byId.get(e.id) ?? []), [k, e]]);
    inflight.set(k, e); pending.delete(k);
  }
  byId.forEach((batch, id) => void send(id, batch));
  if (byId.size) { failed = false; emit(); }
}

const cells = (batch: [string, Entry][]) => batch.map(([, e]) => ({ range: e.ref, expected: e.expected, next: e.next }));

async function send(id: string, batch: [string, Entry][]) {
  let ok = batch;
  const fail = (list: [string, Entry][], e: unknown) => {
    failed = true;
    message = e instanceof Error ? e.message : String(e);
    for (const [k, old] of list) {
      inflight.delete(k);
      if (e instanceof ConflictError) continue;   // alguém mudou a célula: não sobrescrever
      const newer = pending.get(k);
      pending.set(k, newer ? { ...newer, expected: old.expected } : old);
    }
    ok = ok.filter(x => !list.includes(x));
    if (e instanceof SessionError) message = 'Sessão expirada: entre de novo e toque aqui.';
  };
  try { await write(id, cells(batch)); }
  catch (e) {
    // um conflito não pode derrubar as outras células do lote
    if (e instanceof ConflictError && batch.length > 1)
      for (const one of batch) await write(id, cells([one])).catch(err => fail([one], err));
    else fail(batch, e);
  }
  for (const [k, e] of ok) { inflight.delete(k); sent.set(k, e); }
  try { for (const after of new Set(ok.map(([, e]) => e.after))) await after?.(); }
  catch (e) { failed = true; message = (e as Error).message; }
  const release = () => { ok.forEach(([k, e]) => { if (sent.get(k) === e) sent.delete(k); }); emit(); };
  const listener = savedListeners.get(id);
  if (listener) listener(release); else release();
  emit();
  if (!failed && pending.size) flush();
}

export const retry = () => { failed = false; message = ''; if (pending.size) flush(); else { state = 'idle'; emit(); } };

/** gravações diretas (criar item, preferências…) também aparecem no indicador */
export function track(active: boolean) { direct += active ? 1 : -1; emit(); }

export const onSaved = (id: string, fn: Saved) => { savedListeners.set(id, fn); return () => { savedListeners.delete(id); }; };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const getState = () => ({ state, message });
export function useSync() {
  useSyncExternalStore(subscribe, () => version);
  return getState();
}
export function reset() { pending.clear(); inflight.clear(); sent.clear(); failed = false; direct = 0; message = ''; state = 'idle'; clearTimeout(timer); }

if (typeof window !== 'undefined') {
  addEventListener('online', retry);
  addEventListener('beforeunload', e => { if (pending.size || inflight.size) { flush(); e.preventDefault(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden && !failed) flush(); });
}

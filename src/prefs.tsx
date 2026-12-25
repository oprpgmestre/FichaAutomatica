/** Preferências do app, guardadas na aba App_Prefs da planilha aberta. */
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { appRows, enqueue, saveAppRows } from './google/sheets';

export const THEME = [['bg', 'Fundo', '#0f1115'], ['panel', 'Painéis', '#171a21'], ['text', 'Texto', '#e7e9ee'], ['acc', 'Destaque', '#f5b301']] as const;
export const HEX = /^#[0-9a-f]{6}$/i;

interface Prefs {
  prefs: Record<string, string>; set: (changes: Record<string, string>) => void;
  editing: boolean; setEditing: (v: boolean) => void; error: string;
}
const Context = createContext<Prefs>({ prefs: {}, set: () => {}, editing: false, setEditing: () => {}, error: '' });
export const usePrefs = () => useContext(Context);

/** texto escuro ou claro, conforme o fundo */
const on = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return .299 * (n >> 16 & 255) + .587 * (n >> 8 & 255) + .114 * (n & 255) > 150 ? '#14161b' : '#ffffff';
};

function applyTheme(p: Record<string, string>) {
  const root = document.documentElement.style;
  const value = (k: string) => HEX.test(p['theme.' + k] ?? '') ? p['theme.' + k] : '';
  const put = (name: string, v: string) => v ? root.setProperty(name, v) : root.removeProperty(name);
  const bg = value('bg'), text = value('text'), acc = value('acc'), panel = value('panel');
  const mix = (a: string, pct: number, b: string) => `color-mix(in srgb, ${a} ${pct}%, ${b})`;
  put('--bg', bg); put('--text', text); put('--acc', acc); put('--panel', panel);
  put('--on', acc && on(acc));
  const custom = bg || text || panel;
  const fg = text || '#e7e9ee', base = panel || '#171a21';
  put('--panel2', custom ? mix(fg, 6, base) : '');
  put('--line', custom ? mix(fg, 18, base) : '');
  put('--muted', custom ? mix(fg, 75, bg || '#0f1115') : '');
  put('--scale', p['theme.scale'] ?? '');
  root.colorScheme = bg && on(bg) === '#14161b' ? 'light' : 'dark';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg || '#0f1115');
}

export function PrefsProvider({ id, children }: { id: string; children: ReactNode }) {
  const [prefs, setPrefs] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    setPrefs({}); setEditing(false); setError('');
    if (!id) return;
    let alive = true;
    enqueue(() => appRows(id, 'App_Prefs')).then(
      rows => alive && setPrefs(Object.fromEntries(rows.filter(r => r[0]).map(r => [String(r[0]), String(r[1] ?? '')]))),
      e => alive && setError(e.message));
    return () => { alive = false; };
  }, [id]);
  useEffect(() => applyTheme(prefs), [prefs]);

  const set: Prefs['set'] = changes => {
    setPrefs(p => ({ ...p, ...changes })); setError('');
    void saveAppRows(id, 'App_Prefs', ['chave', 'valor'], rows => [
      ...rows.filter(r => r[0] && !(String(r[0]) in changes)), ...Object.entries(changes)
    ]).catch(e => setError(`Preferência não salva: ${e.message}`));
  };
  return <Context.Provider value={{ prefs, set, editing, setEditing, error }}>{children}</Context.Provider>;
}

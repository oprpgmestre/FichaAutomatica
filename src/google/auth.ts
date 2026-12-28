// Sessão guardada no localStorage (token de ~1 h). O Client ID é público (não é segredo).
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const SCOPES = 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.appdata';

const KEY = 'ficha.sessao', MARGIN = 60_000;
export interface User { name: string; email: string }
interface Session { token: string; expiresAt: number; user?: User }

const stored = (): Session | undefined => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') ?? undefined; } catch { return undefined; } };
const store = (s?: Session) => { try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* armazenamento bloqueado: fica só em memória */ } };

let token = '';
let renewing: Promise<boolean> | undefined;
let client: any;
let pending: { ok: () => void; fail: (e: Error) => void } | null = null;

export const getToken = () => token;
/** token recusado: esquece o token, mas lembra que havia sessão (para renovar ao reabrir) */
export const clearToken = () => { token = ''; const s = stored(); if (s) store({ ...s, token: '', expiresAt: 0 }); };
export const hasSession = () => !!stored();
export const getUser = () => stored()?.user;
export const setUser = (user: User) => { const s = stored(); if (s) store({ ...s, user }); };

/** Reaproveita o token salvo se ainda faltar mais de 1 min para expirar. */
export function restore(): boolean {
  const s = stored();
  if (!s?.token || s.expiresAt - Date.now() <= MARGIN) return false;
  token = s.token;
  return true;
}

/** Tenta um token novo sem passar pela tela de login. `used`: o token que foi recusado. */
export function renew(used = token): Promise<boolean> {
  if (token && token !== used) return Promise.resolve(true);   // outra chamada já renovou
  if (!client || !stored()) return Promise.resolve(false);
  return renewing ??= signIn().then(() => true, () => false).finally(() => { renewing = undefined; });
}

export function signOut() {
  if (token) (window as any).google?.accounts.oauth2.revoke(token, () => {});
  token = '';
  store();
  try { Object.keys(localStorage).filter(k => k.startsWith('ficha.cache.')).forEach(k => localStorage.removeItem(k)); } catch { /* sem armazenamento */ }
}

/** Carrega o GIS antes do clique, para o popup não ser bloqueado. */
export function initAuth(): Promise<void> {
  if (!CLIENT_ID) return Promise.reject(new Error('Falta configurar VITE_GOOGLE_CLIENT_ID.'));
  return new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = () => {
      client = (window as any).google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: SCOPES,
        callback: (r: any) => {
          if (r.error) pending?.fail(new Error(r.error_description || r.error));
          else {
            token = r.access_token;
            store({ user: stored()?.user, token, expiresAt: Date.now() + (Number(r.expires_in) || 3600) * 1000 });
            pending?.ok();
          }
        },
        error_callback: () => pending?.fail(new Error('Login cancelado ou popup bloqueado.'))
      });
      ok();
    };
    s.onerror = () => fail(new Error('Não foi possível carregar o login do Google.'));
    document.head.appendChild(s);
  });
}

export function signIn(): Promise<void> {
  return new Promise((ok, fail) => { pending = { ok, fail }; client.requestAccessToken({ prompt: '' }); });
}

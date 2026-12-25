// Token só em memória. O Client ID é público (não é segredo).
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const SCOPES = 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.appdata';

let token = '';
let client: any;
let pending: { ok: () => void; fail: (e: Error) => void } | null = null;

export const getToken = () => token;
export const clearToken = () => { token = ''; };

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
          else { token = r.access_token; pending?.ok(); }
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

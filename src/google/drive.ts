import { clearToken, getToken, renew, type User } from './auth';
import { SessionError } from './sheets';

async function call(url: string, init: RequestInit) {
  const used = getToken();
  const send = (token: string) => fetch(url, { ...init, cache: 'no-store', headers: { Authorization: `Bearer ${token}`, ...init.headers } });
  let res = await send(used);
  if (res.status === 401 && await renew(used)) res = await send(getToken());
  if (res.status === 401) { clearToken(); throw new SessionError('Sessão expirada. Entre novamente.'); }
  if (!res.ok) throw new Error(`Erro ${res.status} no Google Drive.`);
  return res.status === 204 ? null : res.json();
}

/** Envia a imagem e libera leitura por link (necessário para IMAGE() e para o mestre ver). */
export async function uploadImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Escolha um arquivo de imagem.');
  const body = new FormData();
  body.append('metadata', new Blob([JSON.stringify({ name: file.name })], { type: 'application/json' }));
  body.append('file', file);
  const { id } = await call('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', body });
  await call(`https://www.googleapis.com/drive/v3/files/${id}/permissions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'reader', type: 'anyone' })
  });
  return id;
}
export const trashFile = (id: string) => call(`https://www.googleapis.com/drive/v3/files/${id}`, {
  method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true })
});
export const imageUrl = (id: string) => `https://lh3.googleusercontent.com/d/${id}`;

// ---------- links salvos: um arquivo na área oculta do app no Drive de cada conta ----------
export interface Link { id: string; kind: 'ficha' | 'mesa'; name: string }
const FILES = 'https://www.googleapis.com/drive/v3/files', UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const JSON_TYPE = { 'Content-Type': 'application/json' };

async function linksFile(): Promise<string | undefined> {
  const r = await call(`${FILES}?spaces=appDataFolder&q=${encodeURIComponent("name='links.json'")}&fields=files(id)`, {});
  return r.files[0]?.id;
}
export async function loadLinks(): Promise<Link[]> {
  const file = await linksFile();
  return file ? await call(`${FILES}/${file}?alt=media`, {}) : [];
}
let queue: Promise<unknown> = Promise.resolve();
/** lê, altera e grava, uma alteração por vez */
export function changeLinks(change: (links: Link[]) => Link[]): Promise<Link[]> {
  const next = queue.then(async () => {
    let file = await linksFile();
    const links = change(file ? await call(`${FILES}/${file}?alt=media`, {}) : []);
    file ??= (await call(`${FILES}?fields=id`, { method: 'POST', headers: JSON_TYPE, body: JSON.stringify({ name: 'links.json', parents: ['appDataFolder'] }) })).id as string;
    await call(`${UPLOAD}/${file}?uploadType=media`, { method: 'PATCH', headers: JSON_TYPE, body: JSON.stringify(links) });
    return links;
  });
  queue = next.catch(() => {});
  return next;
}

/** Nome e e-mail de quem entrou (não precisa de permissão extra). */
export async function loadUser(): Promise<User> {
  const { user } = await call('https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)', {});
  return { name: user.displayName ?? '', email: user.emailAddress ?? '' };
}

import { clearToken, getToken } from './auth';
import { SessionError } from './sheets';

async function call(url: string, init: RequestInit) {
  const res = await fetch(url, { ...init, cache: 'no-store', headers: { Authorization: `Bearer ${getToken()}`, ...init.headers } });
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

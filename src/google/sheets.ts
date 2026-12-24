import { clearToken, getToken } from './auth';

export type Value = string | number | boolean;
export type Grid = Value[][];
export interface Cell { range: string; expected: Value; next: Value }

export class SessionError extends Error {}
export class ConflictError extends Error {}

const API = 'https://sheets.googleapis.com/v4/spreadsheets/';
export const RETRY = { baseMs: 800 };

async function call<T>(path: string, body?: unknown): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(API + path, {
      method: body ? 'POST' : 'GET',
      cache: 'no-store',
      headers: { Authorization: `Bearer ${getToken()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    if (res.ok) return res.json();
    if (res.status === 401) { clearToken(); throw new SessionError('Sessão expirada. Entre novamente.'); }
    // só leituras e gravações de valores passam por aqui: repetir é seguro
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await new Promise(r => setTimeout(r, RETRY.baseMs * 2 ** attempt));
      continue;
    }
    if (res.status === 403) throw new Error('Sem permissão nesta planilha. Peça acesso ao dono (editor para alterar).');
    if (res.status === 404) throw new Error('Planilha não encontrada. Confira o link.');
    const info = await res.json().catch(() => null);
    throw new Error(info?.error?.message ?? `Erro ${res.status} na API do Google.`);
  }
}

export function sheetId(text: string): string {
  const s = text.trim();
  return /\/spreadsheets\/d\/([\w-]{15,})/.exec(s)?.[1] ?? (/^[\w-]{25,}$/.test(s) ? s : '');
}

export async function meta(id: string) {
  const r = await call<{ properties: { title: string }; sheets: { properties: { title: string } }[] }>(
    `${id}?fields=properties.title,sheets.properties.title`);
  return { title: r.properties.title, tabs: r.sheets.map(s => s.properties.title) };
}

/** Várias faixas em uma única chamada. */
export async function read(id: string, ranges: string[]): Promise<Grid[]> {
  const q = ranges.map(r => 'ranges=' + encodeURIComponent(r)).join('&');
  const r = await call<{ valueRanges: { values?: Grid }[] }>(`${id}/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&${q}`);
  return r.valueRanges.map(v => v.values ?? []);
}

let queue: Promise<unknown> = Promise.resolve();

/**
 * Relê as células e só grava se ainda tiverem o valor que o usuário viu.
 * Gravações entram em fila. RAW: texto nunca vira fórmula.
 */
export function write(id: string, cells: Cell[]): Promise<void> {
  const job = queue.then(async () => {
    const now = await read(id, cells.map(c => c.range));
    if (cells.some((c, i) => (now[i][0]?.[0] ?? '') !== c.expected))
      throw new ConflictError('Esse valor mudou na planilha. Atualizei a tela; confira e tente de novo.');
    await call(`${id}/values:batchUpdate`, {
      valueInputOption: 'RAW',
      data: cells.map(c => ({ range: c.range, values: [[c.next]] }))
    });
  });
  queue = job.catch(() => {});
  return job;
}

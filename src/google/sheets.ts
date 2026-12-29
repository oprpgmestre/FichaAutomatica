import { clearToken, getToken, renew } from './auth';

export type Value = string | number | boolean;
export type Grid = Value[][];
export interface Cell { range: string; expected: Value; next: Value }

export class SessionError extends Error {}
export class ConflictError extends Error {}

const API = 'https://sheets.googleapis.com/v4/spreadsheets/';
export const RETRY = { baseMs: 1000 };

// cota do Google: ~60 leituras por minuto por usuário. As leituras fazem fila em vez de estourar.
export const LIMIT = { simultaneas: 3, porMinuto: 55, intervaloMs: 100 };
let ativas = 0;
const inicios: number[] = [], espera: (() => void)[] = [];
const dormir = (ms: number) => new Promise(r => setTimeout(r, ms));
async function vaga() {
  while (ativas >= LIMIT.simultaneas) await new Promise<void>(r => espera.push(r));
  ativas++;
  for (;;) {
    const agora = Date.now();
    while (inicios.length && agora - inicios[0] >= 60_000) inicios.shift();
    const falta = Math.max(inicios.length >= LIMIT.porMinuto ? inicios[0] + 60_000 - agora : 0, (inicios[inicios.length - 1] ?? 0) + LIMIT.intervaloMs - agora);
    if (falta <= 0) break;
    await dormir(falta);
  }
  inicios.push(Date.now());
}
const liberar = () => { ativas--; espera.shift()?.(); };

/** o indicador "Salvando…" escuta todas as gravações */
export const activity = { on: (_active: boolean) => {} };
// leituras idênticas em andamento viram uma só; qualquer gravação descarta as antigas
const emVoo = new Map<string, Promise<Grid[]>>();
async function call<T>(path: string, body?: unknown, retry = true): Promise<T> {
  if (!body) return request<T>(path, body, retry);
  activity.on(true); emVoo.clear();
  try { return await request<T>(path, body, retry); } finally { emVoo.clear(); activity.on(false); }
}

async function request<T>(path: string, body?: unknown, retry = true): Promise<T> {
  let renewed = false;
  for (let attempt = 0; ; attempt++) {
    const used = getToken();
    if (!body) await vaga();
    let res: Response;
    try {
      res = await fetch(API + path, {
        method: body ? 'POST' : 'GET',
        cache: 'no-store',
        headers: { Authorization: `Bearer ${used}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined
      });
    } finally { if (!body) liberar(); }
    if (res.ok) return res.json();
    // 401 = nada foi executado: renovar e repetir é seguro
    if (res.status === 401 && !renewed && await renew(used)) { renewed = true; continue; }
    if (res.status === 401) { clearToken(); throw new SessionError('Sessão expirada. Entre novamente.'); }
    // estrutura (inserir linhas/abas) não é repetível: retry = false
    // 429 (cota): espera dobrando até passar de um minuto; 5xx: três tentativas
    if (retry && (res.status === 429 && attempt < 6 || res.status >= 500 && attempt < 3)) {
      await dormir(RETRY.baseMs * 2 ** attempt * (1 + Math.random() / 4));
      continue;
    }
    if (res.status === 403) throw new Error('Sem permissão nesta planilha. Peça acesso ao dono (editor para alterar).');
    if (res.status === 404) throw new Error('Planilha não encontrada. Confira o link.');
    if (res.status === 429) throw new Error('O Google limitou as leituras por agora. Aguarde um minuto e atualize.');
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
export function read(id: string, ranges: string[]): Promise<Grid[]> {
  const q = ranges.map(r => 'ranges=' + encodeURIComponent(r)).join('&');
  const path = `${id}/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&${q}`;
  let p = emVoo.get(path);
  if (!p) {
    const nova: Promise<Grid[]> = call<{ valueRanges: { values?: Grid }[] }>(path).then(r => r.valueRanges.map(v => v.values ?? []));
    const fim = () => { if (emVoo.get(path) === nova) emVoo.delete(path); };
    nova.then(fim, fim);
    emVoo.set(path, p = nova);
  }
  return p;
}

let queue: Promise<unknown> = Promise.resolve();
/** Todas as gravações passam por uma única fila. */
export function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const job = queue.then(fn);
  queue = job.catch(() => {});
  return job;
}

export const batch = (id: string, requests: object[]) => call<any>(`${id}:batchUpdate`, { requests }, false);
export const grid = (id: string, range: string, fields: string) =>
  call<any>(`${id}?ranges=${encodeURIComponent(range)}&fields=${encodeURIComponent(fields)}`);

export interface Tab { sheetId: number; rows: number; cols: number; widths: number[] }
export async function tabs(id: string): Promise<Record<string, Tab>> {
  const r = await call<any>(`${id}?fields=sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)),data.columnMetadata.pixelSize)`);
  return Object.fromEntries(r.sheets.map((s: any) => [s.properties.title, {
    sheetId: s.properties.sheetId, rows: s.properties.gridProperties?.rowCount ?? 1000, cols: s.properties.gridProperties?.columnCount ?? 26,
    widths: (s.data?.[0]?.columnMetadata ?? []).map((c: any) => c.pixelSize ?? 100)
  }]));
}

/** Abas próprias do app (App_*): criadas na primeira gravação. */
export async function appRows(id: string, tab: string): Promise<Grid> {
  // uma requisição só: aba que ainda não existe responde "Unable to parse range"
  try { return (await read(id, [`${tab}!A2:F`]))[0]; }
  catch (e) { if (/parse range/i.test((e as Error).message)) return []; throw e; }
}
export const saveAppRows = (id: string, tab: string, header: string[], change: (rows: Grid) => Grid) => enqueue(async () => {
  if (!(await tabs(id))[tab]) await batch(id, [{ addSheet: { properties: { title: tab } } }]);
  const [old] = await read(id, [`${tab}!A2:F`]);
  const next = change(old.map(r => [...r]));
  const blank = Array.from({ length: Math.max(0, old.length - next.length) }, () => header.map(() => ''));
  const data = [header, ...next.map(r => header.map((_, i) => r[i] ?? '')), ...blank];
  await call(`${id}/values:batchUpdate`, { valueInputOption: 'RAW', data: [{ range: `${tab}!A1`, values: data }] });
});

/**
 * Relê as células e só grava se ainda tiverem o valor que o usuário viu.
 * Gravações entram em fila. RAW: texto nunca vira fórmula.
 */
export function write(id: string, cells: Cell[]): Promise<void> {
  return enqueue(async () => {
    const now = await read(id, cells.map(c => c.range));
    if (cells.some((c, i) => (now[i][0]?.[0] ?? '') !== c.expected))
      throw new ConflictError('Esse valor mudou na planilha. Atualizei a tela; confira e tente de novo.');
    await put(id, cells.map(c => ({ range: c.range, values: [[c.next]] })));
  });
}
export const put = (id: string, data: { range: string; values: Grid }[]) =>
  call<void>(`${id}/values:batchUpdate`, { valueInputOption: 'RAW', data });

import { useEffect, useRef, useState } from 'react';
import { type Value, appRows, batch, enqueue, put, saveAppRows, tabs, type Grid } from '../google/sheets';
import { imageUrl, trashFile, uploadImage } from '../google/drive';
import { Card, Esqueleto, Field, Zoom } from '../ui';
import { background, checkbox, loadFicha, range, rgb, str, wipe } from './model';
import { RichText } from './RichText';
import { Blocks } from '../blocks';
import type { Ctx } from './FichaView';

const BIO = [['Altura', 'B6'], ['Peso', 'E6'], ['Idade', 'H6'], ['Alinhamento', 'B8'], ['Lugar de origem', 'F8'], ['Comida favorita', 'B10'], ['Hobby', 'F10']];
// [título, fatia de BIO]
const GROUPS = [['Físico', 0, 3], ['Origem e índole', 3, 5], ['Gostos', 5, 7]] as const;
export const NOTE_CELLS = [34, 36, 38, 40, 42, 44, 46, 48];
export const textBlocks = (rows: Grid) => {
  const list: number[] = [];
  for (let t = 18; t + 10 < rows.length; t += 13) if (str(rows[t + 10]?.[2]).includes('Apagar Bloco')) list.push(t);
  return list;
};

async function addBlock(id: string, accent: string, onAccent: string) {
  const [t, list] = [await tabs(id), textBlocks((await loadFicha(id)).details)];
  let top = 18;
  while (list.includes(top)) top += 13;
  const d = t.Detalhes;
  const fmt = (bg: string, fg: string, extra: object = {}) => ({ backgroundColor: rgb(bg), textFormat: { foregroundColor: rgb(fg), bold: true }, verticalAlignment: 'MIDDLE', ...extra });
  const paint = (r: object, userEnteredFormat: object) => ({ repeatCell: { range: r, cell: { userEnteredFormat }, fields: 'userEnteredFormat' } });
  const merge = (r: object) => ({ mergeCells: { range: r, mergeType: 'MERGE_ALL' } });
  const title = range(d.sheetId, top, 2, 1, 10), body = range(d.sheetId, top + 1, 2, 10, 10), label = range(d.sheetId, top + 11, 3, 1, 9), box = range(d.sheetId, top + 11, 2, 1, 1);
  const grow = top + 12 - d.rows;
  await batch(id, [
    ...(grow > 0 ? [{ appendDimension: { sheetId: d.sheetId, dimension: 'ROWS', length: grow } }] : []),
    merge(title), paint(title, fmt(accent, onAccent, { horizontalAlignment: 'CENTER' })),
    merge(body), paint(body, { backgroundColor: rgb('#171a21'), textFormat: { foregroundColor: rgb('#e7e9ee') }, verticalAlignment: 'TOP', wrapStrategy: 'WRAP' }),
    checkbox(box), paint(box, { backgroundColor: rgb('#1f232c') }), merge(label), paint(label, fmt('#1f232c', '#e7e9ee'))
  ]);
  await put(id, [{ range: `Detalhes!B${top}`, values: [['NOVO TÍTULO']] }, { range: `Detalhes!C${top + 11}`, values: [['🗑️ Apagar Bloco']] }, { range: `Detalhes!B${top + 11}`, values: [[false]] }]);
}

async function removeBlock(id: string, top: number) {
  const [t, bg] = await Promise.all([tabs(id), background(id, 'Detalhes')]);
  await batch(id, wipe(range(t.Detalhes.sheetId, top, 2, 12, 10), bg));
}

const half = (): 3 | 6 => innerWidth < 700 ? 6 : 3;

export function Perfil({ id, f, set, run }: Ctx) {
  const [part, setPart] = useState('Biografia');
  return <>
    <nav className="tabs sub">{['Biografia', 'Textos', 'Notas', 'Trilha', 'Imagens'].map(p => <button key={p} aria-current={p === part} onClick={() => setPart(p)}>{p}</button>)}</nav>
    {part === 'Biografia' && <div className="bento auto">
      {GROUPS.map(([title, from, to]) => <Card key={title} title={title}><div className="fields">
        {BIO.slice(from, to).map(([l, c]) => <Field key={c} label={l} value={f.at(`Detalhes!${c}`)} onSave={v => set(`Detalhes!${c}`, v)} />)}
      </div></Card>)}
      <Card title="Proficiências"><p className="pre">{String(f.at('Detalhes!B12')) || '—'}</p></Card>
      <Card title="Objetivo"><RichText id={id} cell="Detalhes!B14" label="Objetivo" /></Card>
    </div>}
    {part === 'Textos' && <>
      <Blocks screen="textos" items={textBlocks(f.details).map(top => ({ key: `t:${top}`, size: half(), node: <Card>
        <Field label="Título" value={f.at(`Detalhes!B${top}`)} onSave={v => set(`Detalhes!B${top}`, v)} />
        <RichText id={id} cell={`Detalhes!B${top + 1}`} label="Texto" />
        <button className="danger" onClick={() => confirm('Apagar este bloco e todo o texto?') && run(() => enqueue(() => removeBlock(id, top)))}>Apagar bloco</button>
      </Card> }))} />
      <button className="primary wide" onClick={() => run(() => enqueue(() => addBlock(id, str(f.at('Utils!B34')) || '#f5b301', str(f.at('Utils!B37')) || '#14161b')))}>＋ Área de texto</button>
    </>}
    {part === 'Notas' && <Notas id={id} f={f} set={set} run={run} />}
    {part === 'Trilha' && <Trilhas id={id} f={f} set={set} run={run} />}
    {part === 'Imagens' && <Imagens id={id} f={f} set={set} run={run} />}
  </>;
}

function Notas({ id, f, set, run }: Pick<Ctx, 'id' | 'f' | 'set' | 'run'>) {
  const [notes, setNotes] = useState<Grid>([]);
  const load = () => appRows(id, 'App_Notas').then(setNotes);
  useEffect(() => { void load(); }, [id]);
  const change = (fn: (r: Grid) => Grid) => run(async () => { await saveAppRows(id, 'App_Notas', ['id', 'texto'], fn); await load(); });
  return <>
    <Blocks screen="notas" items={[
      ...NOTE_CELLS.map((r, i) => ({ key: `n:${r}`, size: half(), node: <Card><Field area label={`Nota ${i + 1}`} value={f.at(`Detalhes!M${r}`)} onSave={v => set(`Detalhes!M${r}`, v)} /></Card> })),
      ...notes.filter(n => n[0]).map(([key, text]) => ({ key: `a:${key}`, size: half(), node: <Card>
        <Field area label="Nota extra" value={text ?? ''} onSave={v => change(rows => rows.map(r => r[0] === key ? [key, v] : r))} />
        <button className="danger" onClick={() => confirm('Apagar nota?') && change(rows => rows.filter(r => r[0] !== key))}>Apagar</button>
      </Card> }))
    ]} />
    <button className="primary wide" onClick={() => change(rows => [...rows, [crypto.randomUUID(), '']])}>＋ Nota</button>
  </>;
}

/** As 5 trilhas da ficha mais as extras (aba App_Trilhas). */
function Trilhas({ id, f, set, run }: Pick<Ctx, 'id' | 'f' | 'set' | 'run'>) {
  const [extra, setExtra] = useState<Grid>([]);
  const load = () => appRows(id, 'App_Trilhas').then(setExtra);
  useEffect(() => { void load(); }, [id]);
  const change = (fn: (r: Grid) => Grid) => {
    setExtra(fn);   // aparece na hora; a planilha recebe em seguida
    run(async () => { try { await saveAppRows(id, 'App_Trilhas', ['id', 'nome', 'link'], fn); } finally { await load(); } });
  };
  const card = (key: string, name: Value, url: string, save: (col: 1 | 2, v: string) => void, remove?: () => void) => <Card key={key}>
    <Field label="Nome / tema" value={name} onSave={v => save(1, v)} />
    <Field label="Link (YouTube, Spotify ou Drive)" value={url} onSave={v => save(2, v)} />
    <Player url={url} />
    {remove && <button className="danger" onClick={remove}>Apagar</button>}
  </Card>;
  return <>
    <div className="bento auto">
      {[27, 28, 29, 30, 31].map(r => card(`f${r}`, f.at(`Detalhes!M${r}`), str(f.at(`Detalhes!O${r}`)), (col, v) => set(`Detalhes!${col === 1 ? 'M' : 'O'}${r}`, v)))}
      {extra.filter(r => r[0]).map(([key, name, url]) => card(String(key), name ?? '', str(url),
        (col, v) => change(rows => rows.map(r => r[0] === key ? [0, 1, 2].map(c => c === col ? v : r[c] ?? '') : r)),
        () => confirm('Apagar trilha?') && change(rows => rows.filter(r => r[0] !== key))))}
    </div>
    <button className="primary wide add-trail" onClick={() => { const key = crypto.randomUUID(); change(rows => [...rows, [key, '', '']]); }}>＋ Nova trilha</button>
  </>;
}

function Player({ url }: { url: string }) {
  const yt = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/))([\w-]{11})/.exec(url)?.[1];
  const sp = /open\.spotify\.com\/(?:intl-\w+\/)?(track|album|playlist|episode)\/(\w+)/.exec(url);
  const dv = /drive\.google\.com\/file\/d\/([\w-]+)/.exec(url)?.[1];
  const src = yt ? `https://www.youtube-nocookie.com/embed/${yt}` : sp ? `https://open.spotify.com/embed/${sp[1]}/${sp[2]}` : dv ? `https://drive.google.com/file/d/${dv}/preview` : '';
  if (src) return <iframe className="player" src={src} height={sp ? 152 : dv ? 80 : 200} allow="autoplay; encrypted-media" title="Trilha" />;
  return /^https:\/\/.{8,}/.test(url) ? <audio className="wide" controls src={url} /> : null;
}

function Imagens({ id, set, run, f }: Pick<Ctx, 'id' | 'f' | 'set' | 'run'>) {
  const [list, setList] = useState<Grid>();
  const [fase, setFase] = useState('');     // envio em andamento
  const [saindo, setSaindo] = useState(''); // imagem sendo removida
  const arquivo = useRef<HTMLInputElement>(null);
  const load = () => appRows(id, 'App_Imagens').then(setList);
  useEffect(() => { void load().catch(() => setList([])); }, [id]);
  const ocupado = !!fase || !!saindo;
  const alvo = useRef('');                  // imagem a substituir ('' = nova)
  const [arrasto, setArrasto] = useState<{ de: string; para: string }>();
  const save = (fn: (r: Grid) => Grid) => saveAppRows(id, 'App_Imagens', ['fileId', 'nome'], fn).then(load);
  const escolher = (id: string) => { alvo.current = id; arquivo.current?.click(); };
  /** adiciona, ou troca a imagem escolhida (inclusive onde ela é a foto Saudável/Ferido) */
  const enviar = (file?: File) => {
    const antiga = alvo.current;
    if (!file) return;
    setFase('Enviando ao Drive…');
    run(async () => {
      try {
        const novo = await uploadImage(file);
        setFase('Gravando na ficha…');
        await save(r => antiga ? r.map(x => x[0] === antiga ? [novo, file.name] : x) : [...r, [novo, file.name]]);
        if (!antiga) return;
        for (const cell of ['Extras!C30', 'Extras!C32']) if (f.at(cell) === imageUrl(antiga)) set(cell, imageUrl(novo));
        await trashFile(antiga).catch(() => {});
      } finally { setFase(''); }
    });
  };
  /** nova ordem: aparece na hora e a planilha recebe em seguida */
  const mover = (de: string, para: string) => {
    if (de === para) return;
    const ordenar = (rows: Grid) => {
      const r = rows.filter(x => x[0]), a = r.findIndex(x => x[0] === de), b = r.findIndex(x => x[0] === para);
      if (a < 0 || b < 0) return rows;
      r.splice(b, 0, ...r.splice(a, 1));
      return r;
    };
    setList(l => l && ordenar(l));
    run(async () => { try { await save(ordenar); } catch (e) { await load(); throw e; } });
  };
  return <>
    <p className="chip">As imagens vão para o seu Drive, visíveis a quem tiver o link.</p>
    <input ref={arquivo} type="file" accept="image/*" hidden onChange={e => { enviar(e.target.files?.[0]); e.target.value = ''; }} />
    {!list && <Esqueleto tipo="lista" />}
    <div className="gallery">{list?.filter(r => r[0]).map(([fileId, name]) => {
      const url = imageUrl(String(fileId));
      const chave = String(fileId);
      return <Card key={chave}><div data-img={chave} className={arrasto?.para === chave && arrasto.de !== chave ? 'alvo' : arrasto?.de === chave ? 'movendo' : undefined}>
        <button type="button" className="grip" aria-label={`Mover ${name} (arraste ou use as setas)`}
          onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); setArrasto({ de: chave, para: chave }); }}
          onPointerMove={e => {
            const para = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-img]')?.dataset.img;
            if (arrasto && para && para !== arrasto.para) setArrasto({ ...arrasto, para });
          }}
          onPointerUp={() => { if (arrasto) mover(arrasto.de, arrasto.para); setArrasto(undefined); }}
          onPointerCancel={() => setArrasto(undefined)}
          onKeyDown={e => {
            const passo = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : 0;
            const ids = (list ?? []).filter(r => r[0]).map(r => String(r[0])), vizinha = ids[ids.indexOf(chave) + passo];
            if (passo && vizinha) { e.preventDefault(); mover(chave, vizinha); }
          }}>⠿ Mover</button>
        <Zoom src={url} alt={String(name)} />
        <button aria-pressed={f.at('Extras!C30') === url} onClick={() => set('Extras!C30', url)}>Saudável</button>
        <button aria-pressed={f.at('Extras!C32') === url} onClick={() => set('Extras!C32', url)}>Ferido</button>
        <button className="trocar" disabled={ocupado} aria-busy={!!fase && alvo.current === chave} onClick={() => escolher(chave)}>⇄ Trocar</button>
        <button className="danger" disabled={ocupado} aria-busy={saindo === fileId} onClick={() => {
          if (!confirm('Remover da biblioteca e mandar para a lixeira do Drive?')) return;
          setSaindo(String(fileId));
          run(async () => { try { await trashFile(String(fileId)); await save(r => r.filter(x => x[0] !== fileId)); } finally { setSaindo(''); } });
        }}>{saindo === fileId ? 'Removendo…' : 'Remover'}</button>
      </div></Card>;
    })}
      {/* vaga vazia: sempre na próxima posição da grade */}
      {list && <Card>
        <button type="button" className="grip" aria-hidden tabIndex={-1} disabled />
        <button type="button" className="solta" disabled={ocupado} aria-busy={!!fase && !alvo.current} aria-label="Adicionar imagem" onClick={() => escolher('')}
          onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); alvo.current = ''; if (!ocupado) enviar(e.dataTransfer.files[0]); }}>
          <span role="status">{(!alvo.current && fase) || '＋'}</span></button>
      </Card>}
    </div>
  </>;
}

import { SLOTS } from './Grade';
import { usePrefs } from '../prefs';
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { appRows, saveAppRows, type Grid, type Value } from '../google/sheets';
import { Blocks, useLayout, type Block } from '../blocks';
import { useSheet } from '../useSheet';
import { Modal, focado, Card, Field, Select, useDelta, NumberInput, Picker, Collapse, Esqueleto, Zoom, modDados } from '../ui';
import { expressao } from '../mesa/model';
import { showRoll } from '../Dice';
import { Icon, type IconName } from '../icons';
import * as sync from '../sync';
import { usaAtalho, instalarAtalho, dadosDe, resistenciaDaRaca, ITEM_CELLS, loadDb, loadFicha, clearDb, rest, updatePending, num, str, type Db, type Ficha } from './model';
import { Evolucao } from './Evolucao';
import { Habilidades, Inventario } from './Cartoes';
import { NOTE_CELLS, Perfil, textBlocks } from './Perfil';
import { RichText } from './RichText';

const TABS = ['Jogo', 'Atributos', 'Habilidades', 'Itens', 'Perfil', 'Evolução'] as const;
const TAB_ICON = { Jogo: 'jogo', Atributos: 'atributos', Habilidades: 'habilidades', Itens: 'itens', Perfil: 'perfil', 'Evolução': 'evolucao' } as const;
const STATUS = ['Vida', 'Sanidade', 'Estamina', 'Slot', 'PE'];
const TONE = ['#e5484d', '#8e7cff', '#30c27a', '#1fb6d4', '#5b8def'];

export interface Ctx {
  id: string; f: Ficha;
  /** grava uma célula; `rules` recalcula as pendências */
  set: (ref: string, next: Value, rules?: boolean) => void;
  /** `optimistic` mostra o resultado antes da planilha responder */
  run: (fn: () => Promise<unknown>, optimistic?: (f: Ficha) => Ficha) => void;
  db: Db; busy: boolean; status: { error: string; note: string };
}

export function FichaView({ id, onSession }: { id: string; onSession: () => void }) {
  const [tab, setTab] = useState<typeof TABS[number]>('Jogo');
  const { data, error, busy, refresh, save } = useSheet(id, async () => {
    const [f, db] = await Promise.all([loadFicha(id), loadDb(id)]);
    return { f, db };
  }, onSession);
  const [note, setNote] = useState('');
  const docked = usePrefs().prefs['layout.tabs'] === 'base';
  sync.useSync();
  useEffect(() => sync.onSaved(id, release => void refresh().then(ok => { if (ok) release(); })), [id, refresh]);
  const recheck = useCallback(() => updatePending(id), [id]);
  const efeito = str(data?.f.at('Ficha!I31'));
  useEffect(() => {
    if (usaAtalho(efeito)) void save(d => d, async () => { if (await instalarAtalho(id)) setNote('Atalho p<atributo> ativado nas fórmulas das perícias.'); });
  }, [id, efeito]);

  if (!data) return error ? <section><p className="error">{error}</p><button onClick={() => refresh()}>Tentar de novo</button></section> : <Esqueleto tipo="ficha" />;
  const { db } = data;
  // o que ainda está a caminho da planilha já aparece na tela
  const at = (ref: string) => sync.peek(id, ref) ?? data.f.at(ref);
  const f: Ficha = { ...data.f, at, items: data.f.items.map(i => ({ ...i,
    ...Object.fromEntries(ITEM_CELLS.map(([k, off, col]) => [k, sync.peek(id, `Ficha!${col}${i.row + off}`) ?? i[k]])) })) };
  const run: Ctx['run'] = (fn, optimistic) => {
    setNote('');
    sync.flush();   // o que está pendente vai antes da próxima operação
    void save(d => optimistic ? { ...d, f: optimistic(d.f) } : d, async () => { const r = await fn(); if (typeof r === 'string') setNote(r); });
  };
  const set: Ctx['set'] = (ref, next, rules) => {
    if (next !== f.at(ref)) sync.queue(id, ref, data.f.at(ref), next, rules ? recheck : undefined);
  };
  const ctx: Ctx = { id, f, set, run, db, busy, status: { error, note } };
  const pending = [...Array.from({ length: 10 }, (_, i) => i + 2), 14, 15, 16].map(r => str(f.at(`Utils!K${r}`))).filter(Boolean);
  const name = str(f.at('Ficha!B2'));

  const hurt = num(f.at('Ficha!L9')) > 0 && num(f.at('Ficha!K9')) / num(f.at('Ficha!L9')) <= .5;
  const avatar = str(f.at(hurt ? 'Extras!C32' : 'Extras!C30'));

  const nav = <nav className="tabs">{TABS.map(t => <button key={t} aria-current={t === tab} onClick={() => setTab(t)}><Icon name={TAB_ICON[t]} />{t}</button>)}</nav>;

  return <div className={docked ? 'ficha docked' : 'ficha'}>
    <header className="top">
      <div className="who">
        {avatar ? <Zoom className={hurt ? 'avatar hurt' : 'avatar'} src={avatar} alt="foto do personagem" /> : <span className="avatar" aria-hidden>🏴‍☠️</span>}
        <div className="grow">
          <h2>{name && !name.startsWith('[') ? name : 'Sem nome'} <span className="level">Nv {String(f.at('Ficha!D28'))}</span></h2>
          <div className="tags">{['I3', 'K3', 'M3', 'P3', 'S3'].map(c => str(f.at(`Ficha!${c}`))).filter(Boolean).map(c => <span className="pill" key={c}>{c}</span>)}</div>
        </div>
        <button onClick={() => { clearDb(); void refresh(); }} disabled={busy} aria-label="Atualizar ficha e base">{busy ? '…' : '⟳'}</button>
      </div>
      {!docked && nav}
    </header>
    {docked && <div className="top dock">{nav}</div>}
    <Collapse className={pending.length ? 'warn' : 'chip'} title={pending.length ? `⚠ ${pending.length} pendência(s)` : '✓ Ficha em ordem'}>
      {pending.map(p => <p key={p}>{p}</p>)}
      <button onClick={() => run(() => updatePending(id))}>Verificar ficha</button>
    </Collapse>
    {error && <p className="error" role="alert">{error}</p>}
    {note && <p className="note" role="status">{note}</p>}

    {tab === 'Jogo' && <Jogo {...ctx} />}
    {tab === 'Atributos' && <Atributos {...ctx} />}
    {tab === 'Habilidades' && <Habilidades {...ctx} />}
    {tab === 'Itens' && <Inventario {...ctx} />}
    {tab === 'Perfil' && <Perfil {...ctx} />}
    {tab === 'Evolução' && <Evolucao {...ctx} />}
  </div>;
}

/** Resistência da raça (planilha Dados) + extras do jogador (aba App_Resist). */
function Resistencias({ id, raca, link, run }: { id: string; raca: string; link: string; run: Ctx['run'] }) {
  const [daRaca, setRaca] = useState('');
  const [erro, setErro] = useState('');
  const [extra, setExtra] = useState<Grid>([]);
  const [edit, setEdit] = useState(false);
  useEffect(() => {
    let live = true;
    setRaca(''); setErro('');
    if (raca) resistenciaDaRaca(link, raca).then(t => live && setRaca(t), e => live && setErro(e.message));
    return () => { live = false; };
  }, [link, raca]);
  const load = () => appRows(id, 'App_Resist').then(setExtra);
  useEffect(() => { void load().catch(() => {}); }, [id]);
  const change = (fn: (r: Grid) => Grid) => {
    setExtra(fn);   // aparece na hora; a planilha recebe em seguida
    run(async () => { try { await saveAppRows(id, 'App_Resist', ['id', 'texto'], fn); } finally { await load(); } });
  };
  const lista = extra.filter(r => r[0]);
  return <div className="resist">
    <div className="bar"><small>Resistências</small><button aria-label="Editar resistências extras" title="Editar resistências extras" onClick={() => setEdit(true)}>✎</button></div>
    <p>{[daRaca, ...lista.map(r => str(r[1]))].filter(Boolean).join(' · ') || '—'}</p>
    {erro && <p className="warn">Resistência da raça indisponível: {erro}</p>}
    {edit && <Modal title="Resistências extras" onClose={() => setEdit(false)}>
      {daRaca && <p className="chip">Da raça ({raca}): {daRaca}</p>}
      {lista.map(([key, text]) => <div className="test" key={String(key)}>
        <input defaultValue={str(text)} aria-label="Resistência" placeholder="Ex.: frio" autoFocus={!str(text)}
          onBlur={e => { const v = e.target.value.trim(); if (v !== str(text)) change(rows => rows.map(r => r[0] === key ? [key, v] : r)); }} />
        <button className="danger" onClick={() => change(rows => rows.filter(r => r[0] !== key))}>Apagar</button>
      </div>)}
      <button className="primary wide" onClick={() => { const key = crypto.randomUUID(); change(rows => [...rows, [key, '']]); }}>＋ Adicionar</button>
    </Modal>}
  </div>;
}

function Jogo({ id, f, db, set, run }: Ctx) {
  const { layout, editing, update } = useLayout('jogo');
  const pins = layout.x ?? [];
  const [appNotes, setAppNotes] = useState<Grid>([]);
  const [mods, setMods] = useState({ critico: false, furtivo: false, outro: false, mult: '', bonus: '' });
  const needNotes = editing || pins.some(p => p.startsWith('a:'));
  const loadNotes = () => appRows(id, 'App_Notas').then(setAppNotes).catch(() => {});
  // f.cards só muda quando a planilha é relida (f é um objeto novo a cada desenho)
  useEffect(() => { if (needNotes) void loadNotes(); }, [id, needNotes, f.cards]);

  // tudo o que pode ser fixado na tela principal
  const pinnable: Record<string, { label: string; node: ReactNode }> = {};
  NOTE_CELLS.forEach((r, i) => { pinnable[`n:${r}`] = { label: `Nota ${i + 1}`,
    node: <Card><Field area label={`Nota ${i + 1}`} value={f.at(`Detalhes!M${r}`)} onSave={v => set(`Detalhes!M${r}`, v)} /></Card> }; });
  textBlocks(f.details).forEach(top => { pinnable[`t:${top}`] = { label: `Texto: ${f.at(`Detalhes!B${top}`)}`,
    node: <Card><RichText id={id} cell={`Detalhes!B${top + 1}`} label={String(f.at(`Detalhes!B${top}`))} /></Card> }; });
  appNotes.filter(n => n[0]).forEach(([key, text], i) => { pinnable[`a:${key}`] = { label: `Nota extra ${i + 1}`,
    node: <Card><Field area label={`Nota extra ${i + 1}`} value={text ?? ''} onSave={v => run(async () => {
      await saveAppRows(id, 'App_Notas', ['id', 'texto'], rows => rows.map(r => r[0] === key ? [key, v] : r)); await loadNotes();
    })} /></Card> }; });

  const hurt = num(f.at('Ficha!L9')) > 0 && num(f.at('Ficha!K9')) / num(f.at('Ficha!L9')) <= .5;
  const url = str(f.at(hurt ? 'Extras!C32' : 'Extras!C30'));
  const name = str(f.at('Ficha!B2'));
  const inspired = num(f.at('Ficha!K14')) >= 1;

  const items: Block[] = [
    { key: 'retrato', node: <Card><Field label="Nome do personagem" value={name} onSave={v => set('Ficha!B2', v)} />
      {url ? <Zoom className="portrait" src={url} alt={hurt ? 'Ferido' : 'Saudável'} /> : <p className="chip">Defina as imagens em Perfil ▸ Imagens.</p>}</Card> },
    ...STATUS.map((label, i): Block => ({ key: label, node: <Stat label={label} tone={TONE[i]} now={num(f.at(`Ficha!K${9 + i}`))} max={num(f.at(`Ficha!L${9 + i}`))}
      onSet={n => set(`Ficha!K${9 + i}`, n)} /> })),
    { key: 'inspiracao', size: 2, node: <Card title={<><Icon name="inspiracao" /> Inspiração</>}><button className="star" aria-pressed={inspired} onClick={() => set('Ficha!K14', inspired ? 0 : 1)}>{inspired ? '★' : '☆'}</button></Card> },
    { key: 'defesa', size: 2, node: <Card title={<><Icon name="defesa" /> Defesa</>}><b className="big">{String(f.at('Ficha!I16'))}</b><Resistencias id={id} raca={str(f.at('Utils!B4'))} link={str(f.at('Utils!B31'))} run={run} /></Card> },
    { key: 'desloc', size: 2, node: <Card title={<><Icon name="desloc" /> Desloc.</>}><b className="big">{String(f.at('Ficha!K16'))}</b></Card> },
    { key: 'descanso', node: <button className="primary wide" onClick={() => confirm('Descansar? Vida, Estamina, Slot e PE voltam ao máximo.') && run(() => rest(id, f))}><Icon name="descanso" /> Descansar</button> },
    { key: 'dano', node: <Card title={<><Icon name="dado" /> Dano</>}>
      <div className="bar mods">
        {([['critico', 'Crítico ×2'], ['furtivo', 'Furtivo ×1,5']] as const).map(([k, l]) =>
          <button key={k} className="grow" aria-pressed={mods[k]} onClick={() => setMods(m => ({ ...m, [k]: !m[k] }))}>{l}</button>)}
        <button aria-pressed={mods.outro} aria-expanded={mods.outro} aria-label="Modificador personalizado" onClick={() => setMods(m => ({ ...m, outro: !m.outro }))}>±</button>
      </div>
      {mods.outro && <div className="bar mods">
        {([['mult', 'Multiplicar dados', '1'], ['bonus', 'Bônus no total', '0']] as const).map(([k, l, ph]) => <label className="field grow" key={k}><span>{l}</span>
          <input type="number" step={k === 'mult' ? .5 : 1} min={k === 'mult' ? 0 : undefined} placeholder={ph} value={mods[k]} onChange={e => setMods(m => ({ ...m, [k]: e.target.value }))} /></label>)}
      </div>}
      {SLOTS.slice(0, 2).map(([hand, cell], n) => {
        // dano real = dados da arma × nível, já calculado pela planilha (Ficha!I26 e L26)
        const item = f.items.find(i => i.name === str(f.at(`Ficha!${cell}`))), real = str(f.at(`Ficha!${['I26', 'L26'][n]}`));
        const stale = !!item && [cell, `O${item.row + 4}`, `M${item.row + 4}`].some(c => sync.peek(id, `Ficha!${c}`) !== undefined);
        const base = stale ? '' : dadosDe(real), semNivel = /^0d/.test(base);
        // "±" desligado ignora o que foi digitado
        const mult = (mods.critico ? 2 : 1) * (mods.furtivo ? 1.5 : 1) * (mods.outro && mods.mult !== '' ? Math.max(0, Number(mods.mult)) : 1);
        const expr = base && !semNivel ? modDados(base, mult, mods.outro ? Math.trunc(Number(mods.bonus)) || 0 : 0) : base;
        const nome = [mods.critico && 'crítico', mods.furtivo && 'furtivo'].filter(Boolean).join(' + ');
        return <button className="wide" key={cell} disabled={!expr || semNivel} onClick={() => item && showRoll(`Dano · ${item.name}${nome && ` (${nome})`}`, expr, { id, who: str(f.at('Ficha!B2')).replace(/^\[.*/, '') })}>
          {hand}: {item ? <><b>{item.name}</b> {stale ? '…' : semNivel ? 'defina o nível do item' : !real ? 'sem dano' : expr !== base ? expr : real}</> : 'vazia'}</button>;
      })}
    </Card> },
    { key: 'teste', node: <Card title={<><Icon name="dado" /> Teste de perícia</>}>
      <Select label="Perícia" value={f.at('Ficha!I21')} options={db['Perícias'].rows.map(r => r[0])} onSave={v => set('Ficha!I21', v)} />
      <div className="bar"><b className="big">{String(f.at('Ficha!K21')) || '—'}</b>
        <button disabled={!f.at('Ficha!K21')} onClick={() => showRoll(String(f.at('Ficha!I21')), String(f.at('Ficha!K21')), { id, who: str(f.at('Ficha!B2')).replace(/^\[.*/, '') },
          focado(f.at('Ficha!X5'), f.at('Ficha!D28'), db['Perícias'].rows.find(r => str(r[0]) === str(f.at('Ficha!I21')))?.[1]))}><Icon name="dado" /> Rolar</button></div>
    </Card> },
    { key: 'xp', node: <Card title={<><Icon name="xp" /> Experiência</>}>
      <Field label={`XP atual (necessário: ${f.at('Ficha!K18')})`} type="number" value={f.at('Ficha!I18')} onSave={v => set('Ficha!I18', Number(v))} />
      <div className="meter"><i style={{ width: `${Math.min(100, num(f.at('Ficha!I18')) / (num(f.at('Ficha!K18')) || 1) * 100)}%` }} /></div>
    </Card> },
    ...pins.filter(p => pinnable[p]).map(p => ({ key: p, node: pinnable[p].node, unpin: () => update({ x: pins.filter(x => x !== p) }) }))
  ];
  // coluna 1: retrato e barras vitais; coluna 2: o resto (empilham no celular)
  const vitals = items.filter(i => i.key === 'retrato' || STATUS.includes(i.key));

  return <>
    {editing && <Picker className="wide" label="Fixar nota ou texto" value="" placeholder="＋ Fixar nota ou área de texto aqui…" onChange={v => update({ x: [...pins, v] })}
      options={Object.entries(pinnable).filter(([k]) => !pins.includes(k)).map(([k, v]) => ({ value: k, label: String(v.label) }))} />}
    <Blocks screen="jogo" items={items.map(i => ({ ...i, col: vitals.includes(i) ? 0 : 1 }))} />
  </>;
}

function Stat({ label, tone, now, max, onSet }: { label: string; tone: string; now: number; max: number; onSet: (n: number) => void }) {
  const { d, n } = useDelta(now);
  const ratio = max ? Math.min(1, now / max) : 0;
  return <div className={`stat${max && ratio <= .25 ? ' low' : ''}`} style={{ '--tone': tone } as CSSProperties}>
    <b><Icon name={label as IconName} />{label}{n > 0 && <em key={n} className={d > 0 ? 'delta up' : 'delta down'}>{d > 0 ? '+' : ''}{d}</em>}</b>
    <button aria-label={`Diminuir ${label}`} onClick={() => onSet(Math.max(0, now - 1))}>−</button>
    <NumberInput min={0} inputMode="numeric" aria-label={label} value={now} onSave={v => { if (Number(v) >= 0) onSet(Number(v)); }} />
    <span>/ {max}</span>
    <button aria-label={`Aumentar ${label}`} onClick={() => onSet(now + 1)}>+</button>
    <div className="meter" role="meter" aria-valuenow={now} aria-valuemax={max}><i style={{ width: `${ratio * 100}%`, background: tone }} /></div>
    {n > 0 && <span key={n} className={d > 0 ? 'flash up' : 'flash down'} />}
  </div>;
}

// blocos das tabelas: [coluna nome, total, base, bônus, linha do atributo, última linha]
const BLOCKS = [...[[9, 13], [14, 18], [19, 21], [22, 25]].map(r => ['B', 'C', 'D', 'E', ...r] as const),
  ...[[9, 15], [16, 20], [21, 27]].map(r => ['U', 'T', 'S', 'R', ...r] as const)];

function Atributos({ id, f, set }: Ctx) {
  const [edit, setEdit] = useState(false);
  // mesma regra da fórmula Ficha!K21: dado d6 a partir do nível 15
  const foco = (atributo: string) => focado(f.at('Ficha!X5'), f.at('Ficha!D28'), atributo);
  const roll = (label: string, atr: number, bonus: number, atributo: string) =>
    showRoll(label, expressao(atr, bonus, num(f.at('Ficha!D28')) >= 15), { id, who: str(f.at('Ficha!B2')).replace(/^\[.*/, '') }, foco(atributo));
  return <>
    <div className="bar">
      <span className="chip">Atributos: {String(f.at('Ficha!E30'))} livre(s) · Perícias: {String(f.at('Ficha!E31'))}</span>
      <button aria-pressed={edit} onClick={() => setEdit(!edit)}>{edit ? 'Concluir' : 'Distribuir'}</button>
    </div>
    {edit && <p className="chip">Limites: atributo {String(f.at('Ficha!X2'))} · perícia {String(f.at('Ficha!X3'))}. Foco: {str(f.at('Ficha!X5')) || '—'}</p>}
    <Blocks screen="atributos" className="attrs" resizable={false} items={BLOCKS.map(([n, total, base, bonus, from, to]): Block => ({ key: n + from, node: <Card>
      {Array.from({ length: to - from + 1 }, (_, i) => from + i).map(row => {
        const head = str(f.at(`Ficha!${n}${from}`)), atr = num(f.at(`Ficha!${total}${from}`));
        // enquanto um valor está sendo salvo, o total da fórmula ainda é o antigo
        const stale = [from, row].some(r => sync.peek(id, `Ficha!${bonus}${r}`) !== undefined);
        const label = str(f.at(`Ficha!${n}${row}`)), ref = `Ficha!${bonus}${row}`, v = num(f.at(ref));
        // mesma regra do destaque da planilha: base + distribuído acima de X2 (atributo) ou X3 (perícia)
        const focused = foco(head), limit = num(f.at(row === from ? 'Ficha!X2' : 'Ficha!X3')), over = limit > 0 && num(f.at(`Ficha!${base}${row}`)) + v > limit;
        return <div className={`skill${row === from ? ' head' : ''}${edit ? ' edit' : ''}${over ? ' over' : ''}${focused ? ' focus' : ''}`} key={row}>
          <button className="test-roll" disabled={edit || stale || !label} title={`Rolar ${label}`}
            onClick={() => row === from ? roll(label, atr, 0, head) : roll(`${label} (${head})`, atr, num(f.at(`Ficha!${total}${row}`)), head)}>
            <span>{label}</span>{focused && row === from && <em className="badge focus" title="Foco: no d20, 2 a 5 é rolado de novo">◎ Foco</em>}{over && <em className="badge alert" title={`Limite: ${limit}`}>⚠ máx {limit}</em>}{!edit && <Icon name="dado" />}</button>
          {edit && <><small>base {num(f.at(`Ficha!${base}${row}`))}</small>
            <button aria-label={`Menos ${label}`} onClick={() => set(ref, v - 1)}>−</button><b>{v}</b>
            <button aria-label={`Mais ${label}`} onClick={() => set(ref, v + 1)}>+</button></>}
          <strong>{String(f.at(`Ficha!${total}${row}`))}</strong>
        </div>;
      })}
    </Card> }))} />
  </>;
}

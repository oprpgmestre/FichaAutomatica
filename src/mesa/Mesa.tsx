import { useEffect, useRef, useState, type FormEvent } from 'react';
import { appRows, enqueue, saveAppRows, sheetId } from '../google/sheets';
import { useSheet } from '../useSheet';
import { Card, Field, Modal, Picker, Select, rollDetail, useDelta, type Rolled } from '../ui';
import { showRoll } from '../Dice';
import { logRolls, onLogged, readRolls, toRoll, type Roll } from '../rollLog';
import { Arvores } from '../ficha/Arvores';
import { NovaFicha } from '../NovaFicha';
import { abilityKey, addAbility, addAllNoChoice, evaluate, grant, loadDb, loadFicha, planAll, type Db, type Ficha } from '../ficha/model';
import * as M from './model';
import { Blocks } from '../blocks';

const BARRAS = [['sanidade', 'Sanidade'], ['estamina', 'Estamina'], ['slot', 'Slot'], ['pe', 'PE']] as const;
const RAPIDOS = [['vida', 'Vida'], ...BARRAS] as const;
type Run = (fn: () => Promise<unknown>) => void;

function Barra({ r, chave, nome }: { r: M.Registro; chave: string; nome: string }) {
  const a = Number(r[chave]), max = Number(r[chave + 'Max']), p = max > 0 ? Math.max(0, Math.min(1, a / max)) : 0;
  const { d, n } = useDelta(a || 0);
  return <div className="res">{n > 0 && <span key={n} className={d > 0 ? 'flash up' : 'flash down'} />}<span>{nome}</span>
    <div className="meter"><i style={{ width: `${p * 100}%`, background: p > .5 ? '#4ade80' : p > .2 ? '#facc15' : '#f87171' }} /></div>
    <b>{String(r[chave] === '' ? '–' : r[chave])} / {String(r[chave + 'Max'] === '' ? '–' : r[chave + 'Max'])}</b></div>;
}

export function Mesa({ id, onOpen, onSession }: { id: string; onOpen: (id: string) => void; onSession: () => void }) {
  const { data, error, busy, refresh, save } = useSheet(id, () => M.carregar(id), onSession);
  const [note, setNote] = useState('');
  const [hidden, setHidden] = useState<string[]>([]);
  const [open, setOpen] = useState('');
  const [trees, setTrees] = useState('');
  const [manage, setManage] = useState(false);
  const [nova, setNova] = useState<'ficha' | 'aleatoria'>();
  const [testes, setTestes] = useState<Record<string, [string, string]>>({});
  const run: Run = fn => { setNote(''); void save(d => d, async () => { const r = await fn(); if (typeof r === 'string') setNote(r); }); };

  useEffect(() => {
    enqueue(() => appRows(id, 'App_Testes')).then(rows => setTestes(Object.fromEntries(rows.map(r => [String(r[0]), [String(r[1]), String(r[2])]]))), () => {});
  }, [id]);
  // atualização automática enquanto o app estiver aberto (Config!B8)
  const sync = useRef(() => {});
  sync.current = () => { if (!document.hidden && !busy) run(() => M.sincronizar(id)); };
  const minutos = data?.intervalo ?? 0;
  useEffect(() => {
    if (!minutos) return;
    const t = setInterval(() => sync.current(), minutos * 60_000);
    return () => clearInterval(t);
  }, [minutos]);

  if (!data) return <section>{error ? <><p className="error">{error}</p><button onClick={() => refresh()}>Tentar de novo</button></> : <p>Carregando…</p>}</section>;
  const { registros, grupos, nivelMaior } = data;
  const grupoDe = (r: M.Registro) => grupos.find(g => M.norm(g) === M.norm(r.grupo)) ?? M.SEM_GRUPO;
  const blocos = [...grupos, ...(registros.some(r => grupoDe(r) === M.SEM_GRUPO) ? [M.SEM_GRUPO] : [])];
  const escolha = (rid: string): [string, string] => testes[rid] ?? ['Lutar', 'Reflexos'];
  const escolher = (rid: string, i: number, v: string) => {
    const par: [string, string] = [...escolha(rid)];
    par[i] = v;
    setTestes({ ...testes, [rid]: par });
    void saveAppRows(id, 'App_Testes', ['id', 'teste1', 'teste2'], old => [...old.filter(r => r[0] !== rid), [rid, ...par]]).catch(e => setNote(e.message));
  };
  const aberto = registros.find(r => r.id === open);

  return <section className="mesa">
    <header className="bar"><h2>Mesa do Mestre</h2>
      <button onClick={() => run(() => M.sincronizar(id))} disabled={busy}>{busy ? 'Sincronizando…' : '⟳ Atualizar fichas'}</button>
      <button onClick={() => setManage(true)}>⚙ Gerenciar</button>
      <button onClick={() => setNova('ficha')}>✚ Nova ficha</button>
      <button onClick={() => setNova('aleatoria')}>🎲 Nova ficha aleatória</button></header>
    {nova && <NovaFicha aleatoria={nova === 'aleatoria'} grupos={grupos} close={() => setNova(undefined)}
      onDone={async (ficha, grupo) => { setNote(await M.cadastrar(id, `https://docs.google.com/spreadsheets/d/${ficha}/edit`, grupo)); await refresh(); }} />}
    {error && <p className="error" role="alert">{error}</p>}
    {note && <p className="note" role="status">{note}</p>}
    <Historico ids={[id, ...registros.map(r => String(r.id)).filter(x => sheetId(x))]} />
    {blocos.length > 1 && <div className="chips">{blocos.map(g => <button key={g} aria-pressed={!hidden.includes(g)}
      onClick={() => setHidden(hidden.includes(g) ? hidden.filter(x => x !== g) : [...hidden, g])}>{g}</button>)}</div>}
    {!registros.length && <p>Nenhum personagem na mesa. Adicione fichas em Gerenciar.</p>}
    {blocos.filter(g => !hidden.includes(g)).map(g => {
      const membros = registros.filter(r => grupoDe(r) === g);
      return <section key={g}>
        <GroupHeader g={g} membros={membros} nivelMaior={nivelMaior} mesa={id} run={run} busy={busy} />
        <Blocks screen="mesa" className="cards" resizable={false} items={membros.map(r => {
          const rid = String(r.id);
          return { key: rid, node: <article className="card">
            <button className="title" onClick={() => setOpen(rid)}>
              <b>{Number(r.inspiracao) > 0 && '✦ '}{String(r.nome)}</b>
              <span className="chip">Nv {String(r.nivel || '–')} · Def <b>{String(r.defesa || '–')}</b> · {String(r.deslocamento || '–')}</span>
            </button>
            <Barra r={r} chave="vida" nome="Vida" />
            <details><summary className="chip">Recursos{String(r.situacao).startsWith('⚠') && ' ⚠'}</summary>
              {BARRAS.map(([c, n]) => <Barra key={c} r={r} chave={c} nome={n} />)}
              {String(r.situacao).startsWith('⚠') && <p className="warn">{String(r.situacao)}</p>}
              <p className="chip">Atualizado em {String(r.atualizado || '–')}</p>
            </details>
            {[0, 1].map(i => {
              const p = escolha(rid)[i], t = M.teste(r, p, nivelMaior);
              return <div className="test" key={i}>
                <Picker label={`Teste ${i + 1}`} value={p} options={M.PERICIAS.map(([n]) => n)} onChange={v => escolher(rid, i, v)} />
                <button onClick={() => showRoll(`${r.nome} · ${p}`, t, { id, who: String(r.nome), what: p })}>{t}</button>
              </div>;
            })}
            <div className="bar">
              <button className="grow" disabled={!sheetId(rid)} onClick={() => setTrees(rid)}>🌳 Habilidades</button>
              <button className="grow" disabled={!sheetId(rid)} onClick={() => onOpen(rid)}>📄 Ficha</button>
            </div>
          </article> };
        })} />
        {!membros.length && <p className="chip">Nenhum personagem neste grupo.</p>}
      </section>;
    })}
    {aberto && <Personagem mesa={id} r={aberto} grupos={grupos} run={run} busy={busy} error={error} note={note} close={() => setOpen('')} />}
    {trees && <ArvoresDe fichaId={trees} mesa={id} onSession={onSession} close={() => setTrees('')} />}
    {manage && <Gerenciar mesa={id} data={data} run={run} busy={busy} error={error} note={note} close={() => setManage(false)} />}
  </section>;
}

/** 5 últimas rolagens da mesa e das fichas; relê a cada minuto com a tela visível. */
function Historico({ ids }: { ids: string[] }) {
  const [list, setList] = useState<Roll[]>();
  const [tick, setTick] = useState(0);
  const key = ids.join();
  useEffect(() => {
    let live = true;
    const load = () => void readRolls(key.split(',')).then(r => live && setList(r));
    load();
    const off = onLogged(load), every = setInterval(() => document.hidden || load(), 60_000);
    return () => { live = false; off(); clearInterval(every); };
  }, [key, tick]);
  const time = (at: string) => new Date(at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return <details className="card history">
    <summary><b>🎲 Últimas rolagens</b> <span className="chip">{list?.[0] ? `${list[0].who}: ${list[0].result}` : ''}</span></summary>
    {!list && <p className="chip">Carregando…</p>}
    {list?.length === 0 && <p className="chip">Nenhuma rolagem registrada ainda.</p>}
    <ol>{list?.map(r => <li key={r.at + r.who + r.what}>
      <b>{String(r.result)}</b><span>{r.who || 'Sem nome'}<small>{r.what}</small></span><time dateTime={r.at}>{time(r.at)}</time></li>)}</ol>
    <button onClick={() => setTick(tick + 1)}>⟳ Atualizar</button>
  </details>;
}

/** Cabeçalho do grupo com teste para todos de uma vez. */
function GroupHeader({ g, membros, nivelMaior, mesa, run, busy }: { g: string; membros: M.Registro[]; nivelMaior: number; mesa: string; run: Run; busy: boolean }) {
  const [rolls, setRolls] = useState<(Rolled & { nome: string })[]>();
  const [p, setP] = useState('Percepção');
  const [cmd, setCmd] = useState('');
  const fichas = membros.filter(r => sheetId(String(r.id))).map(r => String(r.id));
  return <>
    <h3 className="group">{g} <span className="pill">{membros.length}</span></h3>
    {membros.length > 0 && <details><summary className="chip">Ações do grupo</summary>
      <div className="test"><Picker label={`Teste do grupo ${g}`} value={p} options={M.PERICIAS.map(([n]) => n)} onChange={setP} />
        <button onClick={() => {
          const all = membros.map(r => { const expr = M.teste(r, p, nivelMaior); return { nome: String(r.nome), expr, ...rollDetail(expr) }; });
          setRolls(all);
          void logRolls(mesa, all.map(x => toRoll(x.nome, `${p} (${x.expr})`, x)));
        }}>Rolar todos</button></div>
      {rolls?.map((x, i) => <p key={i} className={x.crit ? 'roll crit' : x.fumble ? 'roll fumble' : 'roll'}>
        🎲 {x.nome}: <b>{x.total}</b> <span className="chip">{x.detail}</span>{x.crit && ' · CRÍTICO!'}{x.fumble && ' · FALHA CRÍTICA'}</p>)}
      <form className="test" onSubmit={e => { e.preventDefault(); run(() => M.alterarStatus(mesa, fichas, M.interpretar(cmd))); setCmd(''); }}>
        <input value={cmd} onChange={e => setCmd(e.target.value)} placeholder="vida -5, estamina -2" aria-label={`Alterar status do grupo ${g}`} />
        <button disabled={busy || !cmd.trim() || !fichas.length}>Aplicar a todos</button></form>
    </details>}
  </>;
}

interface Pop { mesa: string; run: Run; busy: boolean; error: string; note: string; close: () => void }

function Personagem({ mesa, r, grupos, run, busy, error, note, close }: Pop & { r: M.Registro; grupos: string[] }) {
  const id = String(r.id), real = !!sheetId(id) && !M.ehExemplo(r);
  const [cmd, setCmd] = useState('');
  const mudar = (chave: M.Status, valor: number) => run(() => M.alterarStatus(mesa, [id], [{ chave, soma: true, valor }]));
  return <Modal title={String(r.nome)} onClose={close}>
    {error && <p className="error" role="alert">{error}</p>}
    {note && <p className="note" role="status">{note}</p>}
    {real && <>
      {RAPIDOS.map(([c, n]) => <div className="quick" key={c}><Barra r={r} chave={c} nome={n} />
        <button disabled={busy} aria-label={`Diminuir ${n}`} onClick={() => mudar(c, -1)}>−</button>
        <button disabled={busy} aria-label={`Aumentar ${n}`} onClick={() => mudar(c, 1)}>+</button></div>)}
      <button className="wide" aria-pressed={Number(r.inspiracao) > 0} disabled={busy} onClick={() => mudar('inspiracao', Number(r.inspiracao) > 0 ? -1 : 1)}>✦ Inspiração</button>
      <form className="test" onSubmit={e => { e.preventDefault(); run(() => M.alterarStatus(mesa, [id], M.interpretar(cmd))); setCmd(''); }}>
        <input value={cmd} onChange={e => setCmd(e.target.value)} placeholder="vida -5, pe =3" aria-label="Alterar status" />
        <button disabled={busy || !cmd.trim()}>Aplicar</button></form>
    </>}
    <Select label="Grupo" value={String(r.grupo)} options={grupos} onSave={v => run(() => M.mover(mesa, id, v))} />
    <Field label="Link da ficha (troque para substituir)" value={String(r.link)} onSave={v => run(() => M.cadastrar(mesa, v, '', id))} />
    <div className="bar">
      {real && <button className="grow" disabled={busy} onClick={() => run(() => M.sincronizar(mesa, [id]))}>Reler ficha</button>}
      <button className="grow danger" onClick={() => { if (confirm(`Tirar "${r.nome}" da mesa? A ficha original não é apagada.`)) { close(); run(() => M.remover(mesa, id)); } }}>Remover</button>
    </div>
  </Modal>;
}

function Gerenciar({ mesa, data, run, busy, error, note, close }: Pop & { data: M.Mesa }) {
  const [grupo, setGrupo] = useState('');
  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    run(() => M.cadastrar(mesa, String(d.get('link')), String(d.get('grupo'))));
    e.currentTarget.reset(); setGrupo('');
  };
  const create = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const nome = String(new FormData(e.currentTarget).get('nome'));
    run(() => M.criarGrupo(mesa, nome));
    e.currentTarget.reset();
  };
  const cfg = (cell: 'B8' | 'B9', v: number) => run(() => M.configurar(mesa, cell, v));
  return <Modal title="Gerenciar mesa" onClose={close}>
    {error && <p className="error" role="alert">{error}</p>}
    {note && <p className="note" role="status">{note}</p>}
    <Card title="Adicionar personagem"><form onSubmit={add}>
      <input className="wide" name="link" required placeholder="Link da ficha" aria-label="Link da ficha" />
      <Picker className="wide" name="grupo" label="Grupo" value={grupo} onChange={setGrupo} options={[{ value: '', label: 'Sem grupo' }, ...data.grupos]} />
      <button className="primary wide" disabled={busy}>Adicionar</button></form></Card>
    <Card title="Grupos">
      {data.grupos.map(g => <div className="test" key={g}>
        <input defaultValue={g} aria-label={`Nome do grupo ${g}`} onBlur={e => e.target.value.trim() !== g && run(() => M.renomearGrupo(mesa, g, e.target.value))} />
        <button className="danger" onClick={() => confirm(`Excluir o grupo "${g}"? Os personagens continuam na mesa.`) && run(() => M.excluirGrupo(mesa, g))}>Excluir</button>
      </div>)}
      <form className="test" onSubmit={create}><input name="nome" required maxLength={40} placeholder="Novo grupo" aria-label="Novo grupo" /><button disabled={busy}>Criar</button></form>
    </Card>
    <Card title="Ajustes">
      <Select label="Atualizar fichas a cada (min, 0 = desligado)" value={data.intervalo} options={[0, 1, 5, 10, 15, 30]} onSave={v => cfg('B8', Number(v))} />
      <Field label="Nível em que o atributo passa a rolar d6" type="number" delay={800} value={data.nivelMaior} onSave={v => cfg('B9', Number(v) || 10)} />
      <p className="chip">Para o gatilho da própria planilha usar o novo intervalo, rode 🎲 Mestre ▸ Aplicar intervalo nela.</p>
    </Card>
  </Modal>;
}

/** Árvores de um personagem, sem sair da mesa. */
function ArvoresDe({ fichaId, mesa, onSession, close }: { fichaId: string; mesa: string; onSession: () => void; close: () => void }) {
  const { data, error, busy, save } = useSheet(fichaId, async () => {
    const [f, db] = await Promise.all([loadFicha(fichaId), loadDb(fichaId)]);
    return { f, db };
  }, onSession);
  const [note, setNote] = useState('');
  const run = (fn: () => Promise<unknown>, list: (d: { f: Ficha; db: Db }) => any[]) => void save(d => ({ ...d, f: grant(d.f, list(d)) }), async () => { setNote(String(await fn())); await M.sincronizar(mesa, [fichaId]); });
  if (!data) return <Modal title="Árvores de habilidades" onClose={close}><p className={error ? 'error' : ''}>{error || 'Carregando…'}</p></Modal>;
  return <Arvores f={data.f} db={data.db} busy={busy} status={{ error, note }} close={close}
    add={key => run(() => addAbility(fichaId, key), d => evaluate(d.f, d.db).items.filter((i: any) => abilityKey(i) === key))}
    addAll={() => run(() => addAllNoChoice(fichaId), d => planAll(d.f, d.db))} />;
}

import { lazy, memo, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { appRows, enqueue, saveAppRows, sheetId } from '../google/sheets';
import { useSheet } from '../useSheet';
import { Card, Collapse, Field, Modal, Picker, SearchExpand, Select, Esqueleto, Skel, Zoom, focado, rollDetail, useDelta, type Rolled } from '../ui';
import { showRoll } from '../Dice';
import { track } from '../sync';
import { usePrefs } from '../prefs';
import { KEEP, logRolls, onLogged, readRolls, toRoll, type Roll } from '../rollLog';
import { NovaFicha } from '../NovaFicha';
import { abilityKey, addAbility, addAllNoChoice, evaluate, grant, loadDb, loadFicha, planAll, type Db, type Ficha } from '../ficha/model';
import * as M from './model';
import { Blocks } from '../blocks';

const BARRAS = [['sanidade', 'Sanidade'], ['estamina', 'Estamina'], ['slot', 'Slot'], ['pe', 'PE']] as const;
const RAPIDOS = [['vida', 'Vida'], ...BARRAS] as const;
type Run = (fn: () => Promise<unknown>, otimista?: (d: M.Mesa) => M.Mesa) => void;
type Mudar = (ids: string[], pedidos: () => M.Pedido[]) => void;
const PAUSA = 700;
const Arvores = lazy(() => import('../ficha/Arvores').then(m => ({ default: m.Arvores })));
const EXTRAS = 'ficha.cache.extras';
const extrasSalvos = (): Record<string, M.Extra> => { try { return JSON.parse(localStorage.getItem(EXTRAS) ?? '{}'); } catch { return {}; } };

function Barra({ r, chave, nome }: { r: M.Registro; chave: string; nome: string }) {
  const a = Number(r[chave]), max = Number(r[chave + 'Max']), p = max > 0 ? Math.max(0, Math.min(1, a / max)) : 0;
  const { d, n } = useDelta(a || 0);
  return <div className="res">{n > 0 && <span key={n} className={d > 0 ? 'flash up' : 'flash down'} />}<span>{nome}</span>
    <div className="meter"><i style={{ width: `${p * 100}%`, background: p > .5 ? '#4ade80' : p > .2 ? '#facc15' : '#f87171' }} /></div>
    <b>{String(r[chave] === '' ? '–' : r[chave])} / {String(r[chave + 'Max'] === '' ? '–' : r[chave + 'Max'])}</b></div>;
}

export function Mesa({ id, onOpen, onSession }: { id: string; onOpen: (id: string) => void; onSession: () => void }) {
  const { data, error, busy, refresh, save } = useSheet(id, () => M.carregar(id), onSession, `mesa.${id}`);
  const [note, setNote] = useState('');
  const [, setVersao] = useState(0);
  const [hidden, setHidden] = useState<string[]>([]);
  const [busca, setBusca] = useState('');
  const [salvos] = useState(extrasSalvos);
  const extra = (rid: string) => M.extras.get(rid) ?? salvos[rid];
  const [open, setOpen] = useState('');
  const [trees, setTrees] = useState('');
  const [manage, setManage] = useState(false);
  const [nova, setNova] = useState<'ficha' | 'aleatoria'>();
  const [testes, setTestes] = useState<Record<string, [string, string]>>({});
  const run: Run = (fn, otimista) => { setNote(''); void save(otimista ?? (d => d), async () => { const r = await fn(); if (typeof r === 'string') setNote(r); }); };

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

  // foco e fotos: a sincronização já traz; só busca (uma vez por sessão) o de quem falta
  const fichas = (data?.registros ?? []).map(r => String(r.id)).filter(x => sheetId(x)).sort().join();
  useEffect(() => {
    const faltam = fichas ? fichas.split(',').filter(f => !M.extras.has(f)) : [];
    if (!faltam.length) return;
    let live = true;
    void Promise.allSettled(faltam.map(f => M.lerExtras(f).then(() => live && setVersao(v => v + 1)))).then(() => {
      try { localStorage.setItem(EXTRAS, JSON.stringify({ ...salvos, ...Object.fromEntries(M.extras) })); } catch { /* sem espaço: segue sem cache */ }
    });
    return () => { live = false; };
  }, [fichas]);
  const temFoco = (r: M.Registro, pericia: string) => focado(extra(String(r.id))?.foco, r.nivel, M.ATRIBUTOS[M.PERICIAS.find(x => x[0] === pericia)?.[1] ?? -1]);

  // cliques seguidos em status viram um só envio
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const enviar = useRef(() => {});
  enviar.current = () => {
    if (!M.temPendentes()) return;
    clearTimeout(timer.current); track(false);
    const fixar = M.comPendentes;
    void save(d => ({ ...d, registros: fixar(d.registros) }), () => M.enviar(id));
  };
  useEffect(() => {
    const sair = (e: Event) => { if (M.temPendentes()) { e.preventDefault(); enviar.current(); } };
    const esconder = () => document.hidden && enviar.current();
    addEventListener('beforeunload', sair); document.addEventListener('visibilitychange', esconder);
    return () => { removeEventListener('beforeunload', sair); document.removeEventListener('visibilitychange', esconder); enviar.current(); };
  }, [id]);

  if (!data) return error ? <section><p className="error">{error}</p><button onClick={() => refresh()}>Tentar de novo</button></section> : <Esqueleto tipo="mesa" />;
  const { grupos, nivelMaior } = data;
  const registros = M.comPendentes(data.registros);
  const mudar: Mudar = (ids, pedidos) => {
    try {
      const lista = pedidos(), novo = !M.temPendentes();
      M.pedir(registros, ids, lista);
      if (novo && M.temPendentes()) track(true);   // indicador "Salvando…" já no clique
      clearTimeout(timer.current);
      timer.current = setTimeout(() => enviar.current(), PAUSA);
      setNote(''); setVersao(v => v + 1);
    } catch (e) { setNote((e as Error).message); }
  };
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
  // busca: grupo que casa mostra todos; senão, só os personagens que casam
  const termo = M.norm(busca);
  const secoes = blocos.filter(g => !hidden.includes(g)).map(g => {
    const membros = registros.filter(r => grupoDe(r) === g), grupo = M.norm(g).includes(termo);
    const vistos = grupo ? membros : membros.filter(r => M.norm(r.nome).includes(termo));
    return { g, membros, vistos, fora: !!termo && !grupo && !vistos.length };
  });

  return <section className="mesa">
    <header className="bar"><h2>Mesa do Mestre</h2>
      <SearchExpand label="Buscar grupo ou personagem" value={busca} onChange={setBusca} />
      <button onClick={() => run(() => M.sincronizar(id))} disabled={busy}>{busy ? 'Sincronizando…' : '⟳ Atualizar fichas'}</button>
      <button onClick={() => setManage(true)}>⚙ Gerenciar</button>
      <button onClick={() => setNova('ficha')}>✚ Nova ficha</button>
      <button onClick={() => setNova('aleatoria')}>🎲 Nova ficha aleatória</button></header>
    {nova && <NovaFicha aleatoria={nova === 'aleatoria'} grupos={grupos} close={() => setNova(undefined)}
      onDone={async (ficha, grupo) => { setNote(await M.cadastrar(id, `https://docs.google.com/spreadsheets/d/${ficha}/edit`, grupo)); await refresh(); }} />}
    {error && <p className="error" role="alert">{error}</p>}
    {note && <p className="note" role="status">{note}</p>}
    <Historico chave={[id, ...fichas ? fichas.split(',') : []].join()} />
    {blocos.length > 1 && <div className="chips">{blocos.map(g => <button key={g} aria-pressed={!hidden.includes(g)}
      onClick={() => setHidden(hidden.includes(g) ? hidden.filter(x => x !== g) : [...hidden, g])}>{g}</button>)}</div>}
    {!registros.length && <p>Nenhum personagem na mesa. Adicione fichas em Gerenciar.</p>}
    {!!termo && secoes.every(s => s.fora) && <p className="chip" role="status">Nada encontrado para “{busca}”.</p>}
    {secoes.map(({ g, membros, vistos, fora }) => {
      return <section key={g} hidden={fora}>
        <GroupHeader g={g} membros={membros} nivelMaior={nivelMaior} temFoco={temFoco} mudar={mudar} mesa={id} />
        <Blocks screen={termo ? 'mesa-busca' : 'mesa'} className="cards" resizable={false} items={vistos.map(r => {
          const rid = String(r.id), ferido = Number(r.vidaMax) > 0 && Number(r.vida) / Number(r.vidaMax) <= .5;
          const foto = extra(rid)?.fotos[ferido ? 1 : 0];
          return { key: rid, node: <article className="card">
            <div className="who">
            {foto ? <Zoom className={ferido ? 'avatar hurt' : 'avatar'} src={foto} alt={`foto de ${r.nome}`} />
              : <span className={ferido ? 'avatar hurt' : 'avatar'} aria-hidden>🏴‍☠️</span>}
            <button className="title" onClick={() => setOpen(rid)}>
              <b>{Number(r.inspiracao) > 0 && '✦ '}{String(r.nome)}</b>
              <span className="chip">Nv {String(r.nivel || '–')} · Def <b>{String(r.defesa || '–')}</b> · {String(r.deslocamento || '–')}</span>
            </button>
            </div>
            <Barra r={r} chave="vida" nome="Vida" />
            <Collapse className="chip" title={<>Recursos{String(r.situacao).startsWith('⚠') && ' ⚠'}</>}>
              {BARRAS.map(([c, n]) => <Barra key={c} r={r} chave={c} nome={n} />)}
              {String(r.situacao).startsWith('⚠') && <p className="warn">{String(r.situacao)}</p>}
              <p className="chip">Atualizado em {String(r.atualizado || '–')}</p>
            </Collapse>
            {[0, 1].map(i => {
              const p = escolha(rid)[i], t = M.teste(r, p, nivelMaior);
              return <div className="test" key={i}>
                <Picker label={`Teste ${i + 1}`} value={p} options={M.PERICIAS.map(([n]) => n)} onChange={v => escolher(rid, i, v)} />
                <button onClick={() => showRoll(`${r.nome} · ${p}`, t, { id, who: String(r.nome), what: p }, temFoco(r, p))}>{t}{temFoco(r, p) && ' ◎'}</button>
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
    {aberto && <Personagem mesa={id} mudar={mudar} r={aberto} grupos={grupos} run={run} busy={busy} error={error} note={note} close={() => setOpen('')} />}
    {trees && <ArvoresDe fichaId={trees} mesa={id} onSession={onSession} close={() => setTrees('')} />}
    {manage && <Gerenciar mesa={id} data={data} run={run} busy={busy} error={error} note={note} close={() => setManage(false)} />}
  </section>;
}

/** Últimas rolagens da mesa e das fichas; relê a cada minuto com a tela visível. */
const Historico = memo(function Historico({ chave }: { chave: string }) {
  const [list, setList] = useState<Roll[]>();
  const [tick, setTick] = useState(0);
  const { prefs, set } = usePrefs();
  const caixa = useRef<HTMLDivElement>(null);
  const show = Number(prefs['rolls.show']) || KEEP;
  useEffect(() => {
    let live = true;
    const load = () => void readRolls(chave.split(',')).then(r => live && setList(r));
    load();
    // cada leitura gasta uma requisição por ficha: só repete com o painel aberto
    const off = onLogged(load), every = setInterval(() => !document.hidden && caixa.current?.querySelector('.history.open') && load(), 60_000);
    return () => { live = false; off(); clearInterval(every); };
  }, [chave, tick]);
  const time = (at: string) => new Date(at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return <div ref={caixa} onClick={e => { const h = (e.target as HTMLElement).closest('.collapse-head'); h?.getAttribute('aria-expanded') === 'false' && setTick(t => t + 1); }}><Collapse className="card history" title={<><b>🎲 Últimas rolagens</b> <span className="chip">{list?.[0] ? `${list[0].who}: ${list[0].result}` : ''}</span></>}>
    {!list && <p className="chip">Carregando…</p>}
    {list?.length === 0 && <p className="chip">Nenhuma rolagem registrada ainda.</p>}
    <div className="field"><span>Mostrar</span>
      <Picker label="Quantas rolagens mostrar" value={String(show)} onChange={v => set({ 'rolls.show': v })}
        options={[1, 3, 5, 8, KEEP].map(n => ({ value: String(n), label: `Últimas ${n}` }))} /></div>
    <ol>{list?.slice(0, show).map(r => <li key={r.at + r.who + r.what}>
      <b>{String(r.result)}</b><span>{r.who || 'Sem nome'}<small>{r.what}</small>{r.dice && <small className="breakdown">{r.dice} = {String(r.result)}</small>}</span><time dateTime={r.at}>{time(r.at)}</time></li>)}</ol>
    <button onClick={() => setTick(tick + 1)}>⟳ Atualizar</button>
  </Collapse></div>;
});

/** Cabeçalho do grupo com teste para todos de uma vez. */
function GroupHeader({ g, membros, nivelMaior, temFoco, mesa, mudar }: { g: string; membros: M.Registro[]; nivelMaior: number; temFoco: (r: M.Registro, p: string) => boolean; mesa: string; mudar: Mudar }) {
  const [rolls, setRolls] = useState<(Rolled & { nome: string })[]>();
  const [ver, setVer] = useState(true);
  const [teste, setTeste] = useState('');
  const [p, setP] = useState('Percepção');
  const [cmd, setCmd] = useState('');
  const fichas = membros.filter(r => sheetId(String(r.id))).map(r => String(r.id));
  return <>
    <h3 className="group">{g} <span className="pill">{membros.length}</span></h3>
    {membros.length > 0 && <Collapse className="chip" title="Ações do grupo">
      <div className="test"><Picker label={`Teste do grupo ${g}`} value={p} options={M.PERICIAS.map(([n]) => n)} onChange={setP} />
        <button onClick={() => {
          const all = membros.map(r => { const expr = M.teste(r, p, nivelMaior); return { nome: String(r.nome), expr, ...rollDetail(expr, Math.random, temFoco(r, p)) }; });
          setRolls(all); setTeste(p); setVer(true);
          void logRolls(mesa, all.map(x => toRoll(x.nome, `${p} (${x.expr})`, x)));
        }}>Rolar todos</button></div>
      {rolls && <Collapse className="chip" title={`Resultados: ${teste} (${rolls.length})`} open={ver} onToggle={setVer}>
        {rolls.map((x, i) => <p key={i} className={x.crit ? 'roll crit' : x.fumble ? 'roll fumble' : 'roll'}>
          🎲 {x.nome}: <b>{x.total}</b> <span className="chip">{x.detail}</span>{x.crit && ' · CRÍTICO!'}{x.fumble && ' · FALHA CRÍTICA'}</p>)}
      </Collapse>}
      <form className="test" onSubmit={e => { e.preventDefault(); mudar(fichas, () => M.interpretar(cmd)); setCmd(''); }}>
        <input value={cmd} onChange={e => setCmd(e.target.value)} placeholder="vida -5, estamina -2" aria-label={`Alterar status do grupo ${g}`} />
        <button disabled={!cmd.trim() || !fichas.length}>Aplicar a todos</button></form>
    </Collapse>}
  </>;
}

interface Pop { mesa: string; run: Run; busy: boolean; error: string; note: string; close: () => void }

function Personagem({ mesa, r, grupos, run, busy, error, note, close, mudar: enviar }: Pop & { r: M.Registro; grupos: string[]; mudar: Mudar }) {
  const id = String(r.id), real = !!sheetId(id) && !M.ehExemplo(r);
  const [cmd, setCmd] = useState('');
  const mudar = (chave: M.Status, valor: number) => enviar([id], () => [{ chave, soma: true, valor }]);
  return <Modal title={String(r.nome)} onClose={close}>
    {error && <p className="error" role="alert">{error}</p>}
    {note && <p className="note" role="status">{note}</p>}
    {real && <>
      {RAPIDOS.map(([c, n]) => <div className="quick" key={c}><Barra r={r} chave={c} nome={n} />
        <button aria-label={`Diminuir ${n}`} onClick={() => mudar(c, -1)}>−</button>
        <button aria-label={`Aumentar ${n}`} onClick={() => mudar(c, 1)}>+</button></div>)}
      <button className="wide" aria-pressed={Number(r.inspiracao) > 0} onClick={() => mudar('inspiracao', Number(r.inspiracao) > 0 ? -1 : 1)}>✦ Inspiração</button>
      <form className="test" onSubmit={e => { e.preventDefault(); enviar([id], () => M.interpretar(cmd)); setCmd(''); }}>
        <input value={cmd} onChange={e => setCmd(e.target.value)} placeholder="vida -5, pe =3" aria-label="Alterar status" />
        <button disabled={!cmd.trim()}>Aplicar</button></form>
    </>}
    <Select label="Grupo" value={String(r.grupo)} options={grupos} onSave={v => run(() => M.mover(mesa, id, v), d => ({ ...d, registros: d.registros.map(x => x.id === id ? { ...x, grupo: v } : x) }))} />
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
      {data.grupos.map((g, i) => <div className="test" key={g}>
        {[-1, 1].map(passo => <button key={passo} aria-label={`${passo < 0 ? 'Subir' : 'Descer'} ${g}`} disabled={!data.grupos[i + passo]} onClick={() => {
          const ordem = [...data.grupos];
          [ordem[i], ordem[i + passo]] = [ordem[i + passo], g];
          run(() => M.ordenarGrupos(mesa, ordem), d => ({ ...d, grupos: ordem }));
        }}>{passo < 0 ? '↑' : '↓'}</button>)}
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
  const espera = <Modal title="Árvores de habilidades" onClose={close}>{error ? <p className="error">{error}</p> : <Skel h={360} />}</Modal>;
  if (!data) return espera;
  return <Suspense fallback={espera}><Arvores f={data.f} db={data.db} busy={busy} status={{ error, note }} close={close}
    add={key => run(() => addAbility(fichaId, key), d => evaluate(d.f, d.db).items.filter((i: any) => abilityKey(i) === key))}
    addAll={() => run(() => addAllNoChoice(fichaId), d => planAll(d.f, d.db))} /></Suspense>;
}

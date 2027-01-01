/** Cria uma ficha: copia o modelo pelo próprio Google (leva scripts e fórmulas) e recebe o link da cópia. */
import { useEffect, useState, type FormEvent } from 'react';
import { meta, sheetId } from './google/sheets';
import { changeLinks } from './google/drive';
import { aleatorizar, CAMPOS, nomes, regra, trilhasDa } from './ficha/aleatoria';
import { loadDb, type Db } from './ficha/model';
import { Modal, Picker } from './ui';

const MODELO = String(import.meta.env.VITE_FICHA_MODELO ?? '');
const idDe = (v: string) => sheetId(v) || '';

interface Props { aleatoria?: boolean; grupos?: string[]; onDone: (id: string, grupo: string) => unknown; close: () => void }

export function NovaFicha({ aleatoria, grupos, onDone, close }: Props) {
  const [modelo, setModelo] = useState(MODELO);
  const [grupo, setGrupo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const molde = idDe(modelo);
  // ficha aleatória: as opções vêm da base que a cópia colada enxerga
  const [link, setLink] = useState('');
  const [db, setDb] = useState<Db>();
  const [nivel, setNivel] = useState('1');
  const [sel, setSel] = useState(['', '', '', '', '']);
  const [otimizada, setOtimizada] = useState(false);
  const alvo = aleatoria ? idDe(link) : '';
  useEffect(() => {
    let live = true;
    setDb(undefined);
    if (alvo) loadDb(alvo).then(d => live && nomes(d, 'Classes').length && setDb(d)).catch(() => {});
    return () => { live = false; };
  }, [alvo]);
  const comTrilha = !!db && Number(nivel) >= regra(db, 'trilha_nivel_min');
  const escolha = (i: number, label: string, options: string[]) => <div className="field" key={label}><span>{label}</span><Picker className="wide" label={label} value={sel[i]} disabled={!db}
    onChange={v => setSel(s => s.map((x, j) => j === i ? v : i === 1 && j === 4 ? '' : x))}
    options={[{ value: '', label: '🎲 Aleatória' }, ...options]} /></div>;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget), id = idDe(String(d.get('link')));
    if (!id) return setError('Link de planilha inválido.');
    if (id === molde) return setError('Esse é o link do modelo. Cole o link da sua cópia.');
    setBusy(true); setError('');
    try {
      const m = await meta(id);
      if (!m.tabs.includes('Ficha') || m.tabs.includes('BD_NPCs')) throw new Error('Essa planilha não é uma ficha.');
      if (aleatoria) await aleatorizar(id, Math.min(20, Math.max(1, Number(nivel) || 1)), String(d.get('nome')).trim(), { escolhas: sel, otimizada });
      await changeLinks(l => [...l.filter(x => x.id !== id), { id, kind: 'ficha', name: String(d.get('nome') || '').trim() || m.title }]).catch(() => {});
      await onDone(id, grupo);
      close();
    } catch (err) { setError((err as Error).message); setBusy(false); }
  };

  return <Modal title={aleatoria ? 'Nova ficha aleatória' : 'Nova ficha'} onClose={close}><form onSubmit={submit}>
    {!MODELO && <label className="field"><span>Link da ficha-modelo (em branco)</span><input value={modelo} onChange={e => setModelo(e.target.value)} /></label>}
    <p>1. Faça uma cópia do modelo e, se aparecer <b>#REF!</b> nela, clique em <b>Permitir acesso</b>.</p>
    {molde ? <a className="wide linkbtn" href={`https://docs.google.com/spreadsheets/d/${molde}/copy`} target="_blank" rel="noreferrer">Copiar o modelo ↗</a>
      : <p className="chip">Informe o link do modelo para copiar.</p>}
    <p>2. Cole aqui o link da cópia.</p>
    <label className="field"><span>Link da nova ficha</span><input name="link" required onChange={e => setLink(e.target.value)} /></label>
    {aleatoria && <>
      <label className="field"><span>Nível</span><input name="nivel" type="number" min={1} max={20} value={nivel} onChange={e => setNivel(e.target.value)} required /></label>
      <label className="field"><span>Nome (opcional)</span><input name="nome" maxLength={40} /></label>
      {!db && <p className="chip">{alvo ? 'Lendo as opções da cópia… (se demorar, clique em “Permitir acesso” no #REF!)' : 'Cole o link para escolher; sem escolher, tudo é sorteado.'}</p>}
      {CAMPOS.map(([label, tabela], i) => escolha(i, label, db ? nomes(db, tabela) : []))}
      {comTrilha && escolha(4, 'Trilha', sel[1] ? trilhasDa(db, sel[1]) : [])}
      <button type="button" className="wide" aria-pressed={otimizada} onClick={() => setOtimizada(v => !v)}>{otimizada ? '✓ ' : ''}Ficha otimizada</button>
      {otimizada && <p className="chip">Pontos primeiro na Classe, depois na Raça e na Profissão.</p>}
    </>}
    {grupos && <Picker className="wide" label="Grupo" value={grupo} onChange={setGrupo} options={[{ value: '', label: 'Sem grupo' }, ...grupos]} />}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="bar"><button type="button" className="grow" onClick={close}>Cancelar</button>
      <button className="primary grow" disabled={busy} aria-busy={busy}>{busy ? 'Criando…' : aleatoria ? 'Gerar e adicionar' : 'Adicionar'}</button></div>
  </form></Modal>;
}

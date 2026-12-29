/** Cria uma ficha: copia o modelo pelo próprio Google (leva scripts e fórmulas) e recebe o link da cópia. */
import { useState, type FormEvent } from 'react';
import { meta, sheetId } from './google/sheets';
import { changeLinks } from './google/drive';
import { aleatorizar } from './ficha/aleatoria';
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

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget), id = idDe(String(d.get('link')));
    if (!id) return setError('Link de planilha inválido.');
    if (id === molde) return setError('Esse é o link do modelo. Cole o link da sua cópia.');
    setBusy(true); setError('');
    try {
      const m = await meta(id);
      if (!m.tabs.includes('Ficha') || m.tabs.includes('BD_NPCs')) throw new Error('Essa planilha não é uma ficha.');
      if (aleatoria) await aleatorizar(id, Math.min(20, Math.max(1, Number(d.get('nivel')) || 1)), String(d.get('nome')).trim());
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
    <label className="field"><span>Link da nova ficha</span><input name="link" required /></label>
    {aleatoria && <>
      <label className="field"><span>Nível</span><input name="nivel" type="number" min={1} max={20} defaultValue={1} required /></label>
      <label className="field"><span>Nome (opcional)</span><input name="nome" maxLength={40} /></label>
    </>}
    {grupos && <Picker className="wide" label="Grupo" value={grupo} onChange={setGrupo} options={[{ value: '', label: 'Sem grupo' }, ...grupos]} />}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="bar"><button type="button" className="grow" onClick={close}>Cancelar</button>
      <button className="primary grow" disabled={busy} aria-busy={busy}>{busy ? 'Criando…' : aleatoria ? 'Gerar e adicionar' : 'Adicionar'}</button></div>
  </form></Modal>;
}

import { useEffect, useState } from 'react';
import { read, write } from './google/sheets';
import { HEX, THEME, usePrefs } from './prefs';
import { Card, Esqueleto, Field, Modal, Picker } from './ui';
import { aplicarCoresPlanilha, PADRAO, PRESETS } from './ficha/cores';
import { clearDb, str } from './ficha/model';

export function Settings({ id, ficha, onInstall, close }: { id: string; ficha: boolean; onInstall?: () => void; close: () => void }) {
  const { prefs, set, error } = usePrefs();
  const color = (key: string, label: string, fallback: string) => {
    const value = prefs['theme.' + key] || fallback;
    return <label className="color" key={key}><span>{label}</span>
      <input type="color" value={value} onChange={() => {}} onBlur={e => e.target.value !== value && set({ ['theme.' + key]: e.target.value })} />
      <input key={value} defaultValue={value} aria-label={`${label} (hex)`} maxLength={7} spellCheck={false}
        onBlur={e => { const v = e.target.value.trim().replace(/^#?/, '#').toLowerCase(); if (HEX.test(v) && v !== value) set({ ['theme.' + key]: v }); else e.target.value = value; }}
        onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} /></label>;
  };
  return <Modal title="Configurações" onClose={close}>
    {error && <p className="error" role="alert">{error}</p>}
    <Card title="Cores do app">
      {THEME.map(([k, label, fallback]) => color(k, label, fallback))}
      <div className="chips">{PRESETS.map(([nome, acc]) => <button key={nome} style={{ borderColor: acc }} onClick={() => set({ 'theme.acc': acc.toLowerCase() })}>{nome}</button>)}
        <button onClick={() => set({ 'theme.bg': '#f4f2ee', 'theme.panel': '#ffffff', 'theme.text': '#1b1d22' })}>Claro</button>
        <button onClick={() => set(Object.fromEntries([...THEME.map(t => ['theme.' + t[0], '']), ['theme.scale', '']]))}>Restaurar padrão</button></div>
      <div className="field"><span>Tamanho do texto</span>
        <Picker label="Tamanho do texto" value={prefs['theme.scale'] || '1'} onChange={v => set({ 'theme.scale': v })}
          options={[['0.9', 'Menor'], ['1', 'Normal'], ['1.15', 'Grande'], ['1.3', 'Muito grande']].map(([value, label]) => ({ value, label }))} /></div>
    </Card>
    {ficha && <Card title="Posição das abas">
      <div className="bar">{[['', 'Topo'], ['base', 'Base']].map(([value, label]) => <button key={label} className="grow" aria-pressed={(prefs['layout.tabs'] || '') === value}
        onClick={() => set({ 'layout.tabs': value })}>{label}</button>)}</div>
    </Card>}
    <LinkPlanilha url={`https://docs.google.com/spreadsheets/d/${id}/edit`} />
    {ficha && <PlanilhaFicha id={id} />}
    {onInstall && <button className="primary wide" onClick={onInstall}>⤓ Instalar o app neste aparelho</button>}
  </Modal>;
}

function LinkPlanilha({ url }: { url: string }) {
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    if (!copiado) return;
    const t = setTimeout(() => setCopiado(false), 2000);
    return () => clearTimeout(t);
  }, [copiado]);
  return <Card title="Link da planilha"><div className="bar">
    <input readOnly value={url} aria-label="Link da planilha" onFocus={e => e.target.select()} />
    <button onClick={() => navigator.clipboard.writeText(url).then(() => setCopiado(true), () => alert('Não consegui copiar. Toque no link e copie à mão.'))}>
      <span aria-live="polite">{copiado ? 'Copiado!' : 'Copiar'}</span></button>
  </div></Card>;
}

/** Extras ▸ Cores e Utils!B31 (base de dados). */
function PlanilhaFicha({ id }: { id: string }) {
  const [cores, setCores] = useState<string[]>();
  const [url, setUrl] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => read(id, ['Extras!C7:C10', 'Utils!B31']).then(([c, u]) => {
    setCores(PADRAO.map((p, i) => str(c[i]?.[0]) || p));
    setUrl(str(u[0]?.[0]));
  }, e => setMsg(e.message));
  useEffect(() => { void load(); }, [id]);
  const run = async (fn: () => Promise<string>) => {
    setBusy(true); setMsg('');
    try { setMsg(await fn()); await load(); } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };
  if (!cores) return msg ? <p>{msg}</p> : <Esqueleto tipo="lista" linhas={4} />;
  return <>
    <Card title="Cores da planilha">
      {['Destaque 1', 'Destaque 2', 'Campo editável', 'Texto sobre destaque'].map((l, i) =>
        <Field key={l} label={l} value={cores[i]} onSave={v => setCores(c => c!.map((x, j) => j === i ? v : x))} />)}
      <div className="chips">{PRESETS.map(([n, a, b]) => <button key={n} style={{ borderColor: a }} onClick={() => setCores([a, b, cores[2], cores[3]])}>{n}</button>)}
        <button onClick={() => setCores([...PADRAO])}>Padrão</button></div>
      <button className="primary wide" disabled={busy} aria-busy={busy} onClick={() => run(() => aplicarCoresPlanilha(id, cores))}>{busy ? 'Aplicando…' : 'Aplicar na planilha'}</button>
    </Card>
    <Card title="Base de dados">
      <Field label="Link da planilha Dados" value={url} onSave={v => run(async () => {
        if (!/\/spreadsheets\/d\/[\w-]{15,}/.test(v)) throw new Error('Cole o link completo da planilha Dados.');
        await write(id, [{ range: 'Utils!B31', expected: url, next: v.trim() }]);
        clearDb();
        return 'Link gravado. Se aparecer #REF! numa aba db_*, abra a planilha e escolha "Permitir acesso".';
      })} />
    </Card>
    {msg && <p className="note" role="status">{msg}</p>}
  </>;
}

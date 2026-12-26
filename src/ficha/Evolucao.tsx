import { showRoll } from '../Dice';
import { useState } from 'react';
import { enqueue, put, write } from '../google/sheets';
import { Icon, type IconName } from '../icons';
import { Card, Collapse, Field, Picker, Select } from '../ui';
import { num, str, updatePending, type Db } from './model';
import type { Ctx } from './FichaView';

const SLOT_ORIGIN: Record<string, number> = { 'Profissão': 0, 'Classe': 1, 'Raça': 2, 'Tipo de corpo': 3 };
const FIELDS = [['Profissão', 'Profissões'], ['Classe', 'Classes'], ['Raça', 'Raças'], ['Tipo de corpo', 'Corpos']] as const;

const ICONS: IconName[] = ['profissao', 'jogo', 'raca', 'corpo'];

/** Porta do Escolhas.html */
function Escolhas({ id, f, db, run, close }: Ctx & { db: Db; close: () => void }) {
  const [sel, setSel] = useState(() => [2, 3, 4, 5, 6].map(r => str(f.at(`Utils!B${r}`))));
  const bonus = db['Bônus'].rows.map(r => ({ origem: str(r[1]), label: str(r[2]), value: num(r[3]), table: str(r[4]) as keyof Db, col: str(r[5]) }));
  const options = (b: typeof bonus[number], s: string[]) => {
    const t = db[b.table], row = t.rows.find(r => String(r[0]) === s[SLOT_ORIGIN[b.origem]]);
    return row ? String(row[t.h.indexOf(b.col)] ?? '').split(',').map(x => x.trim()).filter(Boolean) : [];
  };
  const [aloc, setAloc] = useState(() => bonus.map((b, i) => {
    const o = options(b, sel);
    return str(f.at(`Utils!C${13 + i}`)) || (o.length === 1 ? o[0] : '');
  }));
  const level = num(f.at('Ficha!D28')) || 1;
  const rule = (k: string) => num(db.Regras.rows.find(r => r[2] === k)?.[1]) || 10;
  const change = (i: number, v: string) => {
    const next = [...sel]; next[i] = v;
    if (i === 1) next[4] = '';
    setSel(next);
    setAloc(aloc.map((a, j) => {
      if (SLOT_ORIGIN[bonus[j].origem] !== i) return a;
      const o = options(bonus[j], next);
      return o.includes(a) ? a : o.length === 1 ? o[0] : '';
    }));
  };
  const desc = (t: keyof Db, n: string) => String(db[t].rows.find(r => String(r[0]) === n)?.[1] ?? '');
  const race = db['Raças'].rows.find(r => String(r[0]) === sel[2]);
  const focus = race && level >= rule('foco_nivel_min') ? str(race[db['Raças'].h.indexOf('Foco')]) : '';
  const submit = () => {
    run(() => enqueue(async () => {
      await put(id, [{ range: 'Utils!B2:B6', values: sel.map(x => [x]) },
        { range: 'Utils!C13:C28', values: Array.from({ length: 16 }, (_, i) => [aloc[i] ?? '']) }]);
      await updatePending(id);
    }));
    close();
  };
  const locked = level < rule('trilha_nivel_min');
  // um cartão por escolha: ícone, valor, bônus já destinados e a descrição recolhida
  const choice = (i: number, label: string, icon: IconName, options: string[], text: string, disabled = false, badge = '') => <div className={i === 4 ? 'choice wide' : 'choice'} key={label}>
    <h4><Icon name={icon} />{label}</h4>
    <Picker label={label} value={sel[i]} disabled={disabled} placeholder="escolher" onChange={v => change(i, v)}
      options={[{ value: '', label: '—' }, ...(sel[i] && !options.includes(sel[i]) ? [sel[i], ...options] : options)]} />
    <div className="chips">
      {badge && <span className="pill">{badge}</span>}
      {bonus.map((b, j) => b.origem === label && aloc[j] && aloc[j] !== 'Nenhum' ? <span className="pill" key={j}>{b.value > 0 ? '+' : ''}{b.value} {aloc[j]}</span> : null)}
    </div>
    {text && <Collapse className="chip" title="Descrição"><p className="chip">{text}</p></Collapse>}
  </div>;
  return <Card title="Escolhas">
    <div className="choices">
      {FIELDS.map(([label, table], i) => choice(i, label, ICONS[i], db[table].rows.map(r => String(r[0])).filter(n => n !== 'Nenhum'), [sel[i] ? desc(table, sel[i]) : '', table === 'Raças' && focus ? `${focus} — ${desc('Focos', focus)}` : ''].filter(Boolean).join('\n\n')))}
      {choice(4, 'Trilha', 'trilha', db.Trilhas.rows.filter(r => String(r[1]) === sel[1]).map(r => String(r[0])), sel[4] ? desc('Trilhas', sel[4]) : '',
        locked || !sel[1], locked ? `nível ${rule('trilha_nivel_min')}+` : '')}
    </div>
    <h3>Destino dos bônus</h3>
    <div className="choices">{bonus.map((b, i) => {
      // bônus +2 de raça não repetem a mesma perícia
      const taken = b.origem === 'Raça' && b.value === 2 ? bonus.flatMap((o, j) => j !== i && o.col === b.col && o.origem === b.origem ? [aloc[j]] : []) : [];
      const o = options(b, sel).filter(x => !taken.includes(x) || x === aloc[i]);
      return <Select key={i} label={`${b.value > 0 ? '+' : ''}${b.value} · ${b.label}`} value={aloc[i] ?? ''} options={o} disabled={!o.length}
        onSave={v => setAloc(aloc.map((a, j) => j === i ? v : a))} />;
    })}</div>
    <div className="bar"><button onClick={close}>Cancelar</button><button className="primary" onClick={submit}>Salvar</button></div>
  </Card>;
}

export function Evolucao(p: Ctx) {
  const { id, f, set, run, db } = p;
  const [choosing, setChoosing] = useState(false);
  if (choosing) return <Escolhas {...p} close={() => setChoosing(false)} />;
  const spare = num(f.at('Ficha!U39')), bought = num(f.at('Ficha!U41'));

  const slot = (delta: number) => {
    const max = num(f.at('Ficha!L12')) + delta;
    const cells = [{ range: 'Ficha!U41', expected: f.at('Ficha!U41'), next: bought + delta }];
    if (delta < 0 && num(f.at('Ficha!K12')) > max) cells.push({ range: 'Ficha!K12', expected: f.at('Ficha!K12'), next: Math.max(0, max) });
    const shown: Record<string, number> = { ...Object.fromEntries(cells.map(c => [c.range, c.next])), 'Ficha!U39': spare - delta, 'Ficha!L12': max };
    run(async () => { await write(id, cells); await updatePending(id); },
      d => ({ ...d, at: (ref: string) => shown[ref] ?? d.at(ref) }));
  };
  const manual = ['Corpo 1', 'Corpo 3'].includes(str(f.at('Utils!B5')));
  const d4Rows = Array.from({ length: 20 }, (_, i) => 22 + i).filter(r => num(f.at(`Extras!H${r}`)) > 0);

  return <>
    <button className="primary wide" onClick={() => setChoosing(true)}>⚙ Escolhas (classe, raça, profissão…)</button>
    <div className="bento auto">
    <Card title="Nível">
      <Field label="Nível atual" type="number" value={f.at('Ficha!D28')} onSave={v => set('Ficha!D28', Math.max(1, Number(v)), true)} />
      {[['Atributo', 30], ['Perícia', 31]].map(([l, r]) => <p key={l}>{l}: disponível {String(f.at(`Ficha!C${r}`))} · gasto {String(f.at(`Ficha!D${r}`))} · sobra <b>{String(f.at(`Ficha!E${r}`))}</b></p>)}
      {str(f.at('Ficha!B35')) && <p className="note">Foco {str(f.at('Ficha!B34'))}: {str(f.at('Ficha!B35'))}</p>}
    </Card>
    <Card title="Haki">
      {[['Observação', 'P31'], ['Armamento', 'S31']].map(([l, c]) => <Select key={c} label={l} value={f.at(`Ficha!${c}`)} options={[0, 1, 2, 3, 4]} onSave={v => set(`Ficha!${c}`, v === '' ? '' : Number(v), true)} />)}
      <Field label="Conquistador" type="number" value={f.at('Ficha!U31')} onSave={v => set('Ficha!U31', Number(v), true)} />
    </Card>
    <Card title="Akuma no Mi">
      <Select label="Fruta" value={f.at('Ficha!P34')} options={db.Frutas.rows.map(r => r[0])} onSave={v => set('Ficha!P34', v, true)} />
      <Field label="Total de usos" type="number" value={f.at('Ficha!P36')} onSave={v => set('Ficha!P36', Number(v), true)} />
      <Field label="Usos por ponto" type="number" value={f.at('Ficha!S36')} onSave={v => set('Ficha!S36', Number(v), true)} />
      <p>Ganhos {String(f.at('Ficha!U36'))} · disponível {String(f.at('Ficha!P39'))} · gasto {String(f.at('Ficha!S39'))} · sobra <b>{spare}</b></p>
      <div className="bar"><button disabled={bought <= 0} onClick={() => slot(-1)}>− Slot</button><span>{bought} comprado(s)</span><button disabled={spare < 1} onClick={() => slot(1)}>＋ Slot</button></div>
    </Card>
    <Card title="Pontos de back (sanidade)">
      <Select label="Pontos de back" value={f.at('Extras!C18')} options={Array.from({ length: 20 }, (_, i) => i + 1)} onSave={v => set('Extras!C18', v === '' ? '' : Number(v))} />
      <p>Sanidade máxima: <b>{String(f.at('Extras!C19'))}</b></p>
    </Card>
    <Card title="Dados de vida (corpos 1 e 3)">
      {manual && <p className="chip">Escolha ou corrija o resultado de cada nível. Vida máxima: <b>{String(f.at('Ficha!L9'))}</b></p>}
      {d4Rows.map(r => {
        const level = String(f.at(`Extras!G${r}`)), value = String(f.at(`Extras!I${r}`)), label = `Dado de vida · nível ${level}`;
        return <div className="bar" key={r}>
          <span className="grow">Nível {level} (vida {String(f.at(`Extras!H${r}`))})</span>
          {manual ? <Picker className="die-value" label={label} value={value} onChange={v => set(`Extras!I${r}`, v === '' ? '' : Number(v))}
            options={[{ value: '', label: '—' }, ...[...new Set(['1', '2', '3', '4', value])].filter(Boolean).map(v => ({ value: v, label: v }))]} />
            : <b>{value || '—'}</b>}
          <button onClick={() => (value === '' || confirm('Este nível já tem resultado. Rolar de novo?')) && set(`Extras!I${r}`, showRoll(label, '1d4', { id, who: str(f.at('Ficha!B2')).replace(/^\[.*/, '') }).total)}>d4</button>
        </div>;
      })}
    </Card>
    </div>
  </>;
}

import { useEffect, useRef, useState, type CSSProperties, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import type { Value } from './google/sheets';

type NumberProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: Value; onSave: (v: string) => void; delay?: number };
/** Número: grava a cada mudança (digitação, ↑/↓, setinhas). `delay` é para quem escreve direto na planilha. */
export function NumberInput({ value, onSave, delay, ...props }: NumberProps) {
  const [draft, setDraft] = useState<string>();
  const timer = useRef(0), waiting = useRef<() => void>(undefined);
  const flush = () => { clearTimeout(timer.current); waiting.current?.(); waiting.current = undefined; };
  useEffect(() => flush, []);   // sair da tela não perde o que foi digitado
  return <input {...props} type="number" value={draft ?? String(value)}
    onChange={e => {
      const v = e.target.value;
      setDraft(v);
      clearTimeout(timer.current);
      waiting.current = v === '' || v === String(value) ? undefined : () => onSave(v);
      if (delay) timer.current = window.setTimeout(flush, delay); else flush();
    }}
    onBlur={() => { flush(); setDraft(undefined); }}
    onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
    onWheel={e => e.currentTarget.blur()} />;   // a roda do mouse rola a página, não muda o valor
}

/** Texto grava ao sair ou Enter; número, a cada mudança. */
export function Field({ label, value, onSave, type = 'text', area, delay }: { label: string; value: Value; onSave: (v: string) => void; type?: string; area?: boolean; delay?: number }) {
  const props = {
    key: String(value), defaultValue: String(value), 'aria-label': label,
    onBlur: (e: { target: { value: string } }) => { if (e.target.value !== String(value)) onSave(e.target.value); }
  };
  return <label className="field"><span>{label}</span>
    {type === 'number' ? <NumberInput aria-label={label} value={value} onSave={onSave} delay={delay} />
      : area ? <textarea rows={3} {...props} /> : <input type={type} {...props} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} />}
  </label>;
}
type Option = string | { value: string; label: string };
interface PickerProps { label: string; value: string; options: Option[]; onChange: (v: string) => void; disabled?: boolean; className?: string; placeholder?: string; name?: string }

/** Dropdown próprio: um <dialog> (fica acima de pop-ups) que abre e fecha com animação. */
export function Picker({ label, value, options, onChange, disabled, className, placeholder = '—', name }: PickerProps) {
  const [style, setStyle] = useState<CSSProperties>();   // definido = aberto
  const [closing, setClosing] = useState(false);
  const list = options.map(o => typeof o === 'string' ? { value: o, label: o } : o);
  const button = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDialogElement>(null);
  const typed = useRef({ text: '', at: 0 }), timer = useRef(0);
  const items = () => [...menu.current!.querySelectorAll<HTMLButtonElement>('[role=option]')];
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!style) return;
    menu.current?.showModal();
    const on = items().find(x => x.ariaSelected === 'true') ?? items()[0];
    on?.focus(); on?.scrollIntoView({ block: 'nearest' });
  }, [style]);

  const open = () => {
    const r = button.current!.getBoundingClientRect(), width = Math.min(Math.max(r.width, 220), innerWidth - 16);
    const below = innerHeight - r.bottom - 12, above = r.top - 12, up = below < 240 && above > below;
    setClosing(false);
    // celular: folha na base da tela; maior: colado no campo
    setStyle(innerWidth < 600 ? {} : { width, left: Math.max(8, Math.min(r.left, innerWidth - width - 8)), maxHeight: Math.min(360, up ? above : below),
      ...(up ? { bottom: innerHeight - r.top + 4, top: 'auto' } : { top: r.bottom + 4, bottom: 'auto' }) });
  };
  const close = (pick?: string) => {
    setClosing(true);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      menu.current?.close(); setStyle(undefined);
      button.current?.focus({ preventScroll: true });
      if (pick !== undefined && pick !== value) onChange(pick);
    }, 130);
  };
  const keys = (e: KeyboardEvent) => {
    const all = items(), i = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : undefined;
    if (to !== undefined) { e.preventDefault(); all[Math.max(0, Math.min(all.length - 1, to))]?.focus(); return; }
    if (e.key.length !== 1 || e.key === ' ') return;
    // digitar pula para a opção, como no <select>
    typed.current = { text: (e.timeStamp - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase(), at: e.timeStamp };
    all.find(x => x.textContent!.toLowerCase().startsWith(typed.current.text))?.focus();
  };
  const current = list.find(o => o.value === value)?.label ?? value;

  return <>
    {name && <input type="hidden" name={name} value={value} />}
    <button type="button" ref={button} className={className ? `picker ${className}` : 'picker'} disabled={disabled} aria-haspopup="listbox"
      aria-expanded={!!style} aria-label={`${label}: ${current || 'vazio'}`} onClick={open}><span>{current || placeholder}</span></button>
    {style && <dialog ref={menu} className={closing ? 'pick closing' : 'pick'} style={style} aria-label={label} onKeyDown={keys}
      onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget) close(); }}
      onCancel={e => { e.preventDefault(); e.stopPropagation(); close(); }} onClose={e => e.stopPropagation()}>
      <div role="listbox" aria-label={label}>
        {list.map(o => <button type="button" role="option" aria-selected={o.value === value} key={o.value} onClick={() => close(o.value)}>{o.label}</button>)}
      </div>
    </dialog>}
  </>;
}

export function Select({ label, value, options, onSave, disabled }: { label: string; value: Value; options: Value[]; onSave: (v: string) => void; disabled?: boolean }) {
  const all = options.map(String), v = String(value);
  return <div className="field"><span>{label}</span>
    <Picker label={label} value={v} disabled={disabled} onChange={onSave}
      options={[{ value: '', label: '—' }, ...(v && !all.includes(v) ? [v, ...all] : all)]} /></div>;
}
/** Seção recolhível com abertura e fechamento animados (altura + fade). */
/** `open`/`onToggle`: quando quem usa precisa abrir por conta própria. */
export function Collapse({ title, className = '', children, open: aberto, onToggle }: { title: ReactNode; className?: string; children: ReactNode; open?: boolean; onToggle?: (v: boolean) => void }) {
  const [proprio, setProprio] = useState(false);
  const open = aberto ?? proprio, setOpen = onToggle ?? setProprio;
  return <div className={`collapse ${open ? 'open ' : ''}${className}`}>
    <button type="button" className="collapse-head" aria-expanded={open} onClick={() => setOpen(!open)}>{title}</button>
    <div className="collapse-body" inert={!open}><div>{children}</div></div>
  </div>;
}

export const Card = ({ title, children }: { title?: ReactNode; children: ReactNode }) =>
  <section className="card">{title && <h3>{title}</h3>}{children}</section>;

/** `old`: naturais descartados pelo Foco, na ordem em que saíram */
export interface Die { faces: number; value: number; old?: number[] }
export interface Rolled { total: number; detail: string; crit: boolean; fumble: boolean; dice: Die[] }
/** Foco (nível 10+): o atributo está na lista da planilha (Ficha!X5)? */
export function focado(foco: unknown, nivel: unknown, atributo: unknown) {
  const limpo = (t: unknown) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  return Number(nivel) >= 10 && !!limpo(atributo) && limpo(foco).split(/[^a-z]+/).includes(limpo(atributo));
}
/** crítico/falha = 20 ou 1 natural no d20. Com `foco`, o d20 é rolado de novo enquanto o natural for 2–5. */
/** Multiplica a quantidade de dados (arredonda para baixo no fim) e soma o bônus fixo. */
export function modDados(expr: string, mult: number, bonus = 0) {
  const e = expr.replace(/(\d*)d(\d+)/g, (_, n, faces) => `${Math.floor(Number(n || 1) * mult)}d${faces}`);
  return bonus ? `${e}${bonus > 0 ? '+' : ''}${bonus}` : e;
}
export function rollDetail(expr: string, random = Math.random, foco = false): Rolled {
  let total = 0, nat = 0; const parts: string[] = [], dice: Die[] = [];
  for (const [, sign, n, faces, flat] of expr.matchAll(/([+-]?)(?:(\d*)d(\d+)|(\d+))/g)) {
    const s = sign === '-' ? -1 : 1;
    if (faces) {
      const um = () => 1 + Math.floor(random() * Number(faces));
      const r = Array.from({ length: Number(n || 1) }, (): Die => {
        const old: number[] = [];
        let value = um();
        while (foco && faces === '20' && value >= 2 && value <= 5) { old.push(value); value = um(); }
        return old.length ? { faces: 20, value, old } : { faces: Number(faces), value };
      });
      dice.push(...r);
      if (faces === '20' && !nat) nat = r[0].value;
      parts.push(`${sign}d${faces}[${r.map(d => [...d.old ?? [], d.value].join('→'))}]`); total += s * r.reduce((a, d) => a + d.value, 0);
    } else { parts.push(sign + flat); total += s * Number(flat); }
  }
  return { total, detail: parts.join(' '), crit: nat === 20, fumble: nat === 1, dice };
}

/** Mudou o número? devolve quanto, para animar (+2 / −1). */
export function useDelta(value: number) {
  const last = useRef(value);
  const [delta, setDelta] = useState({ d: 0, n: 0 });
  useEffect(() => {
    const d = value - last.current;
    last.current = value;
    if (d) setDelta(x => ({ d, n: x.n + 1 }));
  }, [value]);
  return delta;
}

/** Pop-up nativo (fecha com Esc, botão ou clique fora). */
export function Modal({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className={wide ? 'full' : undefined} aria-label={title}
    onClose={e => { if (e.target === ref.current) onClose(); }} onClick={e => { if (e.target === ref.current) onClose(); }}>
    <div className="sheet"><div className="bar"><h2>{title}</h2><button onClick={onClose} aria-label="Fechar">✕</button></div>{children}</div>
  </dialog>;
}

/** Marcador com o tamanho do conteúdo final, para a tela não saltar quando os dados chegam. */
export const Skel = ({ h, className = '' }: { h?: number; className?: string }) => <div className={`skel ${className}`} style={{ height: h }} />;
const varios = (n: number, h: number) => Array.from({ length: n }, (_, i) => <Skel key={i} h={h} />);
export function Esqueleto({ tipo, linhas = 3 }: { tipo: 'ficha' | 'mesa' | 'lista'; linhas?: number }) {
  return <div role="status" aria-label="Carregando" className={tipo === 'ficha' ? 'ficha' : tipo === 'mesa' ? 'mesa' : undefined}>
    {tipo === 'ficha' && <>
      <div className="who"><Skel className="round" /><div className="grow"><Skel h={22} /><Skel h={18} /></div></div>
      <Skel h={57} /><Skel h={24} />
      <div className="bento"><div className="blocks"><Skel h={320} />{varios(3, 66)}</div><div className="blocks">{varios(4, 130)}</div></div>
    </>}
    {tipo === 'mesa' && <><Skel h={44} /><Skel h={58} /><Skel h={24} /><div className="cards">{varios(6, 290)}</div></>}
    {tipo === 'lista' && varios(linhas, 52)}
  </div>;
}

/** Foto que abre ampliada ao tocar. */
export function Zoom({ src, alt, className = '' }: { src: string; alt: string; className?: string }) {
  const [pronta, setPronta] = useState('');
  const [open, setOpen] = useState(false);
  const fim = () => setPronta(src);
  return <>
    <button type="button" className={`zoom ${pronta === src ? '' : 'loading '}${className}`} aria-label={`Ampliar ${alt}`} onClick={() => setOpen(true)}>
      <img src={src} alt={alt} referrerPolicy="no-referrer" onLoad={fim} onError={fim} /></button>
    {open && <Lightbox src={src} alt={alt} close={() => setOpen(false)} />}
  </>;
}
/** <dialog> nativo: fica acima dos pop-ups e fecha com Esc. */
function Lightbox({ src, alt, close }: { src: string; alt: string; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="lightbox" aria-label={alt} onClose={e => { e.stopPropagation(); close(); }} onCancel={e => e.stopPropagation()}
    onClick={e => { e.stopPropagation(); if (!(e.target instanceof HTMLImageElement)) close(); }}>
    <img src={src} alt={alt} referrerPolicy="no-referrer" />
    <button type="button" aria-label="Fechar">✕</button>
  </dialog>;
}

type SearchProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { label: string; value: string; onChange: (v: string) => void };
/** Lupa que vira campo de busca; recolhe ao perder o foco se estiver vazio. */
export function SearchExpand({ label, value, onChange, onKeyDown, ...props }: SearchProps) {
  const [focus, setFocus] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const open = focus || !!value;
  return <div className={open ? 'seek open' : 'seek'}>
    <button type="button" aria-label={label} aria-expanded={open} onMouseDown={e => e.preventDefault()} onClick={() => input.current?.focus()}>🔍</button>
    <input {...props} ref={input} type="search" placeholder={label} aria-label={label} value={value} tabIndex={open ? 0 : -1}
      onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} onChange={e => onChange(e.target.value)}
      onKeyDown={e => {
        onKeyDown?.(e);
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        e.preventDefault(); e.stopPropagation();   // não fecha o pop-up de trás
        onChange(''); e.currentTarget.blur();
      }} />
  </div>;
}

/** Rolagem animada: qualquer tela chama showRoll(), o <Dice/> desenha. */
import { useEffect, useState } from 'react';
import { logRolls, toRoll } from './rollLog';
import { rollDetail, type Die, type Rolled } from './ui';

type Show = Rolled & { label: string; n: number };
let listener = (_r: Show) => {};
let count = 0;
/** `log`: planilha e personagem para o histórico da Mesa. `foco`: re-rola 2–5 no d20. */
export function showRoll(label: string, expr: string, log?: { id: string; who: string; what?: string }, foco = false) {
  const r = rollDetail(expr, Math.random, foco);
  if (log) void logRolls(log.id, [toRoll(log.who, `${log.what ?? label} (${expr})`, r)]);
  listener({ ...r, label, n: ++count });
  return r;
}

// contorno e arestas de cada formato; outros tamanhos usam o mais próximo
const SHAPES: Record<number, string> = {
  2: 'M50 5a45 45 0 1 0 0 90a45 45 0 1 0 0-90zM50 17a33 33 0 1 0 0 66a33 33 0 1 0 0-66z',
  4: 'M50 5L95 88H5zM50 5v56M5 88l45-27 45 27',
  6: 'M50 4L92 27v46L50 96 8 73V27zM8 27l42 23 42-23M50 50v46',
  8: 'M50 3L93 50 50 97 7 50zM50 3L22 62h56zM7 50l15 12 28 35 28-35 15-12',
  10: 'M50 3L94 42v12L50 97 6 54V42zM50 3L28 56l22 11 22-11zM6 54l22 2M94 54l-22 2M50 67v30',
  20: 'M50 3L91 26v48L50 97 9 74V26zM50 22L76 68H24zM50 3v19M9 26l41-4 41 4M24 68L9 26M76 68l15-42M24 68L9 74M76 68l15 6M24 68l26 29 26-29'
};
const shape = (faces: number) => Object.keys(SHAPES).map(Number).reduce((a, b) => Math.abs(b - faces) < Math.abs(a - faces) ? b : a);
const SPIN = 750, AGAIN = 450, PAUSE = 350;

export function Dice() {
  const [roll, setRoll] = useState<Show>();
  // rodada 0: todos giram; da 1 em diante, só os que o Foco manda rolar de novo
  const [anim, setAnim] = useState({ round: 0, spinning: false, done: true });
  const [, setTick] = useState(0);
  useEffect(() => { listener = setRoll; return () => { listener = () => {}; }; }, []);
  useEffect(() => {
    if (!roll) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rounds = Math.max(0, ...roll.dice.map(d => d.old?.length ?? 0));
    let done = false, spin: ReturnType<typeof setInterval> | undefined, timer: ReturnType<typeof setTimeout>;
    const land = () => {
      done = true; clearInterval(spin); clearTimeout(timer);
      setAnim({ round: rounds, spinning: false, done: true });
      timer = setTimeout(() => setRoll(undefined), 4000);
    };
    const play = (round: number) => {
      setAnim({ round, spinning: true, done: false });
      timer = setTimeout(() => {
        const end = () => { land(); navigator.vibrate?.(roll.crit || roll.fumble ? [60, 40, 90] : 30); };
        if (round === rounds) return end();
        setAnim({ round, spinning: false, done: false });
        timer = setTimeout(() => play(round + 1), PAUSE);
      }, round ? AGAIN : SPIN);
    };
    if (calm) land();
    else { spin = setInterval(() => setTick(t => t + 1), 70); play(0); }
    // Esc durante o giro mostra o resultado na hora (sem fechar o pop-up que estiver atrás)
    const skip = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || done) return;
      e.preventDefault(); e.stopPropagation();
      land();
    };
    addEventListener('keydown', skip, true);
    return () => { clearInterval(spin); clearTimeout(timer); removeEventListener('keydown', skip, true); };
  }, [roll]);
  if (!roll) return <div aria-live="polite" />;
  const { round, spinning: turning, done } = anim;
  const mood = !done ? 'rolling' : roll.crit ? 'crit' : roll.fumble ? 'fumble' : '';
  const die = (d: Die, i: number) => {
    const old = d.old ?? [], spinning = turning && (!round || old.length >= round), form = shape(d.faces);
    // naturais já descartados até esta rodada
    const gone = done ? old : old.slice(0, round);
    return <span key={i} className={`die d${form}${spinning ? ' turning' : ''}${gone.length ? ' again' : ''}`}>
      <svg viewBox="0 0 100 100" aria-hidden="true"><path d={SHAPES[form]} /></svg>
      <b>{spinning ? 1 + Math.floor(Math.random() * d.faces) : [...old, d.value][done ? old.length : Math.min(round, old.length)]}</b>
      <i>d{d.faces}{gone.length ? ` ↻ era ${gone.join(', ')}` : ''}</i>
    </span>;
  };
  const many = roll.dice.length;
  return <div className={`dice ${mood}`} aria-live="polite">
    <button key={roll.n} onClick={() => setRoll(undefined)} title="Fechar">
      <small>{roll.label}</small>
      <span className={`tray${many > 6 ? ' many' : many > 1 ? ' multi' : ''}`}>{roll.dice.slice(0, 24).map(die)}</span>
      {many > 24 && <small>+{many - 24} dados</small>}
      {!done && round > 0 && <strong>FOCO!{round > 1 && ` ×${round}`}</strong>}
      {done && <><em className="total">{roll.total}</em>
        {(roll.crit || roll.fumble) && <strong>{roll.crit ? 'CRÍTICO!' : 'FALHA CRÍTICA'}</strong>}<small>{roll.detail}</small></>}
    </button>
  </div>;
}

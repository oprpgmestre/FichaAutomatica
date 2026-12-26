/** Rolagem animada: qualquer tela chama showRoll(), o <Dice/> desenha. */
import { useEffect, useState } from 'react';
import { logRolls, toRoll } from './rollLog';
import { rollDetail, type Rolled } from './ui';

type Show = Rolled & { label: string; n: number };
let listener = (_r: Show) => {};
let count = 0;
/** `log`: planilha e personagem para o histórico da Mesa. */
export function showRoll(label: string, expr: string, log?: { id: string; who: string; what?: string }) {
  const r = rollDetail(expr);
  if (log) void logRolls(log.id, [toRoll(log.who, `${log.what ?? label} (${expr})`, r)]);
  listener({ ...r, label, n: ++count });
  return r;
}

export function Dice() {
  const [roll, setRoll] = useState<Show>();
  const [face, setFace] = useState<number>();
  useEffect(() => { listener = setRoll; return () => { listener = () => {}; }; }, []);
  useEffect(() => {
    if (!roll) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let spin: ReturnType<typeof setInterval> | undefined;
    if (!calm) { setFace(1); spin = setInterval(() => setFace(1 + Math.floor(Math.random() * 20)), 70); } else setFace(undefined);
    const stop = setTimeout(() => { clearInterval(spin); setFace(undefined); navigator.vibrate?.(roll.crit || roll.fumble ? [60, 40, 90] : 30); }, calm ? 0 : 750);
    const close = setTimeout(() => setRoll(undefined), 4500);
    // Esc durante o giro mostra o resultado na hora (sem fechar o pop-up que estiver atrás)
    let done = calm;
    const skip = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || done) return;
      e.preventDefault(); e.stopPropagation();
      done = true; clearInterval(spin); clearTimeout(stop); setFace(undefined);
    };
    const settled = setTimeout(() => { done = true; }, 750);
    addEventListener('keydown', skip, true);
    return () => { clearInterval(spin); clearTimeout(stop); clearTimeout(close); clearTimeout(settled); removeEventListener('keydown', skip, true); };
  }, [roll]);
  if (!roll) return <div aria-live="polite" />;
  const rolling = face !== undefined;
  const mood = rolling ? 'rolling' : roll.crit ? 'crit' : roll.fumble ? 'fumble' : '';
  return <div className={`dice ${mood}`} aria-live="polite">
    <button key={roll.n} onClick={() => setRoll(undefined)} title="Fechar">
      <small>{roll.label}</small>
      <span className="die"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 3L91 26v48L50 97 9 74V26zM50 22L76 68H24zM50 3v19M9 26l41-4 41 4M24 68L9 26M76 68l15-42M24 68L9 74M76 68l15 6M24 68l26 29 26-29" /></svg>
        <b>{rolling ? face : roll.total}</b></span>
      {!rolling && <>{(roll.crit || roll.fumble) && <strong>{roll.crit ? 'CRÍTICO!' : 'FALHA CRÍTICA'}</strong>}<small>{roll.detail}</small></>}
    </button>
  </div>;
}

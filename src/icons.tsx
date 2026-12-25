/** Ícones de traço (24x24), na cor do texto. */
const PATHS = {
  jogo: 'M4 4l11 11M15 4h5v5M20 4L9 15M6 12l6 6M4 20l4-4M14 14l6 6',
  atributos: 'M6 8v8M3 10v4M18 8v8M21 10v4M6 12h12',
  habilidades: 'M12 3v6M12 9L6 15M12 9l6 6M12 3h.01M6 18a3 3 0 1 0 0-.01M18 18a3 3 0 1 0 0-.01',
  itens: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2',
  perfil: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6',
  evolucao: 'M4 17l6-6 4 4 6-8M14 7h6v6',
  Vida: 'M12 20S3 15 3 8.5A4.5 4.5 0 0 1 12 6a4.5 4.5 0 0 1 9 2.5C21 15 12 20 12 20z',
  Sanidade: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  Estamina: 'M13 2L4 14h7l-1 8 9-12h-7z',
  Slot: 'M12 3l8 9-8 9-8-9zM4 12h16',
  PE: 'M12 3c3 5 6 7 6 11a6 6 0 0 1-12 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4 1-7 2-10z',
  inspiracao: 'M12 3l2.7 5.8 6.3.8-4.6 4.3 1.2 6.1-5.6-3.1L6.4 20l1.2-6.1L3 9.6l6.3-.8z',
  defesa: 'M12 3l8 3v5c0 5-3.500 8.500-8 10-4.500-1.500-8-5-8-10V6z',
  desloc: 'M7 3v9l-3 4v3h16v-2c0-2-2-3-5-3l-2-3V3z',
  descanso: 'M3 20L12 4l9 16zM9 20l3-6 3 6',
  dado: 'M12 2l9 5v10l-9 5-9-5V7zM12 7l5 8H7zM3 7l9 0 9 0M7 15l5 7 5-7',
  profissao: 'M14 4l6 6-3 3-6-6zM13 9l-9 9 2 2 9-9',
  raca: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-4 3-6 6-6s6 2 6 6M16 11a3 3 0 0 0 0-6M17 14c3 0 4 2 4 6',
  corpo: 'M12 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM4 9h16M9 9v6l-2 6M15 9v6l2 6M9 15h6',
  trilha: 'M6 21c0-5 12-4 12-9S8 10 8 5M8 5l-3 2M8 5l3 2M6 21h.01',
  xp: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 9l8 6M16 9l-8 6'
} as const;
export type IconName = keyof typeof PATHS;
export const Icon = ({ name }: { name: IconName }) =>
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={PATHS[name]} /></svg>;

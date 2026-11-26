// Calendário da Agenda: dias úteis, feriados e "quartos de dia" (¼ = 2h15).
// Expediente 7h30–17h30, almoço 12h–13h; cada ¼ começa 7h30, 9h45, 13h e 15h15.
import { somarDias, sugestoesFeriados } from './feriados.ts';

/** Quartos de dia por dia. */
export const Q = 4;

export interface Calendario {
  inicio: string;
  nDias: number;
  data(d: number): string;
  diaDe(iso: string): number;
  util(d: number): boolean;
  feriado(d: number): string | null;
  facultativo(d: number): string | null;
}

const MS_DIA = 86400000;
const utc = (iso: string): number => {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Date.UTC(a, m - 1, d);
};

export function criarCalendario(inicioISO: string, nDias: number): Calendario {
  const base = utc(inicioISO);
  const data = (d: number): string => somarDias(inicioISO, d);
  const especial = (d: number) => {
    const iso = data(d);
    return sugestoesFeriados(Number(iso.slice(0, 4)))[iso] ?? null;
  };
  const fimDeSemana = (d: number): boolean => {
    const w = new Date(base + d * MS_DIA).getUTCDay();
    return w === 0 || w === 6;
  };
  return {
    inicio: inicioISO,
    nDias,
    data,
    diaDe: (iso) => Math.round((utc(iso) - base) / MS_DIA),
    util: (d) => !fimDeSemana(d) && especial(d)?.tipo !== 'feriado',
    feriado: (d) => { const e = especial(d); return e?.tipo === 'feriado' ? e.nome : null; },
    facultativo: (d) => { const e = especial(d); return e?.tipo === 'facultativo' ? e.nome : null; },
  };
}

// Hora decimal de "AAAA-MM-DD HH:MM:SS"
function horaDecimal(horario: string): number {
  const [h, m] = horario.slice(11, 16).split(':').map(Number);
  return h + m / 60;
}

/** Converte um horário no quarto de dia (slot = dia × 4 + quarto). Dia parado: início vai para o próximo quarto útil, fim para o anterior. */
export function slotDe(cal: Calendario, horario: string, papel: 'inicio' | 'fim'): number {
  let d = cal.diaDe(horario);
  const h = horaDecimal(horario);
  let q: number;
  if (h < 9.75) q = 0;
  else if (h < 12) q = 1;
  else if (h < 13) q = papel === 'inicio' ? 2 : 1; // almoço
  else if (h < 15.25) q = 2;
  else q = 3;
  if (!cal.util(d)) {
    if (papel === 'inicio') { while (!cal.util(d)) d++; q = 0; }
    else { while (!cal.util(d)) d--; q = Q - 1; }
  }
  return d * Q + q;
}

/** Quartos de dia já passados pela hora do relógio (0 a 4): a partir do início de cada ¼ ele conta inteiro. */
export function quartosPassados(horario: string): number {
  const h = horaDecimal(horario);
  return [7.5, 9.75, 13, 15.25].filter((x) => h >= x).length;
}

/** Avança n quartos úteis (e livres, se informado) a partir do slot; devolve o slot logo depois do último consumido. */
export function avancarUteis(cal: Calendario, slot: number, n: number, livre?: (s: number) => boolean): number {
  let c = 0;
  let s = slot;
  const limite = 400 * Q * 2; // trava de segurança contra laço infinito
  while (c < n) {
    if (s - slot > limite) throw new Error('avancarUteis: horizonte excedido');
    if (cal.util(Math.floor(s / Q)) && (!livre || livre(s))) c++;
    s++;
  }
  return s;
}

// Feriados e pontos facultativos sugeridos (spec 6.10). Datas sempre como texto ISO.

export type TipoDia = 'feriado' | 'facultativo';
export interface DiaEspecial { tipo: TipoDia; nome: string }

const dois = (n: number): string => String(n).padStart(2, '0');

/** Soma dias a uma data ISO (aritmética em UTC, sem fuso do navegador). */
export function somarDias(iso: string, n: number): string {
  const [a, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(a, m - 1, d + n));
  return `${t.getUTCFullYear()}-${dois(t.getUTCMonth() + 1)}-${dois(t.getUTCDate())}`;
}

/** Data da Páscoa (algoritmo de Meeus) em ISO. */
export function pascoa(ano: number): string {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451), x = h + l - 7 * m + 114;
  return `${ano}-${dois(Math.floor(x / 31))}-${dois((x % 31) + 1)}`;
}

const FIXOS: [number, number, string][] = [
  [1, 1, 'Confraternização Universal'], [4, 21, 'Tiradentes'], [5, 1, 'Dia do Trabalho'],
  [7, 9, 'Revolução Constitucionalista'], [9, 7, 'Independência do Brasil'],
  [10, 12, 'Nossa Senhora Aparecida'], [11, 2, 'Finados'], [11, 15, 'Proclamação da República'],
  [11, 20, 'Consciência Negra'], [12, 8, 'Aniversário de Diadema'], [12, 25, 'Natal'],
];

const cache = new Map<number, Record<string, DiaEspecial>>();

/** Feriados (dia parado) e facultativos (dia normal, só aviso) sugeridos para o ano. */
export function sugestoesFeriados(ano: number): Record<string, DiaEspecial> {
  const guardado = cache.get(ano);
  if (guardado) return guardado;
  const o: Record<string, DiaEspecial> = {};
  for (const [m, d, nome] of FIXOS) o[`${ano}-${dois(m)}-${dois(d)}`] = { tipo: 'feriado', nome };
  const p = pascoa(ano);
  o[somarDias(p, -2)] = { tipo: 'feriado', nome: 'Sexta-feira Santa' };
  o[somarDias(p, -48)] = { tipo: 'facultativo', nome: 'Carnaval' };
  o[somarDias(p, -47)] = { tipo: 'facultativo', nome: 'Carnaval' };
  o[somarDias(p, -46)] = { tipo: 'facultativo', nome: 'Quarta-feira de Cinzas' };
  o[somarDias(p, 60)] = { tipo: 'facultativo', nome: 'Corpus Christi' };
  cache.set(ano, o);
  return o;
}

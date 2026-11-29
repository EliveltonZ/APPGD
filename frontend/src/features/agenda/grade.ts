// Cálculos da grade da Agenda (sem React): colunas, linhas, trechos dos blocos e textos.
// Porta as partes de cálculo de paneHTML(), segs(), blockText() e calcBaseW() do protótipo.
import type { DadosAgenda, Posto, TipoPosto } from './engine/tipos.ts';
import type { Agenda, EstadoFila } from './engine/fila.ts';
import type { Calendario } from './engine/calendario.ts';
import { Q } from './engine/calendario.ts';
import { estadoDoPedido, pecaAtrasada } from './engine/fila.ts';

// ── Medidas (iguais ao protótipo) ──
/** Espaço entre postos (px). */
export const G = 8;
/** Altura de um dia parado (fim de semana/feriado), em px. */
export const ALTURA_PARADO = 28;
/** Altura de um dia útil no zoom 100%, em px. */
export const ALTURA_UTIL = 88;
/** Largura da coluna dos dias, em px. */
export const LARGURA_DIAS = 72;
/** Quantos postos de montagem cabem na tela no zoom 100% (divisória toda à direita). */
export const POSTOS_NA_TELA = 6;
export const ZOOM_MIN = 0.7;
export const ZOOM_MAX = 2;

/** Zoom dentro dos limites, arredondado em 1%. */
export const limitarZoom = (z: number): number =>
  Math.round(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z)) * 100) / 100;

/** Largura de ¼ de dia no zoom 100% para caberem até 6 postos de montagem no espaço livre (mínimo 41px). */
export function larguraBase(livre: number, nMontagem: number): number {
  const n = Math.max(1, Math.min(POSTOS_NA_TELA, nMontagem));
  return Math.max(41, Math.floor((livre / n - G) / 4));
}

// ── Colunas ──
export type Grupo = 'M' | 'C' | 'F';

export interface Coluna {
  /** `${postoId}` ou, na Bancada Livre, `${postoId}:${usuarioId}`. */
  chave: string;
  postoId: number;
  grupo: Grupo;
  tipo: TipoPosto;
  nome: string;
  /** Pessoa do posto fixo ou da subcoluna da Bancada Livre. */
  pessoa: string | null;
  /** Posto fixo sem ninguém numa passagem aberta. */
  vago: boolean;
  ativo: boolean;
}

export const chaveColuna = (postoId: number, tipo: TipoPosto, usuarioId: number | null): string =>
  tipo === 'bancada' ? `${postoId}:${usuarioId ?? '-'}` : `${postoId}`;

const porOrdem = (a: Posto, b: Posto) => a.ordem - b.ordem || a.id - b.id;

/**
 * Colunas dos dois quadros: Montagem (postos fixos de montagem) | Customização (postos fixos de
 * customização) + Flexíveis (Bancada Livre, uma subcoluna por pessoa, e Sem Mont./Custom.).
 * Posto inativo só aparece se tiver peça na janela — menos o Sem Mont./Custom., que aparece sempre
 * (é onde ficam os lembretes; o cadastro não deixa desativá-lo, mas a grade não depende disso).
 */
export function montarColunas(
  agenda: Pick<Agenda, 'pecas'>,
  dados: Pick<DadosAgenda, 'postos' | 'postoUsuario' | 'usuarios'>,
): { montagem: Coluna[]; customizacao: Coluna[] } {
  const nomeDe = new Map(dados.usuarios.map((u) => [u.id, u.nome]));
  const nome = (id: number) => nomeDe.get(id) ?? `Usuário ${id}`;
  // Passagens abertas (ate vazio) por posto; a mais recente primeiro
  const abertas = new Map<number, { usuario: number; desde: string }[]>();
  for (const pu of dados.postoUsuario) {
    if (pu.ate != null) continue;
    const l = abertas.get(pu.posto) ?? [];
    l.push({ usuario: pu.usuario, desde: pu.desde ?? '' });
    abertas.set(pu.posto, l);
  }
  // Pessoas com peça na janela, por posto
  const comPeca = new Map<number, Set<number | null>>();
  for (const p of agenda.pecas) {
    if (!p.slots.length) continue;
    const s = comPeca.get(p.postoId) ?? new Set<number | null>();
    s.add(p.usuarioId);
    comPeca.set(p.postoId, s);
  }
  const visivel = (p: Posto) => p.ativo || comPeca.has(p.id) || p.tipo === 'avulsas';

  const fixa = (p: Posto, grupo: Grupo): Coluna => {
    const l = [...(abertas.get(p.id) ?? [])].sort((a, b) => (a.desde < b.desde ? 1 : a.desde > b.desde ? -1 : 0));
    const pessoa = l.length ? nome(l[0].usuario) : null;
    return { chave: chaveColuna(p.id, p.tipo, null), postoId: p.id, grupo, tipo: p.tipo, nome: p.nome, pessoa, vago: pessoa == null, ativo: p.ativo };
  };

  const montagem = dados.postos.filter((p) => p.setor === 'M' && p.tipo === 'fixo' && visivel(p)).sort(porOrdem).map((p) => fixa(p, 'M'));
  const customizacao = dados.postos.filter((p) => p.setor === 'C' && p.tipo === 'fixo' && visivel(p)).sort(porOrdem).map((p) => fixa(p, 'C'));

  // Flexíveis: tudo o que não é posto fixo, pela ordem do cadastro
  for (const p of dados.postos.filter((x) => x.tipo !== 'fixo' && visivel(x)).sort(porOrdem)) {
    if (p.tipo === 'avulsas') {
      customizacao.push({ chave: chaveColuna(p.id, p.tipo, null), postoId: p.id, grupo: 'F', tipo: p.tipo, nome: p.nome, pessoa: null, vago: false, ativo: p.ativo });
      continue;
    }
    // Bancada Livre: uma subcoluna por pessoa com passagem aberta nela (posto ativo) e por pessoa com peça na janela
    const ids = new Set<number | null>();
    if (p.ativo) for (const a of abertas.get(p.id) ?? []) ids.add(a.usuario);
    for (const u of comPeca.get(p.id) ?? []) ids.add(u);
    const lista = [...ids].map((u) => ({ u, n: u == null ? 'Sem responsável' : nome(u) }))
      .sort((a, b) => a.n.localeCompare(b.n, 'pt-BR'));
    if (!lista.length) {
      // Sem ninguém: uma coluna só, para o posto continuar visível
      customizacao.push({ chave: chaveColuna(p.id, p.tipo, null), postoId: p.id, grupo: 'F', tipo: p.tipo, nome: p.nome, pessoa: null, vago: false, ativo: p.ativo });
      continue;
    }
    for (const { u, n } of lista) {
      customizacao.push({ chave: chaveColuna(p.id, p.tipo, u), postoId: p.id, grupo: 'F', tipo: p.tipo, nome: p.nome, pessoa: n, vago: false, ativo: p.ativo });
    }
  }
  return { montagem, customizacao };
}

// ── Linhas (dias) ──
export interface Linhas {
  /** Topo de cada dia, em px, do dia 0 até o último dia da grade. */
  topo: number[];
  altura: number[];
  total: number;
}

/** Altura e posição de cada linha: dia útil com a altura do zoom, dia parado baixinho. */
export function montarLinhas(cal: Pick<Calendario, 'util'>, ultimoDia: number, alturaUtil: number): Linhas {
  const topo: number[] = [];
  const altura: number[] = [];
  let y = 0;
  for (let d = 0; d <= ultimoDia; d++) {
    topo.push(y);
    const h = cal.util(d) ? alturaUtil : ALTURA_PARADO;
    altura.push(h);
    y += h;
  }
  return { topo, altura, total: y };
}

/** Dia cuja linha contém a posição vertical (px). */
export function diaNoTopo(l: Linhas, y: number): number {
  let ini = 0;
  let fim = l.topo.length - 1;
  if (fim < 0) return 0;
  while (ini < fim) {
    const meio = (ini + fim + 1) >> 1;
    if (l.topo[meio] <= y) ini = meio; else fim = meio - 1;
  }
  return ini;
}

const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** "AAAA-MM-DD" → "DD/MM". */
export const diaMes = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export interface InfoDia {
  semana: string;
  dm: string;
  util: boolean;
  facultativo: string | null;
  /** Texto da faixa do dia parado (só quando não é útil). */
  motivo: string | null;
}

export function infoDia(cal: Calendario, d: number): InfoDia {
  const iso = cal.data(d);
  const [a, m, dd] = iso.split('-').map(Number);
  const w = new Date(Date.UTC(a, m - 1, dd)).getUTCDay();
  const util = cal.util(d);
  const feriado = cal.feriado(d);
  let motivo: string | null = null;
  if (!util) motivo = feriado ? `Feriado · ${feriado}` : w === 6 ? 'Sábado · sem expediente' : 'Domingo';
  return { semana: DIAS_SEMANA[w], dm: diaMes(iso), util, facultativo: cal.facultativo(d), motivo };
}

// ── Trechos de um bloco (um por dia, quartos seguidos) ──
export interface Trecho {
  dia: number;
  q0: number;
  q1: number;
}

export function trechos(slots: number[]): Trecho[] {
  const out: Trecho[] = [];
  let cur: Trecho | null = null;
  for (const s of slots) {
    const dia = Math.floor(s / Q);
    const q = s % Q;
    if (cur && cur.dia === dia && cur.q1 === q - 1) cur.q1 = q;
    else { cur = { dia, q0: q, q1: q }; out.push(cur); }
  }
  return out;
}

/** Trecho que recebe o texto do bloco: o mais comprido (o primeiro, no empate). */
export function trechoDoTexto(t: Trecho[]): number {
  let ti = 0;
  t.forEach((r, i) => { if (r.q1 - r.q0 > t[ti].q1 - t[ti].q0) ti = i; });
  return ti;
}

// ── Blocos desenhados ──
export type Cor = 'agenda' | 'prod' | 'pronto' | 'and' | 'int' | 'conc';
export type Icone = 'fora' | 'foraM' | 'par' | 'mc';

export interface TextoBloco {
  oc: number;
  cliente: string;
  ambiente: string;
  numproj: string | null;
  /** "DD/MM" ou null sem prazo. */
  prazo: string | null;
  icones: Icone[];
  /** Quantas peças curtas foram agrupadas neste bloco ("+N"). */
  agrupadas: number;
  /** Etiquetas da última linha: PAINÉIS / ACABAM. / ⏸ EM PAUSA. */
  etiquetas: string[];
  pendencia: boolean;
}

export interface Desenho {
  /** BlocoFila.id, Peca.id, "av:<O.C.>" (lembrete) ou "avd:<dia>" ("+N ver lista"). */
  id: string;
  tipo: 'fila' | 'peca' | 'lembrete' | 'mais';
  coluna: string;
  slots: number[];
  cor: Cor;
  atrasado: boolean;
  /** Bloco da fila (pode ser arrastado nas próximas etapas). */
  fila: boolean;
  texto: TextoBloco | null;
  /** Só no "+N ver lista". */
  mais?: number;
}

const COR_FILA: Record<EstadoFila, Cor> = { agenda: 'agenda', producao: 'prod', pronto: 'pronto' };

// Coluna onde a peça (iniciada) ou o bloco da fila deve ser desenhado
const tipoDosPostos = (colunas: Coluna[]) => new Map(colunas.map((c) => [c.postoId, c.tipo]));
const colunaDaPeca = (p: Agenda['pecas'][number], tipos: Map<number, TipoPosto>) =>
  chaveColuna(p.postoId, tipos.get(p.postoId) ?? 'fixo', p.usuarioId);
const colunaDaFila = (b: Agenda['fila'][number], tipos: Map<number, TipoPosto>) =>
  b.postoId == null ? null : chaveColuna(b.postoId, tipos.get(b.postoId) ?? 'fixo', null);

/**
 * Peças e blocos da fila que caíram num posto sem coluna na grade (ex.: posto fixo do setor
 * Flexível cadastrado antes da regra que proíbe isso). Não são desenhados — a tela conta e
 * mostra em A conferir, para nada sumir sem aviso.
 */
export function foraDaGrade(agenda: Pick<Agenda, 'pecas' | 'fila'>, colunas: Coluna[]): string[] {
  const existe = new Set(colunas.map((c) => c.chave));
  const tipos = tipoDosPostos(colunas);
  const ids: string[] = [];
  for (const p of agenda.pecas) if (p.slots.length && !existe.has(colunaDaPeca(p, tipos))) ids.push(p.id);
  for (const b of agenda.fila) {
    const c = colunaDaFila(b, tipos);
    if (b.slots.length && c != null && !existe.has(c)) ids.push(b.id);
  }
  return ids;
}

/** Quantos blocos ficaram sem coluna (montarColunas + foraDaGrade), para a contagem de A conferir. */
export function contarForaDaGrade(
  agenda: Pick<Agenda, 'pecas' | 'fila'>,
  dados: Pick<DadosAgenda, 'postos' | 'postoUsuario' | 'usuarios'>,
): number {
  const { montagem, customizacao } = montarColunas(agenda, dados);
  return foraDaGrade(agenda, [...montagem, ...customizacao]).length;
}

/** Texto do aviso em A conferir ("" quando zero). */
export function foraDaGradeTxt(n: number): string {
  if (n <= 0) return '';
  return `${n} bloco${n > 1 ? 's' : ''} em posto sem coluna na grade — revise o cadastro de postos (posto fixo só em Montagem ou Customização).`;
}

/** Todos os blocos da grade (peças, fila e lembretes), já com a coluna e o texto. */
export function montarDesenhos(agenda: Agenda, colunas: Coluna[]): Desenho[] {
  const existe = new Set(colunas.map((c) => c.chave));
  const grupoDe = new Map(colunas.map((c) => [c.chave, c.grupo]));
  const tipoDoPosto = tipoDosPostos(colunas);

  // Par: a mesma O.C. tem bloco desenhado no outro setor
  const setores = new Set<string>();
  for (const p of agenda.pecas) if (p.slots.length) setores.add(`${p.oc}:${p.setor}`);
  for (const b of agenda.fila) if (b.slots.length) setores.add(`${b.oc}:${b.setor}`);
  const temPar = (oc: number, setor: 'M' | 'C') => setores.has(`${oc}:${setor === 'M' ? 'C' : 'M'}`);

  const agrupadas = new Map<string, number>();
  for (const p of agenda.pecas) if (!p.slots.length && p.agrupadaEm) agrupadas.set(p.agrupadaEm, (agrupadas.get(p.agrupadaEm) ?? 0) + 1);

  const prazoDia = (oc: number): number | null => {
    const pz = agenda.pedidos.get(oc)?.prazo;
    return pz ? agenda.cal.diaDe(pz) : null;
  };

  const texto = (oc: number, setor: 'M' | 'C' | null, coluna: string, extra: Partial<TextoBloco>): TextoBloco => {
    const ped = agenda.pedidos.get(oc);
    const icones: Icone[] = [];
    const g = grupoDe.get(coluna);
    if (setor === 'C' && g && g !== 'C') icones.push('fora');
    if (setor === 'M' && g && g !== 'M') icones.push('foraM');
    if (setor && temPar(oc, setor)) icones.push('par');
    return {
      oc,
      cliente: ped?.cliente ?? '',
      ambiente: ped?.ambiente ?? '',
      numproj: ped?.numproj?.trim() ? ped.numproj.trim() : null,
      prazo: ped?.prazo ? diaMes(ped.prazo) : null,
      icones,
      agrupadas: 0,
      etiquetas: [],
      pendencia: Boolean(ped?.pendencia),
      ...extra,
    };
  };

  const out: Desenho[] = [];

  // Peças iniciadas / concluídas (fixas onde os apontamentos dizem)
  for (const p of agenda.pecas) {
    if (!p.slots.length) continue; // agrupada em outra peça: vira o "+N"
    const coluna = colunaDaPeca(p, tipoDoPosto);
    if (!existe.has(coluna)) continue; // sem coluna: contado em foraDaGrade e mostrado em A conferir
    const cor: Cor = p.estado === 'concluido' ? 'conc' : p.estado === 'pausa' ? 'int' : 'and';
    const etiquetas: string[] = [];
    // Só a customização dividida (id "<O.C.>:C:<parte>") ganha a etiqueta da parte
    if (p.setor === 'C' && p.id.split(':').length === 3 && p.partes.length === 1) etiquetas.push(p.partes[0] === 'paineis' ? 'PAINÉIS' : 'ACABAM.');
    if (p.estado === 'pausa') etiquetas.push('⏸ EM PAUSA');
    // Montagem + customização no mesmo bloco: só o "M+C" (não está "fora" do quadro e não tem par).
    // Concluído não ganha ícone: a cor já diz, e o texto fica na caixa do mouse e nos detalhes (protótipo).
    const t = p.ambos
      ? texto(p.oc, null, coluna, { agrupadas: agrupadas.get(p.id) ?? 0, etiquetas, icones: ['mc'] })
      : texto(p.oc, p.setor, coluna, { agrupadas: agrupadas.get(p.id) ?? 0, etiquetas });
    // "Passa do prazo" é sobre o fim previsto: peça concluída não pulsa (regra única do engine)
    const atrasado = pecaAtrasada(p, prazoDia(p.oc));
    out.push({ id: p.id, tipo: 'peca', coluna, slots: p.slots, cor, atrasado, fila: false, texto: t });
  }

  // Fila (não iniciados)
  for (const b of agenda.fila) {
    const coluna = colunaDaFila(b, tipoDoPosto);
    if (!b.slots.length || coluna == null) continue;
    if (!existe.has(coluna)) continue; // sem coluna: contado em foraDaGrade e mostrado em A conferir
    out.push({ id: b.id, tipo: 'fila', coluna, slots: b.slots, cor: COR_FILA[b.estado], atrasado: b.passaDoPrazo, fila: true, texto: texto(b.oc, b.setor, coluna, {}) });
  }

  // Sem Mont./Custom.: lembretes, ½ dia cada, até 2 por dia; o 2º vira "+N ver lista" quando há mais de 2
  const colAv = colunas.find((c) => c.tipo === 'avulsas');
  if (colAv) {
    const porDia = new Map<number, typeof agenda.lembretes>();
    for (const l of agenda.lembretes) {
      // Lembrete atrasado mostrado "hoje" num dia parado: vai para o próximo dia útil
      let d = l.dia;
      while (d <= agenda.ultimoDia && !agenda.cal.util(d)) d++;
      if (d > agenda.ultimoDia || d < 0) continue;
      const lista = porDia.get(d) ?? [];
      lista.push(l);
      porDia.set(d, lista);
    }
    for (const [d, lista] of porDia) {
      lista.sort((x, y) => Number(x.concluido) - Number(y.concluido) || x.oc - y.oc);
      for (let k = 0; k < Math.min(2, lista.length); k++) {
        const slots = [d * Q + 2 * k, d * Q + 2 * k + 1];
        if (k === 1 && lista.length > 2) {
          out.push({ id: `avd:${d}`, tipo: 'mais', coluna: colAv.chave, slots, cor: 'agenda', atrasado: false, fila: false, texto: null, mais: lista.length - 1 });
          continue;
        }
        const l = lista[k];
        const ped = agenda.pedidos.get(l.oc);
        const cor: Cor = l.concluido ? 'conc' : ped ? COR_FILA[estadoDoPedido(ped)] : 'agenda';
        out.push({ id: `av:${l.oc}`, tipo: 'lembrete', coluna: colAv.chave, slots, cor, atrasado: l.atrasado, fila: false, texto: texto(l.oc, null, colAv.chave, {}) });
      }
    }
  }
  return out;
}

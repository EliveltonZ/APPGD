// Fila "Mais cedo possível" da Agenda de Produção: posiciona as partes ainda não iniciadas
// (montagem e customização) nos postos fixos, depois da margem de segurança de cada posto.
// Porta genCedo() + place() do protótipo (linhas 757–792), sem plano salvo (Etapa 1).
import type { DadosAgenda, Estimativa, PedidoAgenda, Posto } from './tipos.ts';
import type { Calendario } from './calendario.ts';
import type { ItemConferir, Peca, ResultadoApontamentos } from './apontamentos.ts';
import { Q, avancarUteis } from './calendario.ts';

/** Estado do pedido pelos 4 prévios (corte, duplagem, coladeira, usinagem). */
export type EstadoFila = 'agenda' | 'producao' | 'pronto';

export interface BlocoFila {
  id: string;
  oc: number;
  setor: 'M' | 'C';
  /** Posto que recebeu o bloco; null só nos blocos de semPosto. */
  postoId: number | null;
  /** Quartos úteis ocupados (vazio nos blocos de semPosto). */
  slots: number[];
  /** Duração em quartos de dia. */
  duracao: number;
  estado: EstadoFila;
  passaDoPrazo: boolean;
  /** Só nos blocos de semPosto: nenhum posto do setor com pessoa, ou o bloco não cabe em nenhum. */
  motivo?: 'sem-pessoa' | 'nao-cabe';
}

/** Lembrete no posto "Sem Mont./Custom." (pedido com estimativa zerada). */
export interface Lembrete {
  oc: number;
  dia: number;
  concluido: boolean;
  /** Prazo já passou sem a peça avulsa concluída: o lembrete é mostrado hoje. */
  atrasado: boolean;
}

export interface Agenda {
  cal: Calendario;
  hojeDia: number;
  pedidos: Map<number, PedidoAgenda>;
  pecas: Peca[];
  fila: BlocoFila[];
  lembretes: Lembrete[];
  /** Por posto da fila: quartos úteis da margem de segurança. */
  faixaMargem: Record<number, number[]>;
  semEstimativa: { oc: number; semPrazo: boolean }[];
  aConferir: ItemConferir[];
  /** Blocos que não couberam em nenhum posto (sem pessoa, ou estimativa absurda). */
  semPosto: BlocoFila[];
  passamDoPrazo: number;
  ultimoDia: number;
}

export function estadoDoPedido(p: PedidoAgenda): EstadoFila {
  const prev = [p.previos.corte, p.previos.duplagem, p.previos.coladeira, p.previos.usinagem];
  if (prev.every((a) => a.fim != null)) return 'pronto';
  if (prev.some((a) => a.inicio != null)) return 'producao';
  return 'agenda';
}

/**
 * Peça aberta (andamento/pausa) que passa do prazo: o último quarto previsto cai depois do dia do prazo.
 * Peça concluída nunca é atrasada; sem prazo ou sem quartos próprios também não.
 * Regra única, usada pela grade (brilho vermelho) e pelo contador "passam do prazo".
 */
export function pecaAtrasada(p: Peca, prazoDia: number | null): boolean {
  if (p.estado === 'concluido' || prazoDia == null || !p.slots.length) return false;
  return Math.floor(p.slots[p.slots.length - 1] / Q) > prazoDia;
}

/** Estimativa "vazia": sem linha ou com as três partes sem valor. */
export const semValor = (e: Estimativa | undefined): boolean =>
  !e || (e.montagem == null && e.paineis == null && e.acabamento == null);

export function montarFila(entrada: {
  dados: DadosAgenda;
  cal: Calendario;
  hojeDia: number;
  apont: ResultadoApontamentos;
}): Pick<Agenda, 'fila' | 'faixaMargem' | 'semPosto'> {
  const { dados, cal, hojeDia, apont } = entrada;
  const N = cal.nDias * Q;
  const estPorOc = new Map<number, Estimativa>(dados.estimativas.map((e) => [e.oc, e]));

  // ── Blocos a posicionar: pedido com prazo e estimativa, parte com tempo > 0 e não iniciada ──
  type Pendente = { id: string; ped: PedidoAgenda; prazo: string; setor: 'M' | 'C'; duracao: number };
  const pendentes: Pendente[] = [];
  for (const ped of dados.pedidos) {
    const e = estPorOc.get(ped.oc);
    // Pedido marcado como Pronto não tem mais nada a fazer em montagem/customização
    if (ped.prazo == null || ped.pronto || !e || semValor(e)) continue;
    const m = e.montagem ?? 0;
    if (m > 0 && ped.montagem.inicio == null) {
      pendentes.push({ id: `${ped.oc}:M`, ped, prazo: ped.prazo, setor: 'M', duracao: m });
    }
    const c = (e.paineis ?? 0) + (e.acabamento ?? 0);
    if (c > 0 && ped.paineis.inicio == null && ped.acabamento.inicio == null) {
      pendentes.push({ id: `${ped.oc}:C`, ped, prazo: ped.prazo, setor: 'C', duracao: c });
    }
  }
  // Ordem: prazo, depois O.C., depois setor (M antes de C)
  pendentes.sort((a, b) =>
    (a.prazo < b.prazo ? -1 : a.prazo > b.prazo ? 1 : 0) || a.ped.oc - b.ped.oc || (a.setor < b.setor ? 1 : a.setor > b.setor ? -1 : 0));

  // ── Postos candidatos: fixos, ativos, do setor, com pessoa numa passagem aberta (ate vazio) ──
  // Posto vago, Bancada Livre e Sem Mont./Custom. nunca recebem bloco da fila.
  const ocupados = new Set(dados.postoUsuario.filter((pu) => pu.ate == null).map((pu) => pu.posto));
  const candidatos = (setor: 'M' | 'C'): Posto[] =>
    dados.postos
      .filter((p) => p.tipo === 'fixo' && p.ativo && p.setor === setor && ocupados.has(p.id))
      .sort((a, b) => a.ordem - b.ordem || a.id - b.id);

  // ── Margem de segurança: cada posto começa a receber fila depois de margemDias úteis,
  // contados de max(início de hoje, fim do último bloco iniciado no posto) ──
  const faixaMargem: Record<number, number[]> = {};
  const cursor: Record<number, number> = {};
  const margem = Math.max(0, Math.floor(dados.config.margemDias)) * Q;
  for (const p of [...candidatos('M'), ...candidatos('C')]) {
    const ref = Math.max(hojeDia * Q, apont.fimTravado[p.id] ?? 0);
    const q0 = avancarUteis(cal, ref, margem);
    const fx: number[] = [];
    for (let s = ref; s < q0; s++) if (cal.util(Math.floor(s / Q))) fx.push(s);
    faixaMargem[p.id] = fx;
    cursor[p.id] = q0;
  }

  // Bloco que não cabe num posto (horizonte excedido em avancarUteis ou fim depois da janela
  // do calendário): só aquele posto é pulado para esse bloco. Estimativa absurda não pode
  // derrubar a agenda: se não couber em nenhum posto, só esse bloco vai para semPosto
  // ("nao-cabe") e os seguintes continuam sendo posicionados normalmente.
  const fimEm = (posto: number, duracao: number): number | null => {
    try {
      const fim = avancarUteis(cal, cursor[posto], duracao);
      return fim > N ? null : fim;
    } catch (err) {
      if (err instanceof Error && err.message === 'avancarUteis: horizonte excedido') return null;
      throw err;
    }
  };

  const fila: BlocoFila[] = [];
  const semPosto: BlocoFila[] = [];
  for (const b of pendentes) {
    // O bloco vai para o posto onde terminaria mais cedo (empate: o de menor ordem)
    let melhor: { posto: number; fim: number } | null = null;
    const postos = candidatos(b.setor);
    for (const p of postos) {
      const fim = fimEm(p.id, b.duracao);
      if (fim == null) continue;
      if (!melhor || fim < melhor.fim) melhor = { posto: p.id, fim };
    }
    const base = { id: b.id, oc: b.ped.oc, setor: b.setor, duracao: b.duracao, estado: estadoDoPedido(b.ped) };
    if (!melhor) {
      semPosto.push({ ...base, postoId: null, slots: [], passaDoPrazo: false, motivo: postos.length ? 'nao-cabe' : 'sem-pessoa' });
      continue;
    }
    // Ocupa os quartos úteis contíguos na sequência do posto
    const slots: number[] = [];
    for (let s = cursor[melhor.posto]; s < melhor.fim; s++) if (cal.util(Math.floor(s / Q))) slots.push(s);
    cursor[melhor.posto] = melhor.fim;
    const ultimo = slots[slots.length - 1];
    fila.push({ ...base, postoId: melhor.posto, slots, passaDoPrazo: Math.floor(ultimo / Q) > cal.diaDe(b.prazo) });
  }

  return { fila, faixaMargem, semPosto };
}

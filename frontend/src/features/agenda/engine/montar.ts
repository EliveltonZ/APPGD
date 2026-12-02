// Montagem final da Agenda de Produção: único ponto que a tela usa.
// Junta calendário, apontamentos (peças fixas), fila "Mais cedo possível", lembretes do
// "Sem Mont./Custom." e a lista "Sem estimativa".
import type { DadosAgenda, Estimativa, PedidoAgenda } from './tipos.ts';
import type { Agenda, Lembrete } from './fila.ts';
import type { Calendario } from './calendario.ts';
import { Q, criarCalendario } from './calendario.ts';
import { somarDias } from './feriados.ts';
import { lerApontamentos } from './apontamentos.ts';
import { montarFila, pecaAtrasada, semValor } from './fila.ts';

export type { Agenda, BlocoFila, EstadoFila, Lembrete } from './fila.ts';

/** Dias do calendário da agenda. */
const N_DIAS = 400;
/** A janela volta no máximo este número de dias antes de hoje. */
const MAX_DIAS_ATRAS = 30;
/** Histórico que a agenda sempre mostra antes de hoje (como no protótipo: hoje = dia 10). */
const DIAS_DE_HISTORICO = 10;

// Início da janela: 10 dias antes de hoje, ou o início mais antigo de peça ainda aberta
// (andamento/pausa) se for antes disso, limitado a 30 dias antes de hoje. Calculado direto dos
// dados, porque a leitura dos apontamentos já precisa do calendário pronto. Registros sem
// responsável não viram peça.
function inicioDaJanela(dados: DadosAgenda, hoje: string): string {
  const limite = somarDias(hoje, -MAX_DIAS_ATRAS);
  let inicio = somarDias(hoje, -DIAS_DE_HISTORICO);
  for (const p of dados.pedidos) {
    for (const a of [p.montagem, p.paineis, p.acabamento]) {
      if (a.inicio == null || a.fim != null || a.resp == null) continue;
      const d = a.inicio.slice(0, 10);
      if (d < inicio) inicio = d;
    }
  }
  return inicio < limite ? limite : inicio;
}

/**
 * Pedido que já tem montagem, painéis ou acabamento apontado: está em produção e aparece
 * como bloco na grade (a estimativa que faltar é feita pelo "Editar estimativa" do bloco).
 * Muitos pedidos não têm painéis, então esperar as três partes terminadas não serve.
 */
export const jaIniciado = (p: PedidoAgenda): boolean =>
  p.montagem.inicio != null || p.paineis.inicio != null || p.acabamento.inicio != null;

// Dia do calendário do prazo do pedido (null se não tem prazo)
function prazoDiaDe(dados: DadosAgenda, cal: Calendario, oc: number): number | null {
  const pz = dados.pedidos.find((p) => p.oc === oc)?.prazo;
  return pz ? cal.diaDe(pz) : null;
}

export function montarAgenda(dados: DadosAgenda): Agenda {
  // "Hoje" vem sempre de dados.agora (hora do servidor)
  const hoje = dados.agora.slice(0, 10);
  const cal = criarCalendario(inicioDaJanela(dados, hoje), N_DIAS);
  const hojeDia = cal.diaDe(hoje);

  const apont = lerApontamentos(dados, cal);
  const { fila, faixaMargem, semPosto } = montarFila({ dados, cal, hojeDia, apont });

  // ── Sem estimativa e lembretes ──
  // Pedido sem prazo nunca entra na fila nem nos lembretes (semPrazo: true, mesmo com estimativa).
  // Estimativa sem nenhuma parte positiva (as preenchidas todas 0) → lembrete no dia do prazo.
  const estPorOc = new Map<number, Estimativa>(dados.estimativas.map((e) => [e.oc, e]));
  const semEstimativa: Agenda['semEstimativa'] = [];
  const lembretes: Lembrete[] = [];
  for (const ped of dados.pedidos) {
    const e = estPorOc.get(ped.oc);
    // Pedido marcado como Pronto (ex.: embalado aguardando pagamento para entregar) não precisa de estimativa
    if (ped.pronto && (!e || semValor(e))) continue;
    if (ped.prazo == null) {
      if (!jaIniciado(ped)) semEstimativa.push({ oc: ped.oc, semPrazo: true });
      continue;
    }
    if (!e || semValor(e)) {
      // Sem estimativa = só pedidos ainda não começados (nada de montagem, painéis ou acabamento apontado)
      if (!jaIniciado(ped)) semEstimativa.push({ oc: ped.oc, semPrazo: false });
      continue;
    }
    if ((e.montagem ?? 0) <= 0 && (e.paineis ?? 0) <= 0 && (e.acabamento ?? 0) <= 0) {
      // Prazo em dia parado (fim de semana/feriado) → lembrete no dia útil anterior.
      let dia = cal.diaDe(ped.prazo);
      while (!cal.util(dia)) dia--;
      const concluido = apont.avulsasConcluidas.has(ped.oc) || Boolean(ped.pronto);
      if (!concluido && dia < hojeDia) {
        // Prazo vencido sem a peça avulsa concluída: aparece hoje, marcado como atrasado.
        lembretes.push({ oc: ped.oc, dia: hojeDia, concluido, atrasado: true });
      } else if (concluido && dia < 0) {
        // Concluído com prazo antes da janela do calendário: é só histórico, fica de fora.
        continue;
      } else {
        // Concluído usa o dia do prazo (regra do brief), não o dia do apontamento.
        lembretes.push({ oc: ped.oc, dia, concluido, atrasado: false });
      }
    }
  }

  // ── Último dia usado (+ 7 de folga para a grade) ──
  let maior = hojeDia;
  const usar = (slot: number) => { maior = Math.max(maior, Math.floor(slot / Q)); };
  for (const p of apont.pecas) p.slots.forEach(usar);
  for (const b of fila) b.slots.forEach(usar);
  for (const fx of Object.values(faixaMargem)) fx.forEach(usar);
  for (const l of lembretes) maior = Math.max(maior, l.dia);

  return {
    cal,
    hojeDia,
    pedidos: new Map<number, PedidoAgenda>(dados.pedidos.map((p) => [p.oc, p])),
    pecas: apont.pecas,
    fila,
    lembretes,
    faixaMargem,
    semEstimativa,
    aConferir: apont.aConferir,
    semPosto,
    // Blocos da fila que passam do prazo + peças abertas atrasadas (mesma regra da grade)
    passamDoPrazo:
      fila.filter((b) => b.passaDoPrazo).length +
      apont.pecas.filter((p) => pecaAtrasada(p, prazoDiaDe(dados, cal, p.oc))).length,
    // Nunca passa do último dia do calendário
    ultimoDia: Math.min(maior + 7, cal.nDias - 1),
  };
}

// Leitura dos apontamentos reais (montagem, painéis, acabamento) da Agenda de Produção.
// Transforma os registros do chão de fábrica em "peças" fixas na agenda, com estado
// (andamento / pausa / concluído), e separa o que precisa de conferência ("A conferir")
// e as peças avulsas já concluídas. Porta a função base() do protótipo (linhas 713–755).
// Regra geral: nenhum apontamento some — ou vira peça, ou peça avulsa, ou item de A conferir
// (a única exceção é peça concluída inteira antes da janela do calendário, que é só histórico).
import type { Apontamento, DadosAgenda, Estimativa, Posto } from './tipos.ts';
import type { Calendario } from './calendario.ts';
import { Q, avancarUteis, quartosPassados, slotDe } from './calendario.ts';

export type Parte = 'montagem' | 'paineis' | 'acabamento';

export interface Peca {
  id: string;
  oc: number;
  setor: 'M' | 'C';
  partes: Parte[];
  postoId: number;
  usuarioId: number | null;
  /** Primeiro slot da peça dentro da janela do calendário. */
  inicio: number;
  /** Quartos úteis ocupados pela peça (só os que estão dentro da janela). */
  slots: number[];
  estado: 'andamento' | 'pausa' | 'concluido';
  estimativa: number | null;
  realizado: number | null;
  estourou: boolean;
  /**
   * Peça que começou no mesmo ¼ que a seguinte do mesmo posto (serviços curtos):
   * fica sem quartos próprios (slots vazio) e aqui vai o id da peça que ocupa aquele ¼,
   * para a grade mostrar "+1" dentro dela.
   */
  agrupadaEm?: string;
  /**
   * Montagem e customização da mesma O.C. num bloco só ("M+C"): a mesma pessoa, no mesmo
   * posto, começou as duas no mesmo ¼. O setor é o do quadro onde o bloco fica.
   */
  ambos?: boolean;
}

/**
 * Por que o apontamento foi para A conferir:
 * - sem-posto: a pessoa não tem passagem válida em nenhum posto no horário do início;
 * - posto-invalido: a passagem aponta para um posto inexistente ou do tipo Sem Mont./Custom.;
 * - sem-responsavel: apontamento sem responsável que não é peça avulsa;
 * - fora-da-janela: pausa aberta inteira antes da janela, ou início depois do fim da janela.
 */
export type MotivoConferir = 'sem-posto' | 'sem-responsavel' | 'posto-invalido' | 'fora-da-janela';

export interface ItemConferir {
  oc: number;
  setor: 'M' | 'C';
  parte: Parte;
  usuarioId: number | null;
  inicio: string;
  motivo: MotivoConferir;
}

export interface ResultadoApontamentos {
  pecas: Peca[];
  /** Por posto: primeiro slot depois do último bloco iniciado (base da fila). 0 = posto sem peça. */
  fimTravado: Record<number, number>;
  aConferir: ItemConferir[];
  /** O.C. com apontamento avulso (sem responsável, início e fim no mesmo dia) em montagem, painéis ou acabamento. */
  avulsasConcluidas: Set<number>;
}

// Peça ainda sem estado, com os slots "reais" (podem cair fora da janela do calendário).
interface Bruta {
  id: string;
  oc: number;
  setor: 'M' | 'C';
  partes: { parte: Parte; inicio: string }[];
  posto: Posto;
  usuarioId: number;
  ini: number;
  inicioTxt: string;
  /** Slot logo depois do fim apontado (exclusivo), ou null se ainda não terminou. */
  fimAte: number | null;
  estimativa: number | null;
  ambos?: boolean;
}

// Montagem e customização da mesma O.C., pela mesma pessoa, no mesmo posto e começadas no
// mesmo ¼, viram um bloco só ("M+C"). A pessoa faz uma depois da outra: a estimativa é a soma
// e o bloco só termina quando as duas tiverem fim.
function juntarMesmaOC(brutas: Bruta[]): Bruta[] {
  const usadas = new Set<Bruta>();
  const juntas: Bruta[] = [];
  for (const m of brutas) {
    if (m.setor !== 'M') continue;
    const c = brutas.find((x) => x.setor === 'C' && !usadas.has(x) && x.oc === m.oc
      && x.posto.id === m.posto.id && x.usuarioId === m.usuarioId && x.ini === m.ini);
    if (!c) continue;
    usadas.add(m);
    usadas.add(c);
    juntas.push({
      id: `${m.oc}:MC`, oc: m.oc, setor: m.posto.setor === 'C' ? 'C' : 'M', partes: [...m.partes, ...c.partes],
      posto: m.posto, usuarioId: m.usuarioId, ini: m.ini, inicioTxt: m.inicioTxt < c.inicioTxt ? m.inicioTxt : c.inicioTxt,
      fimAte: m.fimAte != null && c.fimAte != null ? Math.max(m.fimAte, c.fimAte) : null,
      estimativa: m.estimativa == null && c.estimativa == null ? null : (m.estimativa ?? 0) + (c.estimativa ?? 0),
      ambos: true,
    });
  }
  return [...brutas.filter((b) => !usadas.has(b)), ...juntas];
}

// Como cada etapa iniciada foi classificada
type ComPosto = { tipo: 'posto'; parte: Parte; posto: Posto; resp: number; inicio: string; ini: number; fimAte: number | null };
type Leitura = { tipo: 'avulsa' } | { tipo: 'conferir'; item: ItemConferir } | ComPosto;

const data = (txt: string): string => txt.slice(0, 10);

export function lerApontamentos(dados: DadosAgenda, cal: Calendario): ResultadoApontamentos {
  const N = cal.nDias * Q;
  const postoPorId = new Map<number, Posto>(dados.postos.map((p) => [p.id, p]));
  const estPorOc = new Map<number, Estimativa>(dados.estimativas.map((e) => [e.oc, e]));
  const aConferir: ItemConferir[] = [];
  const avulsasConcluidas = new Set<number>();
  const brutas: Bruta[] = [];

  // Posto da pessoa no horário do início: passagem com desde vazio ou ≤ início e ate vazio ou > início.
  // Os horários são textos "AAAA-MM-DD HH:MM:SS", então comparar texto = comparar data/hora.
  // Se houver mais de uma válida, vale a mais recente (maior "desde").
  // Posto inativo continua valendo: o histórico não pode sumir da agenda.
  const postoDe = (resp: number, inicio: string): Posto | 'sem-posto' | 'posto-invalido' => {
    let melhor: { posto: number; desde: string } | null = null;
    for (const pu of dados.postoUsuario) {
      if (pu.usuario !== resp) continue;
      if (pu.desde != null && pu.desde > inicio) continue;
      if (pu.ate != null && pu.ate <= inicio) continue;
      const desde = pu.desde ?? '';
      if (!melhor || desde > melhor.desde) melhor = { posto: pu.posto, desde };
    }
    if (!melhor) return 'sem-posto';
    const p = postoPorId.get(melhor.posto);
    // Posto inexistente ou "Sem Mont./Custom." nunca recebe peça
    return p && p.tipo !== 'avulsas' ? p : 'posto-invalido';
  };

  // Slot exclusivo do fim. Fim anterior ao início → tratado como fim = início (1 quarto).
  const fimAteDe = (inicio: string, fim: string | null, ini: number): number | null => {
    if (fim == null) return null;
    if (fim < inicio) return ini + 1;
    return Math.max(slotDe(cal, fim, 'fim'), ini) + 1;
  };

  const ler = (oc: number, setor: 'M' | 'C', parte: Parte, ap: Apontamento): Leitura | null => {
    if (ap.inicio == null) return null;
    const inicio = ap.inicio;
    // Peça avulsa: sem responsável e com início e fim no mesmo dia — vale com ou sem estimativa
    // cadastrada (a tabela de estimativas começa vazia e já há registros avulsos reais).
    if (ap.resp == null && ap.fim != null && data(ap.fim) === data(inicio)) return { tipo: 'avulsa' };
    // Serviço já terminado antes do início da agenda é só histórico (ex.: pedido pronto e embalado
    // esperando pagamento para entregar): não vai para A conferir, mesmo que quem apontou esteja
    // sem posto, desativado ou vazio. (Com posto ele segue adiante, porque ainda conta para saber
    // se o serviço anterior do mesmo posto ficou em pausa; depois é descartado na janela.)
    const historico = ap.fim != null && cal.diaDe(ap.fim > inicio ? ap.fim : inicio) < 0;
    // Sem responsável (e não avulsa) → A conferir.
    if (ap.resp == null) {
      if (historico) return null;
      return { tipo: 'conferir', item: { oc, setor, parte, usuarioId: null, inicio, motivo: 'sem-responsavel' } };
    }
    const posto = postoDe(ap.resp, inicio);
    if (typeof posto === 'string') {
      if (historico) return null;
      return { tipo: 'conferir', item: { oc, setor, parte, usuarioId: ap.resp, inicio, motivo: posto } };
    }
    const ini = slotDe(cal, inicio, 'inicio');
    return { tipo: 'posto', parte, posto, resp: ap.resp, inicio, ini, fimAte: fimAteDe(inicio, ap.fim, ini) };
  };

  for (const ped of dados.pedidos) {
    const est = estPorOc.get(ped.oc);

    // ── Montagem ──
    const m = ler(ped.oc, 'M', 'montagem', ped.montagem);
    if (m?.tipo === 'avulsa') avulsasConcluidas.add(ped.oc);
    else if (m?.tipo === 'conferir') aConferir.push(m.item);
    else if (m?.tipo === 'posto') {
      brutas.push({
        id: `${ped.oc}:M`, oc: ped.oc, setor: 'M', partes: [{ parte: 'montagem', inicio: m.inicio }], posto: m.posto,
        usuarioId: m.resp, ini: m.ini, inicioTxt: m.inicio, fimAte: m.fimAte, estimativa: est?.montagem ?? null,
      });
    }

    // ── Customização (painéis + acabamento) ──
    const partesC: ('paineis' | 'acabamento')[] = ['paineis', 'acabamento'];
    // "Começadas" = iniciadas e não avulsas (inclui as que foram para A conferir)
    const comecadas: Leitura[] = [];
    // Partes avulsas ficam fora da peça: nem a estimativa delas nem o fim delas contam
    const avulsas = new Set<Parte>();
    for (const k of partesC) {
      const l = ler(ped.oc, 'C', k, ped[k]);
      if (!l) continue;
      if (l.tipo === 'avulsa') { avulsasConcluidas.add(ped.oc); avulsas.add(k); continue; }
      if (l.tipo === 'conferir') aConferir.push(l.item);
      comecadas.push(l);
    }
    const comPosto = comecadas.filter((l): l is ComPosto => l.tipo === 'posto');
    if (!comPosto.length) continue;

    const umaPeca = comecadas.length === 1 || (comPosto.length === 2 && comPosto[0].posto.id === comPosto[1].posto.id);
    if (umaPeca) {
      // Uma peça só: estimativa = painéis + acabamento (sem as partes avulsas); começa no início mais cedo.
      const primeira = comPosto.reduce((a, b) => (b.ini < a.ini ? b : a));
      // Só termina quando todas as partes que contam (não avulsas, estimadas > 0 ou iniciadas) têm fim.
      const contam = partesC.filter((k) => !avulsas.has(k) && (((est?.[k] ?? 0) > 0) || ped[k].inicio != null));
      let fimAte: number | null = null;
      if (contam.every((k) => ped[k].fim != null)) {
        fimAte = primeira.ini + 1;
        for (const l of comPosto) if (l.fimAte != null) fimAte = Math.max(fimAte, l.fimAte);
      }
      const pa = avulsas.has('paineis') ? null : est?.paineis ?? null;
      const ac = avulsas.has('acabamento') ? null : est?.acabamento ?? null;
      brutas.push({
        id: `${ped.oc}:C`, oc: ped.oc, setor: 'C', partes: comPosto.map((l) => ({ parte: l.parte, inicio: l.inicio })),
        posto: primeira.posto, usuarioId: primeira.resp, ini: primeira.ini, inicioTxt: primeira.inicio, fimAte,
        estimativa: pa == null && ac == null ? null : (pa ?? 0) + (ac ?? 0),
      });
    } else {
      // Pessoas de postos diferentes (ou uma parte em A conferir): uma peça por parte, cada uma com a sua estimativa.
      for (const l of comPosto) {
        brutas.push({
          id: `${ped.oc}:C:${l.parte}`, oc: ped.oc, setor: 'C', partes: [{ parte: l.parte, inicio: l.inicio }],
          posto: l.posto, usuarioId: l.resp, ini: l.ini, inicioTxt: l.inicio, fimAte: l.fimAte,
          estimativa: est?.[l.parte] ?? null,
        });
      }
    }
  }

  // ── Estados por posto (Bancada Livre: por pessoa dentro do posto) ──
  const hoje = cal.diaDe(dados.agora);
  const fimHoje = (hoje + 1) * Q;
  // Slot logo depois do último ¼ já começado (um ¼ conta inteiro a partir do seu início)
  const agoraSlot = hoje * Q + quartosPassados(dados.agora);
  const contarUteis = (de: number, ate: number): number => {
    let c = 0;
    for (let s = de; s < ate; s++) if (cal.util(Math.floor(s / Q))) c++;
    return c;
  };

  const grupos = new Map<string, Bruta[]>();
  for (const b of juntarMesmaOC(brutas)) {
    const chave = b.posto.tipo === 'bancada' ? `${b.posto.id}:${b.usuarioId}` : `${b.posto.id}`;
    const g = grupos.get(chave);
    if (g) g.push(b); else grupos.set(chave, [b]);
  }

  const fimTravado: Record<number, number> = {};
  for (const p of dados.postos) if (p.tipo !== 'avulsas') fimTravado[p.id] = 0;

  const pecas: Peca[] = [];
  const foraDaJanela = (b: Bruta) => {
    for (const p of b.partes) aConferir.push({ oc: b.oc, setor: p.parte === 'montagem' ? 'M' : 'C', parte: p.parte, usuarioId: b.usuarioId, inicio: p.inicio, motivo: 'fora-da-janela' });
  };
  for (const lista of grupos.values()) {
    lista.sort((x, y) => x.ini - y.ini || (x.inicioTxt < y.inicioTxt ? -1 : x.inicioTxt > y.inicioTxt ? 1 : 0) || x.oc - y.oc);
    // Peça de cada posição da lista (null = não entrou na grade)
    const doGrupo: (Peca | null)[] = lista.map((b, i) => {
      const prox = lista[i + 1];
      let fim: number;
      let estado: Peca['estado'];
      if (b.fimAte != null) {
        // Concluída: o fim é cortado no início da seguinte, se passar dele.
        fim = prox && b.fimAte > prox.ini ? prox.ini : b.fimAte;
        estado = 'concluido';
      } else if (prox) {
        // Sem fim e outra começou depois no mesmo posto: em pausa até o início da seguinte.
        fim = prox.ini;
        estado = 'pausa';
      } else {
        // Última sem fim: em andamento até o fim de hoje ou o fim previsto, o que for maior.
        const dur = b.estimativa != null && b.estimativa > 0 ? b.estimativa : 1;
        fim = Math.max(avancarUteis(cal, b.ini, dur), fimHoje);
        estado = 'andamento';
      }

      // Janela do calendário: os estados acima usam os slots reais (histórico completo).
      // - começou antes da janela → mostrada a partir do slot 0;
      // - concluída inteira antes da janela → descartada (é só histórico);
      // - aberta inteira antes da janela, ou início depois do fim da janela → A conferir ("fora-da-janela").
      if (b.ini >= N || fim <= 0) {
        if (estado !== 'concluido' || b.ini >= N) foraDaJanela(b);
        return null;
      }
      const de = Math.max(b.ini, 0);
      const ate = Math.min(fim, N);
      const slots: number[] = [];
      for (let s = de; s < ate; s++) if (cal.util(Math.floor(s / Q))) slots.push(s);

      // Realizado (andamento e pausa): quartos úteis desde o início até agora.
      // Não desconta a pausa (spec 6.7: o terminal não registra quando a pausa começou/terminou).
      const realizado = estado === 'concluido' ? null : contarUteis(b.ini, agoraSlot);
      const estourou = realizado != null && b.estimativa != null && b.estimativa > 0 && realizado > b.estimativa;

      fimTravado[b.posto.id] = Math.max(fimTravado[b.posto.id] ?? 0, ate);
      return {
        id: b.id, oc: b.oc, setor: b.setor, partes: b.partes.map((p) => p.parte), postoId: b.posto.id,
        usuarioId: b.usuarioId, inicio: de, slots, estado, estimativa: b.estimativa, realizado, estourou,
        ...(b.ambos ? { ambos: true } : {}),
      };
    });

    // Toda peça precisa aparecer na grade. Trabalho feito em dia parado (ex.: sábado) já cai no
    // primeiro ¼ útil seguinte: slotDe('inicio') empurra o início para frente e fimAteDe garante
    // fim ≥ início + 1. Se esse ¼ ficou com a peça seguinte (mesmo ¼), a peça é agrupada nela
    // (nada se sobrepõe e nada vai para A conferir).
    doGrupo.forEach((p, i) => {
      if (!p || p.slots.length) return;
      for (let j = i + 1; j < doGrupo.length; j++) {
        const q = doGrupo[j];
        if (q && q.slots.length) { p.agrupadaEm = q.id; break; }
      }
      // Proteção: sem peça para agrupar, ocupa o primeiro ¼ útil a partir do seu início
      if (p.agrupadaEm == null) {
        for (let s = p.inicio; s < N; s++) {
          if (cal.util(Math.floor(s / Q))) { p.inicio = s; p.slots = [s]; break; }
        }
      }
    });
    for (const p of doGrupo) if (p) pecas.push(p);
  }

  return { pecas, fimTravado, aConferir, avulsasConcluidas };
}

// Leitura dos apontamentos reais (montagem, painéis, acabamento) da Agenda de Produção.
// Transforma os registros do chão de fábrica em "peças" fixas na agenda, com estado
// (andamento / pausa / concluído), e separa o que precisa de conferência ("A conferir")
// e as peças avulsas já concluídas. Porta a função base() do protótipo (linhas 713–755).
import type { Apontamento, DadosAgenda, Estimativa, Posto, TipoPosto } from './tipos.ts';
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
}

export interface ItemConferir {
  oc: number;
  setor: 'M' | 'C';
  parte: Parte;
  usuarioId: number;
  inicio: string;
}

export interface ResultadoApontamentos {
  pecas: Peca[];
  /** Por posto: primeiro slot depois do último bloco iniciado (base da fila). 0 = posto sem peça. */
  fimTravado: Record<number, number>;
  aConferir: ItemConferir[];
  avulsasConcluidas: Set<number>;
}

// Peça ainda sem estado, com os slots "reais" (podem cair fora da janela do calendário).
interface Bruta {
  id: string;
  oc: number;
  setor: 'M' | 'C';
  partes: Parte[];
  posto: Posto;
  usuarioId: number;
  ini: number;
  inicioTxt: string;
  /** Slot logo depois do fim apontado (exclusivo), ou null se ainda não terminou. */
  fimAte: number | null;
  estimativa: number | null;
}

// Como cada etapa iniciada foi classificada
type Leitura =
  | { tipo: 'avulsa' }
  | { tipo: 'ignorar' }
  | { tipo: 'conferir'; item: ItemConferir }
  | { tipo: 'posto'; parte: Parte; posto: Posto; resp: number; ap: Apontamento & { inicio: string }; ini: number; fimAte: number | null };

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
  // Posto inexistente ou do tipo "Sem Mont./Custom." não recebe peça → null (vai para A conferir).
  // Posto inativo continua valendo: o histórico não pode sumir da agenda.
  const postoDe = (resp: number, inicio: string): Posto | null => {
    let melhor: { posto: number; desde: string } | null = null;
    for (const pu of dados.postoUsuario) {
      if (pu.usuario !== resp) continue;
      if (pu.desde != null && pu.desde > inicio) continue;
      if (pu.ate != null && pu.ate <= inicio) continue;
      const desde = pu.desde ?? '';
      if (!melhor || desde > melhor.desde) melhor = { posto: pu.posto, desde };
    }
    if (!melhor) return null;
    const p = postoPorId.get(melhor.posto);
    return p && p.tipo !== 'avulsas' ? p : null;
  };

  // Slot exclusivo do fim. Fim anterior ao início → tratado como fim = início (1 quarto).
  const fimAteDe = (ap: Apontamento & { inicio: string }, ini: number): number | null => {
    if (ap.fim == null) return null;
    if (ap.fim < ap.inicio) return ini + 1;
    return Math.max(slotDe(cal, ap.fim, 'fim'), ini) + 1;
  };

  const ler = (oc: number, setor: 'M' | 'C', parte: Parte, ap: Apontamento): Leitura | null => {
    if (ap.inicio == null) return null;
    const inicio = ap.inicio;
    if (ap.resp == null) {
      // Peça avulsa: sem responsável e com início e fim no mesmo dia.
      if (ap.fim != null && data(ap.fim) === data(inicio)) return { tipo: 'avulsa' };
      // Sem responsável e fora do padrão de avulsa: não há pessoa para ligar a um posto
      // (ItemConferir exige usuarioId) → ignorado.
      return { tipo: 'ignorar' };
    }
    const posto = postoDe(ap.resp, inicio);
    if (!posto) return { tipo: 'conferir', item: { oc, setor, parte, usuarioId: ap.resp, inicio } };
    const apI = { ...ap, inicio };
    const ini = slotDe(cal, inicio, 'inicio');
    return { tipo: 'posto', parte, posto, resp: ap.resp, ap: apI, ini, fimAte: fimAteDe(apI, ini) };
  };

  for (const ped of dados.pedidos) {
    const est = estPorOc.get(ped.oc);

    // ── Montagem ──
    const m = ler(ped.oc, 'M', 'montagem', ped.montagem);
    if (m?.tipo === 'avulsa') avulsasConcluidas.add(ped.oc);
    else if (m?.tipo === 'conferir') aConferir.push(m.item);
    else if (m?.tipo === 'posto') {
      brutas.push({
        id: `${ped.oc}:M`, oc: ped.oc, setor: 'M', partes: ['montagem'], posto: m.posto, usuarioId: m.resp,
        ini: m.ini, inicioTxt: m.ap.inicio, fimAte: m.fimAte, estimativa: est?.montagem ?? null,
      });
    }

    // ── Customização (painéis + acabamento) ──
    const partesC: ('paineis' | 'acabamento')[] = ['paineis', 'acabamento'];
    const leituras = partesC.map((k) => ler(ped.oc, 'C', k, ped[k]));
    const comecadas: Leitura[] = [];
    leituras.forEach((l) => {
      if (!l) return;
      if (l.tipo === 'avulsa') avulsasConcluidas.add(ped.oc);
      else if (l.tipo === 'conferir') { aConferir.push(l.item); comecadas.push(l); }
      else if (l.tipo === 'posto') comecadas.push(l);
    });
    const comPosto = comecadas.filter((l): l is Extract<Leitura, { tipo: 'posto' }> => l.tipo === 'posto');
    if (!comPosto.length) continue;

    const umaPeca = comecadas.length === 1 || (comPosto.length === 2 && comPosto[0].posto.id === comPosto[1].posto.id);
    if (umaPeca) {
      // Uma peça só: estimativa = painéis + acabamento; começa no início mais cedo.
      const primeira = comPosto.reduce((a, b) => (b.ini < a.ini ? b : a));
      // Só termina quando todas as partes que contam (estimadas > 0 ou iniciadas) têm fim.
      const contam = partesC.filter((k) => ((est?.[k] ?? 0) > 0) || ped[k].inicio != null);
      let fimAte: number | null = null;
      if (contam.every((k) => ped[k].fim != null)) {
        fimAte = primeira.ini + 1;
        for (const k of contam) {
          const ap = ped[k];
          if (ap.inicio == null) continue;
          const apI = { ...ap, inicio: ap.inicio };
          const f = fimAteDe(apI, slotDe(cal, ap.inicio, 'inicio'));
          if (f != null) fimAte = Math.max(fimAte, f);
        }
      }
      const pa = est?.paineis ?? null, ac = est?.acabamento ?? null;
      brutas.push({
        id: `${ped.oc}:C`, oc: ped.oc, setor: 'C', partes: comPosto.map((l) => l.parte), posto: primeira.posto,
        usuarioId: primeira.resp, ini: primeira.ini, inicioTxt: primeira.ap.inicio, fimAte,
        estimativa: pa == null && ac == null ? null : (pa ?? 0) + (ac ?? 0),
      });
    } else {
      // Pessoas de postos diferentes: uma peça por parte, cada uma com a sua estimativa.
      for (const l of comPosto) {
        brutas.push({
          id: `${ped.oc}:C:${l.parte}`, oc: ped.oc, setor: 'C', partes: [l.parte], posto: l.posto,
          usuarioId: l.resp, ini: l.ini, inicioTxt: l.ap.inicio, fimAte: l.fimAte,
          estimativa: est?.[l.parte] ?? null,
        });
      }
    }
  }

  // ── Estados por posto (Bancada Livre: por pessoa dentro do posto) ──
  const hoje = cal.diaDe(dados.agora);
  const fimHoje = (hoje + 1) * Q;
  const agoraSlot = hoje * Q + quartosPassados(dados.agora);
  const contarUteis = (de: number, ate: number): number => {
    let c = 0;
    for (let s = de; s < ate; s++) if (cal.util(Math.floor(s / Q))) c++;
    return c;
  };

  const grupos = new Map<string, Bruta[]>();
  for (const b of brutas) {
    const tipo: TipoPosto = b.posto.tipo;
    const chave = tipo === 'bancada' ? `${b.posto.id}:${b.usuarioId}` : `${b.posto.id}`;
    const g = grupos.get(chave);
    if (g) g.push(b); else grupos.set(chave, [b]);
  }

  const fimTravado: Record<number, number> = {};
  for (const p of dados.postos) if (p.tipo !== 'avulsas') fimTravado[p.id] = 0;

  const pecas: Peca[] = [];
  for (const lista of grupos.values()) {
    lista.sort((x, y) => x.ini - y.ini || (x.inicioTxt < y.inicioTxt ? -1 : x.inicioTxt > y.inicioTxt ? 1 : 0) || x.oc - y.oc);
    lista.forEach((b, i) => {
      const prox = lista[i + 1];
      let fim: number;
      let estado: Peca['estado'];
      let estourou = false;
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
        const previsto = avancarUteis(cal, b.ini, dur);
        fim = Math.max(previsto, fimHoje);
        estado = 'andamento';
        // Estourou quando o momento atual já passou do fim previsto.
        estourou = agoraSlot > previsto;
      }

      // Janela do calendário: os estados acima usam os slots reais (histórico completo);
      // a peça que começou antes da janela é mostrada a partir do slot 0, e a que fica
      // inteira fora da janela (terminou antes dela ou começa depois) é descartada.
      if (fim <= 0 || b.ini >= N) return;
      const de = Math.max(b.ini, 0);
      const ate = Math.min(fim, N);
      const slots: number[] = [];
      for (let s = de; s < ate; s++) if (cal.util(Math.floor(s / Q))) slots.push(s);

      // Realizado: quartos úteis da peça já começados até agora (um ¼ conta inteiro a partir do seu início).
      const realizado = estado === 'concluido' ? null : contarUteis(b.ini, Math.min(fim, agoraSlot));

      pecas.push({
        id: b.id, oc: b.oc, setor: b.setor, partes: b.partes, postoId: b.posto.id, usuarioId: b.usuarioId,
        inicio: de, slots, estado, estimativa: b.estimativa, realizado, estourou,
      });
      fimTravado[b.posto.id] = Math.max(fimTravado[b.posto.id] ?? 0, ate);
    });
  }

  return { pecas, fimTravado, aConferir, avulsasConcluidas };
}

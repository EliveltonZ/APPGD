// Busca por O.C. ou cliente da Agenda de Produção.
// Porta onde() e o filtro da busca do protótipo (linhas 1616–1650).
import type { Agenda } from './fila.ts';
import { Q } from './calendario.ts';

export interface ResultadoBusca {
  oc: number;
  cliente: string;
  ambiente: string;
  onde: {
    tipo: 'bloco' | 'peca' | 'sem-estimativa' | 'avulsa' | 'fora';
    /** BlocoFila.id ou Peca.id usado pelo motor. */
    id?: string;
    slot?: number;
  };
}

const MAX_RESULTADOS = 10;

// Sem acento e sem maiúsculas, dos dois lados da comparação.
const normalizar = (s: string): string =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Onde o pedido está na grade agora: montagem primeiro, depois customização.
// Dentro do mesmo setor, a peça iniciada vale mais que o bloco da fila.
function onde(ag: Agenda, oc: number): ResultadoBusca['onde'] {
  for (const setor of ['M', 'C'] as const) {
    for (const p of ag.pecas) {
      if (p.oc !== oc || p.setor !== setor) continue;
      if (p.slots.length > 0) return { tipo: 'peca', id: p.id, slot: p.slots[0] };
      // Peça agrupada (sem quartos próprios): vale a peça que ocupa aquele quarto
      if (p.agrupadaEm != null) {
        const destino = ag.pecas.find((x) => x.id === p.agrupadaEm);
        if (destino && destino.slots.length > 0) return { tipo: 'peca', id: destino.id, slot: destino.slots[0] };
      }
    }
    const b = ag.fila.find((x) => x.oc === oc && x.setor === setor && x.slots.length > 0);
    if (b) return { tipo: 'bloco', id: b.id, slot: b.slots[0] };
  }
  if (ag.semEstimativa.some((s) => s.oc === oc)) return { tipo: 'sem-estimativa' };
  const l = ag.lembretes.find((x) => x.oc === oc);
  if (l) return { tipo: 'avulsa', slot: l.dia * Q };
  // Só em semPosto ou aConferir (ou em nenhum lugar)
  return { tipo: 'fora' };
}

export function buscarNaAgenda(ag: Agenda, texto: string): ResultadoBusca[] {
  const q = normalizar(texto.trim());
  if (!q) return [];
  const achados = [...ag.pedidos.values()].filter(
    // cliente pode vir vazio do banco apesar do tipo: protege a busca
    (p) => String(p.oc).includes(q) || normalizar(p.cliente ?? '').includes(q),
  );
  // Prazo (sem prazo por último), depois O.C.
  achados.sort((a, b) => {
    if (a.prazo !== b.prazo) {
      if (a.prazo == null) return 1;
      if (b.prazo == null) return -1;
      return a.prazo < b.prazo ? -1 : 1;
    }
    return a.oc - b.oc;
  });
  return achados.slice(0, MAX_RESULTADOS).map((p) => ({
    oc: p.oc,
    cliente: p.cliente ?? '',
    ambiente: p.ambiente ?? '',
    onde: onde(ag, p.oc),
  }));
}

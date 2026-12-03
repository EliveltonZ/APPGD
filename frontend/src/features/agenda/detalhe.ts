// Cálculos da seleção, do par, da caixa ao passar o mouse e do painel de detalhes (sem React).
// Porta parInfo(), tipHTML(), dBlock(), dPiece(), dAvulsa() e openAvDia() do protótipo.
// Tudo devolve texto puro: a tela mostra como texto do React (nome de cliente nunca vira HTML).
import type { Apontamento, DadosAgenda, PedidoAgenda } from './engine/tipos.ts';
import type { Agenda, BlocoFila, EstadoFila, Lembrete } from './engine/fila.ts';
import type { Parte, Peca } from './engine/apontamentos.ts';
import { Q } from './engine/calendario.ts';
import { estadoDoPedido } from './engine/fila.ts';
import { diaMes } from './grade.ts';

type Dados = Pick<DadosAgenda, 'postos' | 'postoUsuario' | 'usuarios'>;

// ── Ids dos blocos ──
export type IdLido =
  | { tipo: 'lembrete'; oc: number }
  | { tipo: 'dia'; dia: number }
  | { tipo: 'bloco'; id: string };

/** "av:<O.C.>" = lembrete do Sem Mont./Custom.; "avd:<dia>" = "+N ver lista"; o resto = peça ou bloco da fila. */
export function lerId(id: string): IdLido | null {
  if (!id) return null;
  if (id.startsWith('avd:')) {
    const dia = Number(id.slice(4));
    return Number.isInteger(dia) && id.length > 4 ? { tipo: 'dia', dia } : null;
  }
  if (id.startsWith('av:')) {
    const oc = Number(id.slice(3));
    return Number.isInteger(oc) && id.length > 3 ? { tipo: 'lembrete', oc } : null;
  }
  return { tipo: 'bloco', id };
}

export type Item =
  | { tipo: 'peca'; peca: Peca }
  | { tipo: 'fila'; bloco: BlocoFila }
  | { tipo: 'lembrete'; lembrete: Lembrete };

/** O que o id representa na agenda (null se não existe mais, ex.: depois de atualizar). */
export function acharItem(agenda: Pick<Agenda, 'pecas' | 'fila' | 'lembretes'>, id: string): Item | null {
  const l = lerId(id);
  if (!l || l.tipo === 'dia') return null;
  if (l.tipo === 'lembrete') {
    const lembrete = agenda.lembretes.find((x) => x.oc === l.oc);
    return lembrete ? { tipo: 'lembrete', lembrete } : null;
  }
  const peca = agenda.pecas.find((p) => p.id === id);
  if (peca) return { tipo: 'peca', peca };
  const bloco = agenda.fila.find((b) => b.id === id);
  return bloco ? { tipo: 'fila', bloco } : null;
}

/**
 * Par do bloco: blocos desenhados da mesma O.C. no outro setor (Montagem ↔ Customização).
 * Pode haver dois (customização dividida em painéis e acabamento). Lembrete não tem par.
 */
export function paresDe(agenda: Pick<Agenda, 'pecas' | 'fila' | 'lembretes'>, id: string | null): string[] {
  if (!id) return [];
  const it = acharItem(agenda, id);
  if (!it || it.tipo === 'lembrete') return [];
  const { oc, setor } = it.tipo === 'peca' ? it.peca : it.bloco;
  const outro = setor === 'M' ? 'C' : 'M';
  return [
    ...agenda.pecas.filter((p) => p.oc === oc && p.setor === outro && p.slots.length > 0).map((p) => p.id),
    ...agenda.fila.filter((b) => b.oc === oc && b.setor === outro && b.slots.length > 0).map((b) => b.id),
  ];
}

// ── Textos de data e duração ──
const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** "AAAA-MM-DD" → "qua 26/11". */
export function fmtData(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number);
  const w = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return `${DIAS_SEMANA[w]} ${diaMes(iso)}`;
}

/** Quarto de dia → "qua 26/11, manhã" / "qua 26/11, tarde". */
export function fmtSlot(cal: Pick<Agenda['cal'], 'data'>, s: number): string {
  return `${fmtData(cal.data(Math.floor(s / Q)))}, ${s % Q < 2 ? 'manhã' : 'tarde'}`;
}

/** Horário apontado "AAAA-MM-DD HH:MM:SS" → "qua 26/11 às 09:12". */
export function fmtHorario(txt: string): string {
  return `${fmtData(txt)} às ${txt.slice(11, 16)}`;
}

/** Duração em texto simples: "¼ de dia", "½ dia", "1 dia e ¾"… */
export function durTxt(n: number | null): string {
  if (!n) return 'menos de ¼ de dia';
  const d = Math.floor(n / Q);
  const r = n % Q;
  const fr = ['', '¼', '½', '¾'][r];
  if (!d) return fr + (r === 2 ? ' dia' : ' de dia');
  return `${d}${d < 2 ? ' dia' : ' dias'}${r ? ` e ${fr}` : ''}`;
}

/** Quartos → "1,5 dia", "2 dias", "0,25 dia". */
export function dias(n: number): string {
  const v = n / Q;
  const t = (Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, '')).replace('.', ',');
  return t + (v < 2 ? ' dia' : ' dias');
}

// ── Ajudantes de nomes ──
const nomeDe = (dados: Dados, id: number | null): string | null => {
  if (id == null) return null;
  return dados.usuarios.find((u) => u.id === id)?.nome ?? `Usuário ${id}`;
};

// Pessoa com passagem aberta no posto (a mais recente)
function pessoaDoPosto(dados: Dados, postoId: number): string | null {
  const abertas = dados.postoUsuario.filter((pu) => pu.posto === postoId && pu.ate == null)
    .sort((a, b) => ((a.desde ?? '') < (b.desde ?? '') ? 1 : (a.desde ?? '') > (b.desde ?? '') ? -1 : 0));
  return abertas.length ? nomeDe(dados, abertas[0].usuario) : null;
}

/** "M1 (Ana)", "M2 (vago)", "Bancada Livre (Davi)", "Sem Mont./Custom.". */
export function postoTxt(dados: Dados, postoId: number | null, usuarioId: number | null = null): string {
  if (postoId == null) return 'sem posto';
  const p = dados.postos.find((x) => x.id === postoId);
  if (!p) return `Posto ${postoId}`;
  if (p.tipo === 'avulsas') return p.nome;
  if (p.tipo === 'bancada') {
    const quem = nomeDe(dados, usuarioId);
    return quem ? `${p.nome} (${quem})` : p.nome;
  }
  const quem = pessoaDoPosto(dados, p.id);
  return `${p.nome} (${quem ?? 'vago'})`;
}

const PARTE_TXT: Record<Parte, string> = { montagem: 'montagem', paineis: 'painéis', acabamento: 'acabamento' };
export const ESTADO_FILA_TXT: Record<EstadoFila, string> = {
  agenda: 'Em agenda', producao: 'Em produção', pronto: 'Pronto p/ montar/separar',
};
const ESTADO_PECA_TXT: Record<Peca['estado'], string> = {
  andamento: 'Em andamento', pausa: 'Em pausa', concluido: 'Concluído',
};
const ESTADO_PECA_ICO: Record<Peca['estado'], string> = { andamento: '▶', pausa: '⏸', concluido: '✓' };
/** Classe da cor do estado (as mesmas cores dos blocos). */
const COR_FILA: Record<EstadoFila, string> = { agenda: 'st-agenda', producao: 'st-prod', pronto: 'st-pronto' };
const COR_PECA: Record<Peca['estado'], string> = { andamento: 'st-and', pausa: 'st-int', concluido: 'st-conc' };

// Só a customização dividida (id "<O.C.>:C:<parte>") mostra a parte
const parteDividida = (p: Peca): Parte | null => (p.setor === 'C' && p.id.split(':').length === 3 && p.partes.length === 1 ? p.partes[0] : null);

const apontamentosDa = (ped: PedidoAgenda | undefined, p: Peca): Apontamento[] =>
  ped ? p.partes.map((k) => ped[k]) : [];

/** Quem apontou a peça (na customização pode ser uma pessoa para painéis e outra para acabamento). */
function quemApontou(dados: Dados, ped: PedidoAgenda | undefined, p: Peca): string[] {
  const ids = apontamentosDa(ped, p).map((a) => a.resp).filter((x): x is number => x != null);
  if (!ids.length && p.usuarioId != null) ids.push(p.usuarioId);
  return [...new Set(ids)].map((id) => nomeDe(dados, id) ?? '?');
}

// Início mais cedo e fim mais tarde apontados (texto do banco)
function horariosApontados(ped: PedidoAgenda | undefined, p: Peca): { inicio: string | null; fim: string | null } {
  const ap = apontamentosDa(ped, p);
  const inis = ap.map((a) => a.inicio).filter((x): x is string => x != null).sort();
  const fins = ap.map((a) => a.fim).filter((x): x is string => x != null).sort();
  return { inicio: inis[0] ?? null, fim: fins.length === ap.length && fins.length ? fins[fins.length - 1] : null };
}

const ultimo = (s: number[]): number => s[s.length - 1];

// Passa do prazo: o fim previsto cai depois do dia do prazo (igual à grade)
function pecaAtrasada(agenda: Pick<Agenda, 'cal' | 'pedidos'>, p: Peca): boolean {
  const pz = agenda.pedidos.get(p.oc)?.prazo;
  return p.estado !== 'concluido' && pz != null && p.slots.length > 0 && Math.floor(ultimo(p.slots) / Q) > agenda.cal.diaDe(pz);
}

/** "Montagem + Customização", "Só Montagem", "Só Customização" ou "Sem Mont./Custom.". */
export function servicos(agenda: Pick<Agenda, 'pecas' | 'fila' | 'semPosto'>, oc: number): string {
  const tem = (s: 'M' | 'C') =>
    agenda.pecas.some((p) => p.oc === oc && (p.setor === s || p.ambos)) || [...agenda.fila, ...agenda.semPosto].some((b) => b.oc === oc && b.setor === s);
  const m = tem('M');
  const c = tem('C');
  return m && c ? 'Montagem + Customização' : c ? 'Só Customização' : m ? 'Só Montagem' : 'Sem Mont./Custom.';
}

export interface Chip {
  texto: string;
  /** Classe da cor (st-agenda, st-and…) nos detalhes; "late" = vermelho. */
  cls?: string;
}

interface ParInfo {
  id: string;
  setor: 'M' | 'C';
  postoId: number | null;
  usuarioId: number | null;
  slot: number;
}

function parInfo(agenda: Agenda, id: string): ParInfo | null {
  const [pid] = paresDe(agenda, id);
  if (!pid) return null;
  const it = acharItem(agenda, pid);
  if (!it || it.tipo === 'lembrete') return null;
  if (it.tipo === 'peca') return { id: pid, setor: it.peca.setor, postoId: it.peca.postoId, usuarioId: it.peca.usuarioId, slot: it.peca.slots[0] };
  return { id: pid, setor: it.bloco.setor, postoId: it.bloco.postoId, usuarioId: null, slot: it.bloco.slots[0] };
}

const nomeSetor = (s: 'M' | 'C') => (s === 'M' ? 'Montagem' : 'Customização');
const servicoDa = (p: Peca): string => (p.ambos ? 'Montagem + Customização' : nomeSetor(p.setor));

// Último ¼ da peça na grade. Peça agrupada (sem quartos próprios) fica no ¼ do seu início.
const ultimoSlot = (p: Peca): number => (p.slots.length ? ultimo(p.slots) : p.inicio);

/** Peças curtas que começaram no mesmo ¼ e ficaram dentro deste bloco ("+N"). */
const agrupadasEm = (agenda: Pick<Agenda, 'pecas'>, id: string): Peca[] =>
  agenda.pecas.filter((x) => x.agrupadaEm === id && !x.slots.length);

/** Até 3 linhas na caixa do mouse ("+ O.C. · ambiente · serviço"); depois, "e mais N". */
export const MAX_CURTAS_DICA = 3;

// ── Caixa ao passar o mouse ──
export interface Dica {
  /** Faixa do alto: tipo do ambiente (Só Montagem / Só Customização / Mont. + Custom.) ou Sem Mont./Custom. */
  titulo: string;
  /** Só no "+N ver lista". */
  texto?: string;
  oc?: number;
  contrato?: number | null;
  /** Ícone M/C (ou M+C) do setor deste bloco (null = não mostra). */
  setor?: 'M' | 'C' | 'M+C' | null;
  /** Serviços curtos escondidos neste bloco ("+N"), uma linha por O.C. */
  curtas?: string[];
  /** "em posto de customização" etc. quando o bloco está no quadro do outro setor. */
  fora?: string | null;
  cliente?: string;
  ambiente?: string;
  prazoLote?: string;
  chips: Chip[];
  pendencia: boolean;
  /** Texto da pendência (null = marcada sem descrição). */
  pendenciaTxt?: string | null;
  rodape?: string;
}

export function dicaDe(agenda: Agenda, dados: Dados, id: string): Dica | null {
  const l = lerId(id);
  if (!l) return null;
  if (l.tipo === 'dia') return { titulo: 'Sem Mont./Custom.', texto: 'Mais blocos neste dia · clique para ver a lista', chips: [], pendencia: false };
  const it = acharItem(agenda, id);
  if (!it) return null;
  const oc = it.tipo === 'peca' ? it.peca.oc : it.tipo === 'fila' ? it.bloco.oc : it.lembrete.oc;
  const ped = agenda.pedidos.get(oc);
  const chips: Chip[] = [];
  let titulo = 'Sem Mont./Custom.';
  let setor: Dica['setor'] = null;
  let fora: string | null = null;
  let curtas: string[] | undefined;

  if (it.tipo === 'lembrete') {
    const lm = it.lembrete;
    chips.push({ texto: lm.concluido ? '✓ Concluído' : ped ? ESTADO_FILA_TXT[estadoDoPedido(ped)] : 'Em agenda' });
    if (lm.atrasado) chips.push({ texto: 'Passou do prazo', cls: 'late' });
  } else {
    const s = it.tipo === 'peca' ? it.peca.setor : it.bloco.setor;
    const postoId = it.tipo === 'peca' ? it.peca.postoId : it.bloco.postoId;
    if (it.tipo === 'peca') {
      const p = it.peca;
      const parte = parteDividida(p);
      chips.push({ texto: `${ESTADO_PECA_ICO[p.estado]} ${ESTADO_PECA_TXT[p.estado]}` + (parte ? ` · ${PARTE_TXT[parte]}` : '') });
      if (pecaAtrasada(agenda, p)) chips.push({ texto: 'Passa do prazo', cls: 'late' });
    } else {
      chips.push({ texto: ESTADO_FILA_TXT[it.bloco.estado] });
      if (it.bloco.passaDoPrazo) chips.push({ texto: 'Passa do prazo', cls: 'late' });
    }
    const pi = parInfo(agenda, id);
    if (pi) {
      const pp = dados.postos.find((x) => x.id === pi.postoId);
      chips.push({ texto: `⇄ ${nomeSetor(pi.setor)}: ${pp ? pp.nome : 'a conferir'}, ${diaMes(agenda.cal.data(Math.floor(pi.slot / Q)))}` });
    }
    titulo = servicos(agenda, oc);
    if (it.tipo === 'peca' && it.peca.ambos) {
      // Montagem e customização no mesmo bloco: não está "fora" de quadro nenhum
      setor = 'M+C';
    } else {
      const pp = postoId != null ? dados.postos.find((x) => x.id === postoId) : undefined;
      const ehFora = Boolean(pp && pp.setor !== s);
      if (ehFora && pp) fora = pp.setor === 'F' ? `em posto flexível (${pp.nome})` : s === 'M' ? 'em posto de customização' : 'em posto de montagem';
      if (ehFora || titulo === 'Montagem + Customização') setor = s;
    }
    if (it.tipo === 'peca') {
      const lista = agrupadasEm(agenda, it.peca.id);
      if (lista.length) {
        curtas = lista.slice(0, MAX_CURTAS_DICA).map((x) => {
          const px = agenda.pedidos.get(x.oc);
          const amb = [px?.ambiente ?? '', px?.numproj?.trim() ?? ''].filter(Boolean).join(' · ');
          const cli = px?.cliente && px.cliente !== ped?.cliente ? `${px.cliente} · ` : '';
          return `+ ${x.oc} · ${cli}${amb || 'sem ambiente'} (${servicoDa(x)})`;
        });
        if (lista.length > MAX_CURTAS_DICA) curtas.push(`e mais ${lista.length - MAX_CURTAS_DICA}`);
      }
    }
  }

  const prazo = ped?.prazo ? `Prazo ${diaMes(ped.prazo)}` : 'Sem prazo';
  return {
    titulo,
    oc,
    contrato: ped?.contrato ?? null,
    setor,
    fora,
    cliente: ped?.cliente ?? '',
    ambiente: [ped?.ambiente ?? '', ped?.numproj?.trim() ?? ''].filter(Boolean).join(' · '),
    prazoLote: ped?.lote != null ? `${prazo} · L${ped.lote}` : prazo,
    chips,
    ...(curtas ? { curtas } : {}),
    pendencia: Boolean(ped?.pendencia),
    pendenciaTxt: ped?.pendenciaTxt ?? null,
    rodape: '2 cliques: detalhes',
  };
}

// ── Painel de detalhes ──
export interface Linha {
  rotulo: string;
  valor: string;
  /** Valor em negrito (ex.: nome de quem apontou). */
  destaque?: boolean;
  /** Valor apagado (ex.: "sem funcionário"). */
  apagado?: boolean;
}

export interface Agrupada {
  /** Peca.id (para abrir os detalhes dela). */
  id: string;
  oc: number;
  /** Cliente só quando é diferente do cliente do bloco. */
  cliente: string | null;
  /** "Cozinha · 02/03". */
  ambiente: string;
  /** "Montagem", "Customização" ou "Montagem + Customização". */
  servico: string;
  quem: string;
  inicio: string;
  fim: string;
}

export interface Detalhe {
  tipo: Item['tipo'];
  id: string;
  oc: number;
  eyebrow: string;
  contrato: number | null;
  vendedor: string | null;
  cliente: string;
  ambiente: string;
  numproj: string | null;
  chips: Chip[];
  linhas: Linha[];
  /** "Termina depois do prazo (qua 26/11)." nos blocos da fila. */
  alertaPrazo: string | null;
  /** "Estimativa: X · Realizado: Y." quando passou do tempo estimado. */
  estourou: string | null;
  pausa: boolean;
  par: { id: string; titulo: string; onde: string } | null;
  pendencia: boolean;
  /** Texto da pendência (null = marcada sem descrição). */
  pendenciaTxt: string | null;
  /** Serviços curtos agrupados neste bloco ("+N"). */
  agrupadas: Agrupada[];
  /** Texto de explicação (lembrete). */
  texto: string | null;
}

export function detalheDe(agenda: Agenda, dados: Dados, id: string): Detalhe | null {
  const it = acharItem(agenda, id);
  if (!it) return null;
  const oc = it.tipo === 'peca' ? it.peca.oc : it.tipo === 'fila' ? it.bloco.oc : it.lembrete.oc;
  const ped = agenda.pedidos.get(oc);
  const prazoTxt = ped?.prazo ? fmtData(ped.prazo) : 'sem prazo';
  const base: Detalhe = {
    tipo: it.tipo,
    id,
    oc,
    eyebrow: '',
    contrato: ped?.contrato ?? null,
    vendedor: ped?.vendedor?.trim() ? ped.vendedor.trim() : null,
    cliente: ped?.cliente ?? '',
    ambiente: ped?.ambiente ?? '',
    numproj: ped?.numproj?.trim() ? ped.numproj.trim() : null,
    chips: [],
    linhas: [
      { rotulo: 'Lote', valor: ped?.lote != null ? String(ped.lote) : '—' },
      { rotulo: 'Prazo de produção', valor: prazoTxt },
    ],
    alertaPrazo: null,
    estourou: null,
    pausa: false,
    par: null,
    pendencia: Boolean(ped?.pendencia),
    pendenciaTxt: ped?.pendenciaTxt ?? null,
    agrupadas: [],
    texto: null,
  };

  if (it.tipo === 'lembrete') {
    const lm = it.lembrete;
    base.eyebrow = 'Sem Mont./Custom. · sem montagem e sem customização';
    const est = ped ? estadoDoPedido(ped) : 'agenda';
    base.chips.push(lm.concluido ? { texto: 'Concluído', cls: 'st-conc' } : { texto: ESTADO_FILA_TXT[est], cls: COR_FILA[est] });
    if (lm.atrasado) base.chips.push({ texto: 'Passou do prazo', cls: 'late' });
    base.texto = 'Este ambiente não passa por montagem nem por customização: fica pronto depois de corte, borda, usinagem e duplagem. Aparece aqui só como lembrete, no dia do prazo.';
    return base;
  }

  const setor = it.tipo === 'peca' ? it.peca.setor : it.bloco.setor;
  base.eyebrow = it.tipo === 'peca' && it.peca.ambos
    ? 'Montagem + Customização (mesmo bloco)'
    : setor === 'C' ? 'Customização (painéis + acabamento)' : 'Montagem / separação';

  if (it.tipo === 'fila') {
    const b = it.bloco;
    base.chips.push({ texto: ESTADO_FILA_TXT[b.estado], cls: COR_FILA[b.estado] });
    if (b.passaDoPrazo) {
      base.chips.push({ texto: 'Passa do prazo', cls: 'late' });
      base.alertaPrazo = `Termina depois do prazo (${prazoTxt}).`;
    }
    base.linhas.push(
      { rotulo: 'Posto', valor: postoTxt(dados, b.postoId) },
      { rotulo: 'Início', valor: b.slots.length ? `previsto ${fmtSlot(agenda.cal, b.slots[0])}` : '—' },
      { rotulo: 'Estimativa', valor: dias(b.duracao) },
      { rotulo: 'Término', valor: b.slots.length ? `previsto ${fmtSlot(agenda.cal, ultimo(b.slots))}` : '—' },
    );
  } else {
    const p = it.peca;
    const parte = parteDividida(p);
    base.chips.push({ texto: ESTADO_PECA_TXT[p.estado] + (parte ? ` · ${PARTE_TXT[parte]}` : ''), cls: COR_PECA[p.estado] });
    if (pecaAtrasada(agenda, p)) base.chips.push({ texto: 'Passa do prazo', cls: 'late' });
    const quem = quemApontou(dados, ped, p);
    const h = horariosApontados(ped, p);
    let termino: string;
    if (p.estado === 'concluido') termino = h.fim ? fmtHorario(h.fim) : fmtSlot(agenda.cal, ultimoSlot(p));
    else if (p.estado === 'pausa') termino = `parou em ${fmtSlot(agenda.cal, ultimoSlot(p))}, quando outro bloco começou no posto`;
    else termino = p.estourou ? 'sem término previsto' : `previsto ${fmtSlot(agenda.cal, ultimoSlot(p))}`;
    base.linhas.push(
      quem.length ? { rotulo: 'Apontado por', valor: quem.join(', '), destaque: true } : { rotulo: 'Apontado por', valor: 'sem funcionário', apagado: true },
      { rotulo: 'Posto', valor: postoTxt(dados, p.postoId, p.usuarioId) },
      { rotulo: 'Início', valor: h.inicio ? fmtHorario(h.inicio) : fmtSlot(agenda.cal, p.inicio) },
      { rotulo: 'Estimativa', valor: p.estimativa != null && p.estimativa > 0 ? dias(p.estimativa) : 'sem estimativa' },
      { rotulo: 'Término', valor: termino },
    );
    base.pausa = p.estado === 'pausa';
    if (p.estado === 'andamento' && p.estourou) base.estourou = `Estimativa: ${durTxt(p.estimativa)} · Realizado: ${durTxt(p.realizado)}.`;
    // Peça agrupada (aberta pelo "Ver detalhes" da tabela): diz em qual bloco ela aparece
    if (p.agrupadaEm && !p.slots.length) {
      const host = agenda.pecas.find((x) => x.id === p.agrupadaEm);
      if (host) base.texto = `Serviço curto: começou no mesmo ¼ de outro serviço do posto e aparece dentro do bloco da O.C. ${host.oc} (o "+N").`;
    }
    // Serviços curtos que começaram no mesmo ¼ e ficaram dentro deste bloco
    base.agrupadas = agrupadasEm(agenda, p.id).map((x) => {
      const px = agenda.pedidos.get(x.oc);
      const hx = horariosApontados(px, x);
      const qx = quemApontou(dados, px, x);
      return {
        id: x.id,
        oc: x.oc,
        cliente: px?.cliente && px.cliente !== ped?.cliente ? px.cliente : null,
        ambiente: [px?.ambiente ?? '', px?.numproj?.trim() ?? ''].filter(Boolean).join(' · ') || '—',
        servico: servicoDa(x),
        quem: qx.length ? qx.join(', ') : 'sem funcionário',
        inicio: hx.inicio ? fmtHorario(hx.inicio) : '—',
        fim: hx.fim ? fmtHorario(hx.fim) : '—',
      };
    });
  }

  const pi = parInfo(agenda, id);
  if (pi) {
    base.par = {
      id: pi.id,
      titulo: `${nomeSetor(pi.setor)} deste ambiente`,
      onde: `${pi.postoId != null ? postoTxt(dados, pi.postoId, pi.usuarioId) : 'a conferir'} · ${fmtSlot(agenda.cal, pi.slot)}`,
    };
  }
  return base;
}

// ── Lista do dia ("+N ver lista") ──
export interface ItemDia {
  id: string;
  oc: number;
  cliente: string;
  ambiente: string;
  lote: number | null;
  prazo: string;
  situacao: string;
}

/** Lembretes desenhados num dia do Sem Mont./Custom. (mesma regra da grade: dia parado vai para o próximo útil). */
export function lembretesDoDia(agenda: Pick<Agenda, 'cal' | 'lembretes' | 'pedidos' | 'ultimoDia'>, dia: number): ItemDia[] {
  return agenda.lembretes
    .filter((l) => {
      let d = l.dia;
      while (d <= agenda.ultimoDia && !agenda.cal.util(d)) d++;
      return d === dia;
    })
    .sort((x, y) => Number(x.concluido) - Number(y.concluido) || x.oc - y.oc)
    .map((l) => {
      const ped = agenda.pedidos.get(l.oc);
      return {
        id: `av:${l.oc}`,
        oc: l.oc,
        cliente: ped?.cliente ?? '',
        ambiente: ped?.ambiente ?? '',
        lote: ped?.lote ?? null,
        prazo: ped?.prazo ? diaMes(ped.prazo) : '—',
        situacao: l.concluido ? 'Concluído' : ped ? ESTADO_FILA_TXT[estadoDoPedido(ped)] : 'Em agenda',
      };
    });
}

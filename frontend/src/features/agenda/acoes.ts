// Regras e textos das ações de escrita da Agenda (sem React): estimativa, margem, cadastro de
// postos, textos de "A conferir", aviso de troca de posto e "Avisos do dia".
// Segue o protótipo (openSemModal, dBlock, openCfModal, openPostosModal, maybeNotify) e
// espelha as validações do backend (agendaService.js) — o backend confere de novo de qualquer jeito.
import type { DadosAgenda, PedidoAgenda, Posto, Setor, TipoPosto } from './engine/tipos.ts';
import type { BlocoFila } from './engine/fila.ts';
import type { ItemConferir } from './engine/apontamentos.ts';
import { Q } from './engine/calendario.ts';
import { fmtData, fmtHorario } from './detalhe.ts';

type Dados = Pick<DadosAgenda, 'postos' | 'postoUsuario' | 'usuarios'>;
type Erros = Record<string, string>;

// ── Estimativa: digitada em dias (de ¼ em ¼), gravada em quartos de dia ──
export const CAMPOS_ESTIMATIVA = ['montagem', 'paineis', 'acabamento'] as const;
export type CampoEstimativa = (typeof CAMPOS_ESTIMATIVA)[number];
/** Máximo aceito pelo backend, em quartos (= 50 dias). */
export const ESTIMATIVA_MAX = 200;

/** Mensagem de tempo digitado errado (também quando o navegador recusa o que foi digitado no campo). */
export const DIAS_INVALIDO = 'Informe o tempo em dias (ex.: 1,5)';

/**
 * Texto em dias → quartos de dia (arredonda para o ¼ mais próximo, como o protótipo).
 * Vazio → null. Aceita vírgula ou ponto; recusa sinal, letras e mais de 50 dias.
 */
export function lerDias(txt: string): { quartos: number | null } | { erro: string } {
  const t = txt.trim().replace(',', '.');
  if (t === '') return { quartos: null };
  if (!/^\d{1,4}(\.\d{0,4})?$/.test(t)) return { erro: DIAS_INVALIDO };
  const q = Math.round(parseFloat(t) * Q);
  if (q > ESTIMATIVA_MAX) return { erro: `No máximo ${ESTIMATIVA_MAX / Q} dias` };
  return { quartos: q };
}

/** Texto do pedido sem data de entrega (lista "Sem estimativa" e janela de estimativa). */
export const SEM_PRAZO_TXT = 'sem data de entrega — cadastre no pedido';

/** Quartos salvos → texto do campo em dias, com vírgula ("1,5"); null → vazio. */
export const paraCampo = (n: number | null | undefined): string => (n == null ? '' : String(n / Q).replace('.', ','));

/**
 * Botões ▲▼ do campo: soma ou tira ¼ de dia do que está digitado (vazio conta como 0),
 * sem passar de 0 nem do máximo. Texto inválido não muda (null).
 */
export function passoDias(txt: string, delta: 1 | -1): string | null {
  const r = lerDias(txt);
  if ('erro' in r) return null;
  return paraCampo(Math.max(0, Math.min(ESTIMATIVA_MAX, (r.quartos ?? 0) + delta)));
}

export interface ResultadoEstimativa {
  /** Pronto para enviar (sempre os três campos) — null se algum campo é inválido. */
  envio: Record<CampoEstimativa, number | null> | null;
  erros: Erros;
  /** Nenhum serviço com tempo (zero ou vazio nos três): vai para "Sem Mont./Custom." — pede confirmação. */
  tudoZerado: boolean;
}

export function validarEstimativa(campos: Record<CampoEstimativa, string>): ResultadoEstimativa {
  const erros: Erros = {};
  const envio = { montagem: null, paineis: null, acabamento: null } as Record<CampoEstimativa, number | null>;
  for (const c of CAMPOS_ESTIMATIVA) {
    const r = lerDias(campos[c] ?? '');
    if ('erro' in r) erros[c] = r.erro;
    else envio[c] = r.quartos;
  }
  if (Object.keys(erros).length) return { envio: null, erros, tudoZerado: false };
  if (CAMPOS_ESTIMATIVA.every((c) => (envio[c] ?? 0) <= 0)) {
    // Zero ou vazio nos três (protótipo): grava 0 nos três → lembrete no posto Sem Mont./Custom.
    return { envio: { montagem: 0, paineis: 0, acabamento: 0 }, erros, tudoZerado: true };
  }
  return { envio, erros, tudoZerado: false };
}

// ── Margem de segurança (como o protótipo: inteiro de 0 a 10; o que não for número vira 0) ──
export const MARGEM_MAX = 10;
export function lerMargem(txt: string): number {
  return Math.max(0, Math.min(MARGEM_MAX, parseInt(txt, 10) || 0));
}

/** "1 bloco passa do prazo" / "3 blocos passam do prazo" / "" quando zero. */
export function passamTxt(n: number): string {
  if (n <= 0) return '';
  return `${n} bloco${n > 1 ? 's passam' : ' passa'} do prazo`;
}

// ── Postos ──
export const SETOR_TXT: Record<Setor, string> = { M: 'Montagem', C: 'Customização', F: 'Flexível' };
export const TIPO_TXT: Record<TipoPosto, string> = {
  fixo: 'Fixo (1 pessoa)', bancada: 'Bancada (várias pessoas)', avulsas: 'Sem Mont./Custom. (automático)',
};
export const NOME_POSTO_MAX = 60;
export const ORDEM_MAX = 32767;

/** Pessoas com passagem aberta (sem "até") no posto, sem repetir. */
export function pessoasDoPosto(dados: Pick<DadosAgenda, 'postoUsuario'>, postoId: number): number[] {
  return [...new Set(dados.postoUsuario.filter((pu) => pu.posto === postoId && pu.ate == null).map((pu) => pu.usuario))];
}

/** Posto atual da pessoa (passagem aberta mais recente), ou null. */
export function postoAtualDe(dados: Dados, usuarioId: number): Posto | null {
  const abertas = dados.postoUsuario.filter((pu) => pu.usuario === usuarioId && pu.ate == null)
    .sort((a, b) => ((a.desde ?? '') < (b.desde ?? '') ? 1 : (a.desde ?? '') > (b.desde ?? '') ? -1 : 0));
  for (const pu of abertas) {
    const p = dados.postos.find((x) => x.id === pu.posto);
    if (p) return p;
  }
  return null;
}

export function nomePessoa(dados: Pick<DadosAgenda, 'usuarios'> & Partial<Pick<DadosAgenda, 'usuariosInativos'>>, id: number | null): string {
  if (id == null) return 'Sem responsável';
  return dados.usuarios.find((u) => u.id === id)?.nome
    ?? dados.usuariosInativos?.find((u) => u.id === id)?.nome
    ?? `Usuário ${id}`;
}

/**
 * Pessoa que não está entre os usuários ativos (desativada no sistema): texto explicando como
 * resolver, no lugar da escolha de posto em A conferir. null = pessoa ativa (ou sem responsável).
 */
export function pessoaDesativadaTxt(dados: Pick<DadosAgenda, 'usuarios'> & Partial<Pick<DadosAgenda, 'usuariosInativos'>>, id: number | null): string | null {
  if (id == null || dados.usuarios.some((u) => u.id === id)) return null;
  return `${nomePessoa(dados, id)} está desativado no sistema — reative em Cadastros → Usuários para ligar a um posto.`;
}

/** Postos na ordem da agenda: Montagem, Customização, Flexível; dentro do setor, pela ordem. */
export function postosOrdenados(postos: Posto[]): Posto[] {
  const s: Record<Setor, number> = { M: 0, C: 1, F: 2 };
  return [...postos].sort((a, b) => s[a.setor] - s[b.setor] || a.ordem - b.ordem || a.id - b.id);
}

/** Postos que aceitam pessoas (ativos e que não são o Sem Mont./Custom.). */
export const aceitaPessoas = (p: Posto): boolean => p.ativo && p.tipo !== 'avulsas';

/**
 * Quem aparece na busca do posto (protótipo): posto fixo → qualquer pessoa fora deste posto e
 * fora das bancadas; bancada → só quem está sem posto. Busca por parte do nome ou do ID; até 8.
 */
export function candidatosDoPosto(dados: Dados, postoId: number, busca: string): { id: number; nome: string; posto: Posto | null }[] {
  const q = busca.trim().toLowerCase();
  if (!q) return [];
  const destino = dados.postos.find((p) => p.id === postoId);
  if (!destino) return [];
  const saida: { id: number; nome: string; posto: Posto | null }[] = [];
  for (const u of dados.usuarios) {
    const atual = postoAtualDe(dados, u.id);
    const pode = destino.tipo === 'bancada' ? atual == null : atual?.id !== postoId && atual?.tipo !== 'bancada';
    if (!pode) continue;
    if (!u.nome.toLowerCase().includes(q) && !String(u.id).includes(q)) continue;
    saida.push({ id: u.id, nome: u.nome, posto: atual });
    if (saida.length === 8) break;
  }
  return saida;
}

/** Nova lista de pessoas do posto ao colocar alguém: fixo fica só com ela; bancada soma. */
export function listaAoColocar(dados: Dados, postoId: number, usuarioId: number): number[] {
  const p = dados.postos.find((x) => x.id === postoId);
  if (!p || p.tipo === 'fixo') return [usuarioId];
  return [...new Set([...pessoasDoPosto(dados, postoId), usuarioId])];
}

/**
 * Aviso (decisão do dono) antes de gravar: quem entra vindo de outro posto sai de lá a partir de
 * agora, e os blocos que já fez continuam no posto antigo. Vazio = nada a avisar.
 */
export function avisosDeTroca(dados: Dados, postoId: number, novaLista: number[]): string[] {
  const atuais = pessoasDoPosto(dados, postoId);
  const avisos: string[] = [];
  for (const id of novaLista) {
    if (atuais.includes(id)) continue;
    const outro = postoAtualDe(dados, id);
    if (outro && outro.id !== postoId) {
      avisos.push(`${nomePessoa(dados, id)} sai do ${outro.nome} a partir de agora — os blocos que ela já fez continuam no ${outro.nome}.`);
    }
  }
  // Posto fixo recebendo outra pessoa: quem estava nele é substituído e fica sem posto
  const posto = dados.postos.find((p) => p.id === postoId);
  const entrou = novaLista.some((id) => !atuais.includes(id));
  if (posto?.tipo === 'fixo' && entrou) {
    for (const id of atuais) {
      if (novaLista.includes(id)) continue;
      avisos.push(`${nomePessoa(dados, id)} sai do ${posto.nome} a partir de agora e fica sem posto — os blocos que ela já fez continuam no ${posto.nome}.`);
    }
  }
  return avisos;
}

/** Tipos que o "+ Novo posto" oferece (o Sem Mont./Custom. é automático, não se cria pela tela). */
export const TIPOS_NOVO_POSTO: TipoPosto[] = ['fixo', 'bancada'];

/**
 * Tipos que um posto novo do setor aceita: o Flexível só aceita Bancada (a grade só tem coluna de
 * posto fixo em Montagem e Customização — um fixo no Flexível sumiria da agenda).
 */
export const tiposDoSetor = (setor: string): TipoPosto[] => (setor === 'F' ? ['bancada'] : TIPOS_NOVO_POSTO);

export interface FormPosto { nome: string; setor: string; tipo: string }

/** Valida o "+ Novo posto". A ordem vem depois do último posto do setor. */
export function validarNovoPosto(f: FormPosto, postos: Posto[]): { envio: Omit<Posto, 'id'> | null; erros: Erros } {
  const erros: Erros = {};
  const nome = f.nome.trim();
  if (!nome) erros.nome = 'Nome obrigatório';
  else if (nome.length > NOME_POSTO_MAX) erros.nome = `Nome com no máximo ${NOME_POSTO_MAX} caracteres`;
  if (!(f.setor in SETOR_TXT)) erros.setor = 'Escolha o setor';
  if (!(TIPOS_NOVO_POSTO as string[]).includes(f.tipo)) erros.tipo = 'Escolha o tipo';
  else if (f.setor in SETOR_TXT && !(tiposDoSetor(f.setor) as string[]).includes(f.tipo)) {
    erros.tipo = 'Posto do setor Flexível não pode ser fixo — escolha Bancada';
  }
  if (Object.keys(erros).length) return { envio: null, erros };
  const setor = f.setor as Setor;
  const ordens = postos.filter((p) => p.setor === setor).map((p) => p.ordem);
  const ordem = Math.min(ORDEM_MAX, ordens.length ? Math.max(...ordens) + 1 : 1);
  return { envio: { nome, setor, tipo: f.tipo as TipoPosto, ordem, ativo: true }, erros };
}

// ── A conferir ──
/** Horário do apontamento como o protótipo mostra: "qua 26/11, manhã" / "qua 26/11, tarde". */
export function quandoTxt(inicio: string): string {
  const h = Number(inicio.slice(11, 13));
  return `${fmtData(inicio)}, ${Number.isFinite(h) && h >= 12 ? 'tarde' : 'manhã'}`;
}

/** Texto dos itens que não são "sem posto" (estes têm a linha própria do protótipo). */
export function mensagemConferir(dados: Pick<DadosAgenda, 'usuarios'>, item: ItemConferir): string {
  const quando = fmtHorario(item.inicio);
  const servico = item.setor === 'C' ? 'customização' : 'montagem';
  const quem = nomePessoa(dados, item.usuarioId);
  switch (item.motivo) {
    case 'sem-posto':
      return `${quem} iniciou ${servico} · O.C. ${item.oc} em ${quandoTxt(item.inicio)}, mas não está em nenhum posto.`;
    case 'posto-invalido':
      return `${quem} iniciou ${servico} · O.C. ${item.oc} em ${quando}, mas está ligado a um posto que não existe mais ou ao Sem Mont./Custom. Revise o cadastro de postos.`;
    case 'sem-responsavel':
      return `Início de ${servico} · O.C. ${item.oc} em ${quando} sem responsável e sem fim no mesmo dia. Confira o apontamento na Produção.`;
    case 'fora-da-janela':
      return `${quem} iniciou ${servico} · O.C. ${item.oc} em ${quando}, fora do período que a agenda mostra (pausa aberta há mais de 30 dias ou data muito à frente). Confira o apontamento na Produção.`;
  }
}

/** Identifica um item de "A conferir" (para saber se ele continua na lista depois de gravar). */
export const chaveConferir = (i: ItemConferir): string => `${i.oc}|${i.parte}|${i.inicio}|${i.usuarioId ?? ''}`;

/** Texto do bloco que não entrou em nenhum posto. */
export function mensagemSemPosto(b: Pick<BlocoFila, 'oc' | 'setor' | 'motivo'>): string {
  if (b.motivo === 'nao-cabe') return `O.C. ${b.oc} não cabe na agenda — revise a estimativa.`;
  return `Nenhum posto de ${b.setor === 'M' ? 'Montagem' : 'Customização'} tem pessoa — cadastre uma pessoa num posto.`;
}

/** "cliente · ambiente" do pedido (vazio se o pedido sumiu da agenda). */
export function clienteAmbiente(p: PedidoAgenda | undefined): string {
  if (!p) return '';
  return p.ambiente ? `${p.cliente} · ${p.ambiente}` : p.cliente;
}

// ── Avisos do dia ──
export const CHAVE_AVISO_DIA = 'agenda.avisoDia';

/** Primeira entrada do dia? `ultimo` = dia guardado ("AAAA-MM-DD"), `hoje` = dia do servidor. */
export function deveAvisarHoje(ultimo: string | null, hoje: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(hoje) && ultimo !== hoje;
}

// ── Erros do servidor ──
/** Forma mínima do ApiError (sem importar services/api, que depende do Vite). */
interface ErroLike { status?: unknown; errors?: unknown; message?: unknown }

/** Traduz o erro de uma gravação: erros por campo (400), conflito (409), sem permissão (403) ou outro. */
export function lerErroApi(e: unknown): { campos: Erros; mensagem: string } {
  const x = (e ?? {}) as ErroLike;
  const msg = typeof x.message === 'string' && x.message ? x.message : 'Não foi possível salvar. Tente de novo.';
  if (x.status === 403) return { campos: {}, mensagem: 'Você não tem permissão para editar a agenda.' };
  if (x.status === 400 && x.errors && typeof x.errors === 'object') {
    const campos: Erros = {};
    for (const [k, v] of Object.entries(x.errors as Record<string, unknown>)) if (typeof v === 'string') campos[k] = v;
    return { campos, mensagem: Object.keys(campos).length ? Object.values(campos).join(' · ') : msg };
  }
  return { campos: {}, mensagem: msg };
}

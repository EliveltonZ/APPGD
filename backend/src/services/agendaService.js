// Agenda de Produção — funções puras (sem acesso ao banco): validação das
// entradas, planejamento do histórico de postos e montagem da resposta.
const ValidationError = require('../validation/ValidationError');
const { fmtDate, parseNaiveBR } = require('../utils/dateBR');

const SETORES = ['M', 'C', 'F'];
const TIPOS = ['fixo', 'bancada', 'avulsas'];
const MARGEM_PADRAO = 2;

const vazio = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

// Converte para inteiro; devolve NaN se não for um inteiro válido.
function paraInteiro(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? v : NaN;
  if (typeof v === 'string' && /^-?\d+$/.test(v.trim())) return Number(v.trim());
  return NaN;
}

function validarEstimativa(body, pedido) {
  const b = body || {};
  const errors = {};
  const oc = paraInteiro(b.ordemdecompra);
  if (Number.isNaN(oc) || oc <= 0 || !Number.isSafeInteger(oc)) errors.ordemdecompra = 'O.C. obrigatória';
  else if (!pedido) errors.ordemdecompra = 'Pedido não encontrado';
  else if (vazio(pedido.dataentrega)) {
    errors.prazo = 'Pedido sem data de entrega — cadastre a data no pedido antes de informar a estimativa';
  }

  const saida = { ordemdecompra: oc };
  for (const campo of ['montagem', 'paineis', 'acabamento']) {
    if (vazio(b[campo])) { saida[campo] = null; continue; }
    const n = paraInteiro(b[campo]);
    if (Number.isNaN(n) || n < 0 || n > 200) errors[campo] = 'Informe um número inteiro de 0 a 200';
    else saida[campo] = n;
  }
  if (Object.keys(errors).length) throw new ValidationError(errors);
  return saida;
}

// Dia do calendário em Brasília ("AAAA-MM-DD").
const diaBR = (d) => fmtDate(d).slice(0, 10);

// Sem data de criação conhecida, a ligação é tratada como antiga (nunca apaga histórico)
const ehDeHoje = (criadoEm, agora) => criadoEm != null && diaBR(criadoEm) === diaBR(agora);

function planejarPessoasDoPosto(entrada) {
  const { comHistorico, agora } = entrada;
  const postoId = Number(entrada.postoId);
  const ids = [...new Set((entrada.usuarioIds || []).map(Number))];
  // ids podem chegar como texto (ex.: req.params); converte para número
  const abertas = (entrada.abertas || []).map((l) => ({
    ...l, id: Number(l.id), usuarioId: Number(l.usuarioId), postoId: Number(l.postoId),
  }));
  const apagar = [];
  const fechar = [];
  const criar = [];
  const herdado = new Map(); // usuarioId -> desde herdado de ligação apagada

  // Encerra ligações abertas de pessoas que saíram deste posto ou estão em outro posto
  for (const l of abertas) {
    if (l.postoId === postoId && ids.includes(l.usuarioId)) continue; // já está no posto certo
    const estaNoPosto = l.postoId === postoId; // saiu deste posto
    if (!estaNoPosto && !ids.includes(l.usuarioId)) continue; // ligação de outro posto, de outra pessoa
    if (ehDeHoje(l.criadoEm, agora)) {
      apagar.push(l.id);
      herdado.set(l.usuarioId, l.desde);
    } else {
      fechar.push({ id: l.id, ate: agora });
    }
  }

  // "Confirmar posto" em A conferir: a nova ligação da pessoa começa no início apontado
  // (para o bloco aparecer no posto), mas só se isso não sobrepuser o histórico dela.
  const di = entrada.desdeInicio || null;
  const diUsuario = di ? Number(di.usuarioId) : null;
  if (di && ids.includes(diUsuario)) {
    const nome = entrada.nomeDesde || 'Essa pessoa';
    if (!(di.inicio instanceof Date) || Number.isNaN(di.inicio.getTime()) || di.inicio > agora) {
      throw new ValidationError({ desdeInicio: 'Início inválido' });
    }
    if (abertas.some((l) => l.usuarioId === diUsuario && l.postoId !== postoId)) {
      throw new ValidationError({ desdeInicio: `${nome} já está ligado a outro posto desde antes desse início — ajuste pelo cadastro de postos` });
    }
    const ultimoAte = entrada.ultimoAte instanceof Date ? entrada.ultimoAte : null;
    if (ultimoAte && ultimoAte > di.inicio) {
      throw new ValidationError({
        desdeInicio: `${nome} esteve em outro posto até ${fmtDate(ultimoAte).slice(0, 16)}, depois desse início — ajuste pelo cadastro de postos`,
      });
    }
    // Posto fixo é de uma pessoa só: se outra pessoa está nele (desde antes ou desde depois desse
    // início), começar a nova no passado sobreporia o período dela. Bancada aceita várias pessoas.
    const posto = entrada.posto || null;
    if (posto && posto.tipo === 'fixo') {
      const ocupante = abertas.find((l) => l.postoId === postoId && l.usuarioId !== diUsuario);
      if (ocupante) {
        const quem = (entrada.nomes && entrada.nomes.get(ocupante.usuarioId)) || `Usuário ${ocupante.usuarioId}`;
        throw new ValidationError({
          desdeInicio: `O Posto ${posto.nome} já estava com ${quem} nesse horário — tire ${quem} do posto pelo cadastro antes, ou escolha outro posto`,
        });
      }
    }
  }

  for (const usuarioId of ids) {
    if (abertas.some((l) => l.postoId === postoId && l.usuarioId === usuarioId)) continue;
    let desde;
    if (herdado.has(usuarioId)) desde = herdado.get(usuarioId);
    else if (!comHistorico.has(usuarioId)) desde = null; // primeira ligação: vale desde sempre
    else desde = di && usuarioId === diUsuario ? di.inicio : agora;
    criar.push({ usuarioId, postoId, desde });
  }
  return { apagar, fechar, criar };
}

// "desdeInicio" opcional de PUT /postos/:id/pessoas: { usuarioId, inicio: "AAAA-MM-DD HH:MM:SS" }
// (horário de Brasília). A pessoa tem que estar na lista enviada.
const RE_DATA_HORA = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;
function validarDesdeInicio(v, usuarioIds) {
  if (v === undefined || v === null) return null;
  const erro = () => new ValidationError({ desdeInicio: 'Início inválido' });
  if (typeof v !== 'object' || Array.isArray(v)) throw erro();
  const usuarioId = v.usuarioId;
  if (!Number.isInteger(usuarioId) || !(usuarioIds || []).includes(usuarioId)) throw erro();
  const m = typeof v.inicio === 'string' ? RE_DATA_HORA.exec(v.inicio) : null;
  if (!m) throw erro();
  const [, a, me, d, h, mi, se] = m.map(Number);
  // Confere se a data existe (ex.: 31/02 é recusado)
  const t = new Date(Date.UTC(a, me - 1, d, h, mi, se));
  if (t.getUTCFullYear() !== a || t.getUTCMonth() !== me - 1 || t.getUTCDate() !== d || h > 23 || mi > 59 || se > 59) throw erro();
  return { usuarioId, inicio: parseNaiveBR(v.inicio) };
}

function validarPosto(body) {
  const b = body || {};
  const errors = {};
  const nome = typeof b.nome === 'string' ? b.nome.trim() : '';
  if (!nome) errors.nome = 'Nome obrigatório';
  else if (nome.length > 60) errors.nome = 'Nome com no máximo 60 caracteres';
  if (!SETORES.includes(b.setor)) errors.setor = 'Setor inválido';
  if (!TIPOS.includes(b.tipo)) errors.tipo = 'Tipo inválido';
  let ordem = 0;
  if (!vazio(b.ordem)) {
    ordem = paraInteiro(b.ordem);
    if (Number.isNaN(ordem) || ordem < 0 || ordem > 32767) errors.ordem = 'Ordem inválida (0 a 32767)';
  }
  let ativo = true;
  if (b.ativo !== undefined) {
    if (b.ativo === true || b.ativo === 'true') ativo = true;
    else if (b.ativo === false || b.ativo === 'false') ativo = false;
    else errors.ativo = 'Ativo deve ser verdadeiro ou falso';
  }
  if (Object.keys(errors).length) throw new ValidationError(errors);
  return { nome, setor: b.setor, tipo: b.tipo, ordem, ativo };
}

function validarPessoasDoPosto(posto, usuarioIds) {
  if (!Array.isArray(usuarioIds)) throw new ValidationError({ usuarioIds: 'Lista de pessoas inválida' });
  const ids = [...new Set(usuarioIds)];
  if (ids.some((id) => !Number.isInteger(id))) throw new ValidationError({ usuarioIds: 'Pessoa inválida' });
  if (posto.tipo === 'fixo' && ids.length > 1) throw new ValidationError({ usuarioIds: 'Posto fixo aceita no máximo 1 pessoa' });
  if (posto.tipo === 'avulsas' && ids.length > 0) throw new ValidationError({ usuarioIds: 'Posto de avulsas não tem pessoas' });
  return ids;
}

function validarConfig(body) {
  const n = paraInteiro((body || {}).margemDias);
  if (Number.isNaN(n) || n < 0 || n > 20) throw new ValidationError({ margemDias: 'Informe de 0 a 20 dias úteis' });
  return { margemDias: n };
}

function apontamento(prod, etapa) {
  const p = prod || {};
  const ini = p[`${etapa}inicio`];
  const fim = p[`${etapa}fim`];
  return {
    inicio: ini ? fmtDate(ini) : null,
    fim: fim ? fmtDate(fim) : null,
    resp: p[`${etapa}resp`] ?? null,
  };
}

// "AAAA-MM-DD" a partir de DATEONLY (string) ou Date; vazio → null
function soData(v) {
  if (vazio(v)) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10); // DATEONLY vira Date em UTC
  return String(v).slice(0, 10);
}

function montarResposta({ projetos, producao, estimativas, postos, postoUsuario, usuarios, config, agora }) {
  const prodPorOc = new Map((producao || []).map((p) => [Number(p.ordemdecompra), p]));
  const pedidos = (projetos || []).map((p) => {
    const prod = prodPorOc.get(Number(p.ordemdecompra));
    return {
      oc: Number(p.ordemdecompra), // BIGINT chega como texto; ids da O.C. cabem em número
      cliente: p.tblCliente?.name ?? p.cliente ?? '',
      contrato: vazio(p.contrato) ? null : Number(p.contrato),
      numproj: p.numproj,
      ambiente: p.ambiente,
      vendedor: p.vendedor,
      lote: p.lote,
      prazo: soData(p.dataentrega),
      pendencia: p.pendencia,
      previos: {
        corte: apontamento(prod, 'corte'),
        duplagem: apontamento(prod, 'customizacao'), // "customização" do sistema = duplagem
        coladeira: apontamento(prod, 'coladeira'),
        usinagem: apontamento(prod, 'usinagem'),
      },
      montagem: apontamento(prod, 'montagem'),
      paineis: apontamento(prod, 'paineis'),
      acabamento: apontamento(prod, 'acabamento'),
    };
  });
  const margem = (config || []).find((c) => c.chave === 'margem_dias');
  const margemNum = margem ? paraInteiro(String(margem.valor)) : NaN;
  return {
    agora: fmtDate(agora),
    pedidos,
    estimativas: (estimativas || []).map((e) => ({
      oc: Number(e.ordemdecompra), montagem: e.montagem ?? null, paineis: e.paineis ?? null, acabamento: e.acabamento ?? null,
    })),
    postos: (postos || []).map((p) => ({ id: p.id, nome: p.nome, setor: p.setor, tipo: p.tipo, ordem: p.ordem, ativo: p.ativo })),
    postoUsuario: (postoUsuario || []).map((r) => ({
      usuario: r.usuarioId, posto: r.postoId,
      desde: r.desde ? fmtDate(r.desde) : null,
      ate: r.ate ? fmtDate(r.ate) : null,
    })),
    usuarios: (usuarios || []).map((u) => ({ id: u.id, nome: u.login })),
    config: { margemDias: (Number.isNaN(margemNum) || margemNum < 0 || margemNum > 20) ? MARGEM_PADRAO : margemNum },
  };
}

module.exports = {
  validarEstimativa, planejarPessoasDoPosto, validarDesdeInicio, validarPosto, validarPessoasDoPosto,
  validarConfig, montarResposta, apontamento,
};

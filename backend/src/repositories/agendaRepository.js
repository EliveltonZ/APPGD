// Agenda de Produção — acesso ao banco (só este arquivo fala com as tabelas).
const { Op } = require('sequelize');
const {
  sequelize, Projetos, Clientes, Producao, Usuario,
  AgendaPostos, AgendaPostoUsuario, AgendaEstimativa, AgendaConfig,
} = require('../client/db');
const ValidationError = require('../validation/ValidationError');
const { parseNaiveBR } = require('../utils/dateBR');

// Valor de data vindo de uma agregação (MAX): Date, ou texto "AAAA-MM-DD HH:MM:SS" de Brasília
const paraData = (v) => (v instanceof Date ? v : typeof v === 'string' && v ? parseNaiveBR(v) : null);

// Trava única de toda a atribuição de pessoas a postos da Agenda: duas pessoas
// salvando ao mesmo tempo esperam uma pela outra (evita violar o índice de
// "uma ligação aberta por pessoa"). Valor fixo escolhido para a Agenda.
const LOCK_POSTOS_AGENDA = 747301;
const travarPostos = (transaction) =>
  sequelize.query('SELECT pg_advisory_xact_lock(:k)', { replacements: { k: LOCK_POSTOS_AGENDA }, transaction });

const DIA_MS = 24 * 60 * 60 * 1000;

// Colunas de apontamento (início/fim/responsável) das 7 etapas usadas pela Agenda,
// mais as observações da produção (onde a Expedição descreve a pendência)
const ETAPAS = ['corte', 'customizacao', 'coladeira', 'usinagem', 'montagem', 'paineis', 'acabamento'];
const COLUNAS_PRODUCAO = ['ordemdecompra', ...ETAPAS.flatMap((e) => [`${e}inicio`, `${e}fim`, `${e}resp`]), 'observacoes'];

// Pedidos de projeto ainda não entregues, ou com montagem/painéis/acabamento
// concluídos nos últimos 30 dias.
async function listarProjetosDaAgenda() {
  const corte = new Date(Date.now() - 30 * DIA_MS);
  const rows = await Projetos.findAll({
    attributes: ['ordemdecompra', 'contrato', 'numproj', 'ambiente', 'vendedor', 'lote', 'dataentrega', 'pendencia', 'pronto'],
    where: {
      tipoProjeto: 'PROJETO',
      [Op.or]: [
        { entrega: null },
        { '$tblProducao.montagemfim$': { [Op.gte]: corte } },
        { '$tblProducao.paineisfim$': { [Op.gte]: corte } },
        { '$tblProducao.acabamentofim$': { [Op.gte]: corte } },
      ],
    },
    include: [
      { model: Clientes, as: 'tblCliente', attributes: ['name'], required: false },
      { model: Producao, as: 'tblProducao', attributes: COLUNAS_PRODUCAO, required: false },
    ],
    order: [['ordemdecompra', 'ASC']],
  });
  const projetos = [];
  const producao = [];
  for (const r of rows) {
    const p = r.get({ plain: true });
    if (p.tblProducao) producao.push(p.tblProducao);
    delete p.tblProducao;
    projetos.push(p);
  }
  return { projetos, producao };
}

async function listarEstimativas() {
  const rows = await AgendaEstimativa.findAll({
    attributes: ['ordemdecompra', 'montagem', 'paineis', 'acabamento'],
    order: [['ordemdecompra', 'ASC']],
  });
  return rows.map((r) => r.get({ plain: true }));
}

// Grava (cria ou atualiza) a estimativa do pedido
async function salvarEstimativa(dados, usuarioId) {
  const registro = {
    ordemdecompra: dados.ordemdecompra,
    montagem: dados.montagem,
    paineis: dados.paineis,
    acabamento: dados.acabamento,
    informadoPor: usuarioId,
    informadoEm: new Date(),
  };
  await AgendaEstimativa.upsert(registro);
  return {
    oc: registro.ordemdecompra,
    montagem: registro.montagem,
    paineis: registro.paineis,
    acabamento: registro.acabamento,
  };
}

async function listarPostos() {
  const rows = await AgendaPostos.findAll({ order: [['ordem', 'ASC'], ['id', 'ASC']] });
  return rows.map((r) => r.get({ plain: true }));
}

async function buscarPosto(id) {
  const r = await AgendaPostos.findByPk(id);
  return r ? r.get({ plain: true }) : null;
}

async function criarPosto(dados) {
  const r = await AgendaPostos.create(dados);
  return r.get({ plain: true });
}

// Devolve o posto atualizado, ou null se não existir. conferir(atual): regra do service sobre a
// mudança (pode lançar ValidationError), chamada com o posto como está no banco, dentro da trava.
async function atualizarPosto(id, dados, conferir = () => {}) {
  return sequelize.transaction(async (transaction) => {
    await travarPostos(transaction);
    const r = await AgendaPostos.findByPk(id, { transaction });
    if (!r) return null;
    conferir(r.get({ plain: true }));
    // Mudar o tipo não pode deixar o posto com pessoas demais para o novo tipo
    if (dados.tipo !== r.tipo && (dados.tipo === 'fixo' || dados.tipo === 'avulsas')) {
      const abertas = await AgendaPostoUsuario.count({ where: { postoId: id, ate: null }, transaction });
      if (dados.tipo === 'fixo' && abertas > 1) {
        throw new ValidationError({ tipo: 'Este posto tem mais de 1 pessoa — retire as pessoas até sobrar 1 antes de torná-lo fixo' });
      }
      if (dados.tipo === 'avulsas' && abertas > 0) {
        throw new ValidationError({ tipo: 'Este posto tem pessoas — retire todas antes de torná-lo de avulsas' });
      }
    }
    await r.update(dados, { transaction });
    return r.get({ plain: true });
  });
}

// Troca das pessoas de um posto, em três passos dentro da mesma transação travada
// (quem decide o que apagar/fechar/criar é o service; aqui só se lê e grava):
//   comTravaDosPostos(fn) → lerContextoDasPessoas(...) → [service planeja] → aplicarPlanoDasPessoas(...)
function comTravaDosPostos(fn) {
  return sequelize.transaction(async (transaction) => {
    await travarPostos(transaction);
    return fn(transaction);
  });
}

// Tudo o que o planejamento precisa saber do banco. desdeInicio (opcional, de A conferir):
// a nova ligação da pessoa começa no início apontado.
async function lerContextoDasPessoas(postoId, usuarioIds, desdeInicio, transaction) {
  // usuario_id não tem chave estrangeira: traz as pessoas pedidas para conferir se existem e estão ativas
  const usuarios = usuarioIds.length
    ? (await Usuario.findAll({ attributes: ['id', 'login', 'ativo'], where: { id: { [Op.in]: usuarioIds } }, transaction }))
      .map((r) => r.get({ plain: true }))
    : [];

  // Ligações abertas deste posto e das pessoas informadas (que podem estar em outro posto)
  const abertas = (await AgendaPostoUsuario.findAll({
    where: {
      ate: null,
      [Op.or]: [{ postoId }, ...(usuarioIds.length ? [{ usuarioId: { [Op.in]: usuarioIds } }] : [])],
    },
    transaction,
  })).map((r) => r.get({ plain: true }));

  // Quem já teve alguma ligação (aberta ou encerrada)
  const comHistorico = new Set();
  if (usuarioIds.length) {
    const todas = await AgendaPostoUsuario.findAll({
      attributes: ['usuarioId'],
      where: { usuarioId: { [Op.in]: usuarioIds } },
      transaction,
    });
    todas.forEach((r) => comHistorico.add(r.usuarioId));
  }

  // Para o desdeInicio: última saída de posto da pessoa (o novo "desde" não pode ser antes dela) e o nome
  let ultimoAte = null;
  let nomeDesde = null;
  let posto = null;
  let outrasFechadas = [];
  const nomes = new Map();
  if (desdeInicio) {
    ultimoAte = await AgendaPostoUsuario.max('ate', {
      where: { usuarioId: desdeInicio.usuarioId, ate: { [Op.ne]: null } },
      transaction,
    });
    const u = await Usuario.findByPk(desdeInicio.usuarioId, { attributes: ['login'], transaction });
    nomeDesde = u ? u.login : null;
    // Tipo e nome do posto e nomes de quem está ou esteve nele (para recusar sobreposição em posto fixo)
    const p = await AgendaPostos.findByPk(postoId, { attributes: ['nome', 'tipo'], transaction });
    posto = p ? { nome: p.nome, tipo: p.tipo } : null;
    if (posto && posto.tipo === 'fixo') {
      // Passagens encerradas de outras pessoas neste posto que terminaram depois do início
      outrasFechadas = (await AgendaPostoUsuario.findAll({
        attributes: ['usuarioId', 'ate'],
        where: { postoId, usuarioId: { [Op.ne]: desdeInicio.usuarioId }, ate: { [Op.gt]: desdeInicio.inicio } },
        transaction,
      })).map((r) => { const x = r.get({ plain: true }); return { usuarioId: x.usuarioId, ate: paraData(x.ate) }; });
    }
    const ocupantes = [...new Set([
      ...abertas.filter((l) => Number(l.postoId) === Number(postoId)).map((l) => Number(l.usuarioId)),
      ...outrasFechadas.map((l) => Number(l.usuarioId)),
    ])];
    if (ocupantes.length) {
      const us = await Usuario.findAll({ attributes: ['id', 'login'], where: { id: { [Op.in]: ocupantes } }, transaction });
      us.forEach((x) => nomes.set(Number(x.id), x.login));
    }
  }

  return { usuarios, abertas, comHistorico, ultimoAte: paraData(ultimoAte), nomeDesde, posto, nomes, outrasFechadas };
}

// Grava o plano do service: primeiro apaga/fecha, depois cria — senão o índice de
// "uma ligação aberta por pessoa" reclama
async function aplicarPlanoDasPessoas({ apagar, fechar, criar }, agora, transaction) {
  if (apagar.length) {
    // trava extra: só apaga ligação ainda aberta
    await AgendaPostoUsuario.destroy({ where: { id: { [Op.in]: apagar }, ate: null }, transaction });
  }
  for (const f of fechar) {
    await AgendaPostoUsuario.update({ ate: f.ate }, { where: { id: f.id, ate: null }, transaction });
  }
  for (const c of criar) {
    await AgendaPostoUsuario.create({
      usuarioId: c.usuarioId, postoId: c.postoId, desde: c.desde, ate: null, criadoEm: agora,
    }, { transaction });
  }
}

// Ligações abertas + encerradas nos últimos 60 dias
async function listarPostoUsuario() {
  const corte = new Date(Date.now() - 60 * DIA_MS);
  const rows = await AgendaPostoUsuario.findAll({
    attributes: ['usuarioId', 'postoId', 'desde', 'ate'],
    where: { [Op.or]: [{ ate: null }, { ate: { [Op.gte]: corte } }] },
    order: [['id', 'ASC']],
  });
  return rows.map((r) => r.get({ plain: true }));
}

// Pedido existente e do tipo PROJETO: { dataentrega }; senão null
async function buscarPrazoDoPedido(oc) {
  const r = await Projetos.findOne({
    attributes: ['dataentrega', 'tipoProjeto'],
    where: { ordemdecompra: oc },
  });
  if (!r || r.tipoProjeto !== 'PROJETO') return null;
  return { dataentrega: r.dataentrega };
}

// Usuários desativados entre os ids informados (só id e login)
async function listarUsuariosInativos(ids) {
  if (!ids.length) return [];
  const rows = await Usuario.findAll({
    attributes: ['id', 'login'],
    where: { id: { [Op.in]: ids }, ativo: false },
    order: [['login', 'ASC']],
  });
  return rows.map((r) => r.get({ plain: true }));
}

// Só id e login — nunca senha ou outros dados do usuário
async function listarUsuariosAtivos() {
  const rows = await Usuario.findAll({
    attributes: ['id', 'login'],
    where: { ativo: true },
    order: [['login', 'ASC']],
  });
  return rows.map((r) => r.get({ plain: true }));
}

async function lerConfig() {
  const rows = await AgendaConfig.findAll({ attributes: ['chave', 'valor'] });
  return rows.map((r) => r.get({ plain: true }));
}

async function salvarConfig({ margemDias }) {
  await AgendaConfig.upsert({ chave: 'margem_dias', valor: String(margemDias) });
  return { margemDias };
}

module.exports = {
  listarProjetosDaAgenda, listarEstimativas, salvarEstimativa,
  listarPostos, buscarPosto, criarPosto, atualizarPosto,
  comTravaDosPostos, lerContextoDasPessoas, aplicarPlanoDasPessoas, listarPostoUsuario, buscarPrazoDoPedido,
  listarUsuariosAtivos, listarUsuariosInativos, lerConfig, salvarConfig,
};

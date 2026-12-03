// Agenda de Produção — recebe a requisição, valida (service) e chama o repositório.
// Erros vão para o errorHandler via next(err) (ValidationError vira 400).
const repo = require('../repositories/agendaRepository');
const service = require('../services/agendaService');
const { UniqueConstraintError } = require('sequelize');
const { fmtDate } = require('../utils/dateBR');

const naoEncontrado = (res, msg) => res.status(404).json({ error: msg });

// Importante: PUT de posto e de estimativa substituem o registro inteiro —
// o frontend precisa enviar todos os campos.

// Salvamento simultâneo que bateu no índice único: 409 sem expor detalhes do Sequelize
function erroConflito(err) {
  if (!(err instanceof UniqueConstraintError)) return err;
  const e = new Error('Outra pessoa alterou os postos ao mesmo tempo. Recarregue a tela e tente de novo.');
  e.status = 409;
  return e;
}

module.exports = {
  // GET /api/agenda
  async obter(req, res, next) {
    try {
      const [{ projetos, producao }, estimativas, postos, postoUsuario, usuarios, config] = await Promise.all([
        repo.listarProjetosDaAgenda(),
        repo.listarEstimativas(),
        repo.listarPostos(),
        repo.listarPostoUsuario(),
        repo.listarUsuariosAtivos(),
        repo.lerConfig(),
      ]);
      // Responsáveis desativados: só o nome, para A conferir explicar por que não dá para ligar a um posto
      const inativos = await repo.listarUsuariosInativos(service.respsForaDosAtivos(producao, usuarios));
      res.json(service.montarResposta({
        projetos, producao, estimativas, postos, postoUsuario, usuarios, inativos, config, agora: new Date(),
      }));
    } catch (err) { next(err); }
  },

  // PUT /api/agenda/estimativas/:oc
  async salvarEstimativa(req, res, next) {
    try {
      const oc = Number(req.params.oc);
      const pedido = Number.isSafeInteger(oc) && oc > 0 ? await repo.buscarPrazoDoPedido(oc) : null;
      const dados = service.validarEstimativa({ ...req.body, ordemdecompra: req.params.oc }, pedido);
      res.json(await repo.salvarEstimativa(dados, Number(req.user.sub)));
    } catch (err) { next(err); }
  },

  // POST /api/agenda/postos
  async criarPosto(req, res, next) {
    try {
      const dados = service.validarPosto(req.body, { novo: true });
      res.status(201).json(await repo.criarPosto(dados));
    } catch (err) { next(err); }
  },

  // PUT /api/agenda/postos/:id
  async atualizarPosto(req, res, next) {
    try {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id)) return naoEncontrado(res, 'Posto não encontrado');
      const dados = service.validarPosto(req.body);
      const posto = await repo.atualizarPosto(id, dados, (atual) => service.validarMudancaDePosto(atual, dados));
      if (!posto) return naoEncontrado(res, 'Posto não encontrado');
      res.json(posto);
    } catch (err) { next(err); }
  },

  // PUT /api/agenda/postos/:id/pessoas
  async definirPessoas(req, res, next) {
    try {
      const id = Number(req.params.id);
      const posto = Number.isSafeInteger(id) ? await repo.buscarPosto(id) : null;
      if (!posto) return naoEncontrado(res, 'Posto não encontrado');
      const ids = service.validarPessoasDoPosto(posto, (req.body || {}).usuarioIds);
      const desdeInicio = service.validarDesdeInicio((req.body || {}).desdeInicio, ids);
      const agora = new Date();
      // Tudo numa transação com a trava dos postos: lê o banco, o service planeja, grava o plano.
      // Preserva o histórico (nunca apaga passagem encerrada).
      await repo.comTravaDosPostos(async (transaction) => {
        const ctx = await repo.lerContextoDasPessoas(id, ids, desdeInicio, transaction);
        service.conferirPessoasAtivas(ids, ctx.usuarios);
        const plano = service.planejarPessoasDoPosto({
          postoId: id, usuarioIds: ids, agora, desdeInicio,
          abertas: ctx.abertas, comHistorico: ctx.comHistorico, ultimoAte: ctx.ultimoAte, nomeDesde: ctx.nomeDesde,
          posto: ctx.posto, nomes: ctx.nomes, outrasFechadas: ctx.outrasFechadas,
        });
        await repo.aplicarPlanoDasPessoas(plano, agora, transaction);
      });
      const linhas = await repo.listarPostoUsuario();
      res.json(linhas.map((r) => ({
        usuario: r.usuarioId, posto: r.postoId,
        desde: r.desde ? fmtDate(r.desde) : null,
        ate: r.ate ? fmtDate(r.ate) : null,
      })));
    } catch (err) { next(erroConflito(err)); }
  },

  // PUT /api/agenda/config
  async salvarConfig(req, res, next) {
    try {
      const dados = service.validarConfig(req.body);
      res.json(await repo.salvarConfig(dados));
    } catch (err) { next(err); }
  },
};

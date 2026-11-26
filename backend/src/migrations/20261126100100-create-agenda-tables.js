'use strict';

// Cria as 4 tabelas da Agenda de Produção (postos, histórico de pessoas nos
// postos, estimativas por pedido e configurações) e popula os postos iniciais.
// Cada tabela nasce com RLS habilitado e sem policy (tranca a API pública do
// Supabase; o backend conecta direto).
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (t) => {
      const q = (sql) => queryInterface.sequelize.query(sql, { transaction: t });

      // ── Postos de trabalho (desativados, nunca apagados)
      await queryInterface.createTable('tblAgendaPostos', {
        id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
        nome: { type: Sequelize.STRING(60), allowNull: false },
        setor: { type: Sequelize.CHAR(1), allowNull: false }, // M, C, F
        tipo: { type: Sequelize.STRING(10), allowNull: false }, // fixo, bancada, avulsas
        ordem: { type: Sequelize.SMALLINT, allowNull: false, defaultValue: 0 },
        ativo: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      }, { transaction: t });
      await q('ALTER TABLE "tblAgendaPostos" ENABLE ROW LEVEL SECURITY;');
      // Só aceita valores válidos de setor e tipo
      await q('ALTER TABLE "tblAgendaPostos" ADD CONSTRAINT "tblAgendaPostos_setor_ck" CHECK ("setor" IN (\'M\', \'C\', \'F\'));');
      await q('ALTER TABLE "tblAgendaPostos" ADD CONSTRAINT "tblAgendaPostos_tipo_ck" CHECK ("tipo" IN (\'fixo\', \'bancada\', \'avulsas\'));');

      // ── Histórico de passagens de pessoas pelos postos
      await queryInterface.createTable('tblAgendaPostoUsuario', {
        id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
        usuario_id: { type: Sequelize.INTEGER, allowNull: false },
        posto_id: {
          type: Sequelize.INTEGER,
          allowNull: false,
          references: { model: 'tblAgendaPostos', key: 'id' },
          onDelete: 'RESTRICT',
        },
        desde: { type: Sequelize.DATE, allowNull: true }, // vazio = desde sempre
        ate: { type: Sequelize.DATE, allowNull: true },   // vazio = passagem atual
        criado_em: { type: Sequelize.DATE, allowNull: false },
      }, { transaction: t });
      await q('ALTER TABLE "tblAgendaPostoUsuario" ENABLE ROW LEVEL SECURITY;');
      // Garante no máximo 1 posto atual (ate IS NULL) por pessoa
      await q('CREATE UNIQUE INDEX "tblAgendaPostoUsuario_usuario_atual_uq" ON "tblAgendaPostoUsuario" ("usuario_id") WHERE "ate" IS NULL;');
      await q('CREATE INDEX "tblAgendaPostoUsuario_posto_id_idx" ON "tblAgendaPostoUsuario" ("posto_id");');
      await q('ALTER TABLE "tblAgendaPostoUsuario" ADD CONSTRAINT "tblAgendaPostoUsuario_periodo_ck" CHECK ("ate" IS NULL OR "desde" IS NULL OR "ate" >= "desde");');

      // ── Estimativas por pedido (em quartos de dia)
      await queryInterface.createTable('tblAgendaEstimativa', {
        ordemdecompra: { type: Sequelize.BIGINT, primaryKey: true, allowNull: false },
        montagem: { type: Sequelize.SMALLINT, allowNull: true },
        paineis: { type: Sequelize.SMALLINT, allowNull: true },
        acabamento: { type: Sequelize.SMALLINT, allowNull: true },
        informado_por: { type: Sequelize.INTEGER, allowNull: true },
        informado_em: { type: Sequelize.DATE, allowNull: false },
      }, { transaction: t });
      await q('ALTER TABLE "tblAgendaEstimativa" ENABLE ROW LEVEL SECURITY;');
      // Quartos de dia: vazio ou entre 0 e 200
      await q('ALTER TABLE "tblAgendaEstimativa" ADD CONSTRAINT "tblAgendaEstimativa_quartos_ck" CHECK (("montagem" IS NULL OR "montagem" BETWEEN 0 AND 200) AND ("paineis" IS NULL OR "paineis" BETWEEN 0 AND 200) AND ("acabamento" IS NULL OR "acabamento" BETWEEN 0 AND 200));');

      // ── Configurações da Agenda
      await queryInterface.createTable('tblAgendaConfig', {
        chave: { type: Sequelize.STRING(40), primaryKey: true, allowNull: false },
        valor: { type: Sequelize.STRING(200), allowNull: false },
      }, { transaction: t });
      await q('ALTER TABLE "tblAgendaConfig" ENABLE ROW LEVEL SECURITY;');

      // ── Dados iniciais (sem dados de cliente)
      const postos = [];
      for (let i = 1; i <= 7; i++) postos.push({ nome: `Posto M${i}`, setor: 'M', tipo: 'fixo', ordem: i, ativo: true });
      for (let i = 1; i <= 4; i++) postos.push({ nome: `Posto C${i}`, setor: 'C', tipo: 'fixo', ordem: 10 + i, ativo: true });
      postos.push({ nome: 'Bancada Livre', setor: 'F', tipo: 'bancada', ordem: 21, ativo: true });
      postos.push({ nome: 'Sem Mont./Custom.', setor: 'F', tipo: 'avulsas', ordem: 22, ativo: true });
      await queryInterface.bulkInsert('tblAgendaPostos', postos, { transaction: t });
      await queryInterface.bulkInsert('tblAgendaConfig', [{ chave: 'margem_dias', valor: '2' }], { transaction: t });
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (t) => {
      // Ordem inversa da criação (o histórico depende dos postos)
      await queryInterface.dropTable('tblAgendaConfig', { transaction: t });
      await queryInterface.dropTable('tblAgendaEstimativa', { transaction: t });
      await queryInterface.dropTable('tblAgendaPostoUsuario', { transaction: t });
      await queryInterface.dropTable('tblAgendaPostos', { transaction: t });
    });
  },
};

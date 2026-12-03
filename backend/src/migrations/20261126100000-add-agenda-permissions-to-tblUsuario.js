'use strict';

// Cria as permissões da Agenda de Produção em tblUsuario:
// agenda_ver (só consultar) e agenda_editar (alterar). Nascem desligadas
// (false) para todo mundo via defaultValue.
const COLUNAS = ['agenda_ver', 'agenda_editar'];

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (t) => {
      for (const col of COLUNAS) {
        await queryInterface.addColumn(
          'tblUsuario',
          col,
          { type: Sequelize.BOOLEAN, allowNull: true, defaultValue: false },
          { transaction: t },
        );
      }
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (t) => {
      for (const col of COLUNAS) {
        await queryInterface.removeColumn('tblUsuario', col, { transaction: t });
      }
    });
  },
};

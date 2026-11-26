const T = require('../config/tables');
// Histórico de passagens de pessoas pelos postos.
// ate = null significa a passagem atual; desde = null significa "desde sempre".
module.exports = function(sequelize, DataTypes) {
  return sequelize.define('tblAgendaPostoUsuario', {
    id: {
      autoIncrement: true,
      type: DataTypes.INTEGER,
      allowNull: false,
      primaryKey: true,
    },
    usuarioId: { type: DataTypes.INTEGER, allowNull: false, field: 'usuario_id' },
    postoId: { type: DataTypes.INTEGER, allowNull: false, field: 'posto_id' },
    desde: { type: DataTypes.DATE, allowNull: true },
    ate: { type: DataTypes.DATE, allowNull: true },
    criadoEm: { type: DataTypes.DATE, allowNull: false, field: 'criado_em' },
  }, {
    sequelize,
    tableName: T.agendaPostoUsuario.name,
    schema: 'public',
    timestamps: false,
  });
};

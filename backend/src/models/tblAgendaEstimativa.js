const T = require('../config/tables');
// Estimativas por pedido, em quartos de dia.
module.exports = function(sequelize, DataTypes) {
  return sequelize.define('tblAgendaEstimativa', {
    ordemdecompra: {
      type: DataTypes.BIGINT,
      allowNull: false,
      primaryKey: true,
    },
    montagem: { type: DataTypes.SMALLINT, allowNull: true },
    paineis: { type: DataTypes.SMALLINT, allowNull: true },
    acabamento: { type: DataTypes.SMALLINT, allowNull: true },
    informadoPor: { type: DataTypes.INTEGER, allowNull: true, field: 'informado_por' },
    informadoEm: { type: DataTypes.DATE, allowNull: false, field: 'informado_em' },
  }, {
    sequelize,
    tableName: T.agendaEstimativa.name,
    schema: 'public',
    timestamps: false,
  });
};

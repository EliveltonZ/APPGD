const T = require('../config/tables');
module.exports = function(sequelize, DataTypes) {
  return sequelize.define('tblAgendaConfig', {
    chave: {
      type: DataTypes.STRING(40),
      allowNull: false,
      primaryKey: true,
    },
    valor: { type: DataTypes.STRING(200), allowNull: false },
  }, {
    sequelize,
    tableName: T.agendaConfig.name,
    schema: 'public',
    timestamps: false,
  });
};

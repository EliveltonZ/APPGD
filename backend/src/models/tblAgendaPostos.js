const T = require('../config/tables');
module.exports = function(sequelize, DataTypes) {
  return sequelize.define('tblAgendaPostos', {
    id: {
      autoIncrement: true,
      type: DataTypes.INTEGER,
      allowNull: false,
      primaryKey: true,
    },
    nome: { type: DataTypes.STRING(60), allowNull: false },
    // M = Montagem, C = Customização, F = Fábrica
    setor: { type: DataTypes.CHAR(1), allowNull: false },
    // fixo | bancada | avulsas
    tipo: { type: DataTypes.STRING(10), allowNull: false },
    ordem: { type: DataTypes.SMALLINT, allowNull: false, defaultValue: 0 },
    ativo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  }, {
    sequelize,
    tableName: T.agendaPostos.name,
    schema: 'public',
    timestamps: false,
  });
};

const Sequelize = require('sequelize');
const T = require('../config/tables');
module.exports = function(sequelize, DataTypes) {
  return sequelize.define('tblUsuario', {
    id: {
      type: DataTypes.SMALLINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
      autoIncrementIdentity: true,
    },
    login: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    senha: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    setor: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    adicionarProjetos: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'adicionar_projetos'
    },
    producao: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false
    },
    expedicao: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false
    },
    adicionarUsuarios: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'adicionar_usuarios'
    },
    acesso: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false
    },
    definicoes: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false
    },
    pcp: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false
    },
    previsao: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false
    },
    compras: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false
    },
    ativo: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false
    },
    producaoAssistencia: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'producao_assistencia'
    },
    solicitarAssistencia: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'solicitar_assistencia'
    },
    valores: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false
    },
    dashboard: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false
    },
    camiseta: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    calca: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    sapato: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    local: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    qualidade: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false
    },
    logisticaAssistencia: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'logistica_assistencia'
    },
    novoPedido: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'novo_pedido'
    },
    editarPedido: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'editar_pedido'
    },
    excluirPedido: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'excluir_pedido'
    },
    pendencia: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false
    },
    status: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false
    },
    planejamento: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false
    },
    novaSolicitacao: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'nova_solicitacao'
    },
    password: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false
    },
    relatorios: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false
    },
    apontamento: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false
    },
    paradasMaquina: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'paradas_maquina'
    },
    paradasAdmin: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'paradas_admin'
    },
    cadastrosEquipe: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'cadastros_equipe'
    },
    cadastrosQualidade: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'cadastros_qualidade'
    },
    cadastrosComercial: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'cadastros_comercial'
    },
    cadastrosClientes: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'cadastros_clientes'
    },
    cadastrosUsuarios: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'cadastros_usuarios'
    },
    cadastrosMateriais: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'cadastros_materiais'
    },
    cadastrosLocalizacoes: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'cadastros_localizacoes'
    },
    almoxarifadoTransferencias: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'almoxarifado_transferencias'
    },
    cadastrosFornecedores: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'cadastros_fornecedores'
    },
    comprasLiberacoes: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'compras_liberacoes'
    },
    comprasNecessidades: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'compras_necessidades'
    },
    comprasConfirmar: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'compras_confirmar'
    },
    comprasPedidos: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'compras_pedidos'
    },
    almoxarifadoEstoque: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'almoxarifado_estoque'
    },
    almoxarifadoBaixas: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'almoxarifado_baixas'
    },
    almoxarifadoNotaFiscal: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'almoxarifado_nota_fiscal'
    },
    almoxarifadoAjuste: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'almoxarifado_ajuste'
    },
    almoxarifadoVinculos: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'almoxarifado_vinculos'
    },
    estoqueReservar: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'estoque_reservar'
    },
    comprasLancamentoAcessorios: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'compras_lancamento_acessorios'
    },
    fabricaSolicitacaoInterna: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'fabrica_solicitacao_interna'
    },
    agendaVer: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'agenda_ver'
    },
    agendaEditar: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
      field: 'agenda_editar'
    },
    crachaHash: {
      type: DataTypes.TEXT,
      allowNull: true,
      field: 'cracha_hash'
    }
  }, {
    sequelize,
    tableName: T.usuarios.name,
    schema: 'public',
    timestamps: false,
    indexes: [
      {
        name: "tblusuario_pkey",
        unique: true,
        fields: [
          { name: "id" },
        ]
      },
    ]
  });
};

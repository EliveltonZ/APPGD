const router = require('express').Router()
const auth   = require('../middlewares/auth')

router.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() })
})

// Rota pública — login não exige token
router.use('/auth', require('./auth'))

// Terminal de apontamento sem login (chão de fábrica) — protegido só pelo
// PIN do terminal (kioskAuth), não pelo JWT.
router.use('/apontamento-publico', require('./apontamentoPublico'))

// Todas as rotas abaixo exigem token JWT válido
router.use(auth)

router.use('/utils',        require('./utils'))
router.use('/producao',     require('./producao'))
router.use('/apontamento',  require('./apontamento'))
router.use('/previsao',     require('./previsao'))
router.use('/status',       require('./status'))
router.use('/expedicao',    require('./expedicao'))
router.use('/compras',      require('./compras'))
router.use('/pendencias',   require('./pendencias'))
router.use('/assistencias', require('./assistencias'))
router.use('/pcp',          require('./pcp'))
router.use('/projetos',     require('./projetos'))
router.use('/qualidade',    require('./qualidade'))
router.use('/pecas',        require('./pecas'))
router.use('/usuarios',     require('./usuarios'))
router.use('/valores',      require('./valores'))
router.use('/menu',         require('./menu'))
router.use('/senha',        require('./senha'))
router.use('/solicitacao',  require('./solicitacao'))
router.use('/paradas',      require('./paradas'))
router.use('/cadastros',    require('./cadastros'))
router.use('/materiais',    require('./materiais'))
router.use('/localizacoes', require('./localizacoes'))
router.use('/dashboard',      require('./dashboard'))
router.use('/preferencias',   require('./preferencias'))
router.use('/transferencias', require('./transferencias'))
router.use('/estoque',        require('./estoque'))
router.use('/fornecedores',   require('./fornecedores'))
router.use('/nota-fiscal',    require('./notaFiscal'))
router.use('/solicitacao-compras', require('./solicitacaoCompras'))
router.use('/solicitacao-interna', require('./solicitacaoInterna'))
router.use('/kiosk-pin',          require('./kioskPin'))
router.use('/cor-setor',          require('./corSetor'))
router.use('/agenda',             require('./agenda'))

// Temporária — ver comentário em routes/xmlLogisticaAnaliseTemp.js
router.use('/xml-logistica-analise-temp', require('./xmlLogisticaAnaliseTemp'))

module.exports = router

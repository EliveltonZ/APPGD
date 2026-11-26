const router = require('express').Router()
const rp = require('../middlewares/requirePermission')
const c = require('../controllers/agendaController')

// Agenda de Produção — leitura exige agenda_ver ou agenda_editar (quem edita também vê);
// qualquer escrita exige agenda_editar.
// (o token JWT já é exigido em routes/index.js)
router.get('/',                      rp.any('agenda_ver', 'agenda_editar'), c.obter)
router.put('/estimativas/:oc',       rp('agenda_editar'), c.salvarEstimativa)
router.post('/postos',               rp('agenda_editar'), c.criarPosto)
router.put('/postos/:id',            rp('agenda_editar'), c.atualizarPosto)
router.put('/postos/:id/pessoas',    rp('agenda_editar'), c.definirPessoas)
router.put('/config',                rp('agenda_editar'), c.salvarConfig)

module.exports = router

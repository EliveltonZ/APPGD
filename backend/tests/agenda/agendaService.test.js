const test = require('node:test');
const assert = require('node:assert/strict');
const s = require('../../src/services/agendaService');

const comPrazo = { dataentrega: '2026-12-10' };
test('estimativa aceita inteiros 0–200 e vazio vira null', () => {
  assert.deepEqual(s.validarEstimativa({ ordemdecompra: '123', montagem: 4, paineis: '', acabamento: 0 }, comPrazo),
    { ordemdecompra: 123, montagem: 4, paineis: null, acabamento: 0 });
});
test('estimativa recusa negativo, fracionado, texto e acima de 200', () => {
  for (const v of [-1, 1.5, 'abc', 201]) {
    assert.throws(() => s.validarEstimativa({ ordemdecompra: 1, montagem: v }, comPrazo), (e) => e.code === 'VALIDACAO' && !!e.errors.montagem);
  }
});
test('estimativa exige O.C. e pedido existente', () => {
  assert.throws(() => s.validarEstimativa({ montagem: 2 }, comPrazo), (e) => !!e.errors.ordemdecompra);
  assert.throws(() => s.validarEstimativa({ ordemdecompra: 1, montagem: 2 }, null), (e) => !!e.errors.ordemdecompra);
});
test('estimativa recusa pedido sem data de entrega', () => {
  for (const d of [null, undefined, '']) {
    assert.throws(() => s.validarEstimativa({ ordemdecompra: 1, montagem: 2 }, { dataentrega: d }), (e) => !!e.errors.prazo);
  }
});
// histórico de postos: agora = 25/11 14:00 Brasília; "ontem" = 24/11
const agora = new Date('2026-11-25T17:00:00Z');
const ontem = new Date('2026-11-24T12:00:00Z');
test('primeira ligação de uma pessoa vale desde sempre', () => {
  const r = s.planejarPessoasDoPosto({ postoId: 1, usuarioIds: [7], abertas: [], comHistorico: new Set(), agora });
  assert.deepEqual(r, { apagar: [], fechar: [], criar: [{ usuarioId: 7, postoId: 1, desde: null }] });
});
test('transferência fecha a passagem antiga agora e abre a nova agora', () => {
  const abertas = [{ id: 50, usuarioId: 7, postoId: 1, desde: null, criadoEm: ontem }];
  const r = s.planejarPessoasDoPosto({ postoId: 2, usuarioIds: [7], abertas, comHistorico: new Set([7]), agora });
  assert.deepEqual(r, { apagar: [], fechar: [{ id: 50, ate: agora }], criar: [{ usuarioId: 7, postoId: 2, desde: agora }] });
});
test('pessoa ligada a posto que já foi de outra (já encerrada) não mexe no histórico da outra', () => {
  const r = s.planejarPessoasDoPosto({ postoId: 3, usuarioIds: [7], abertas: [], comHistorico: new Set([7, 8]), agora });
  assert.deepEqual(r, { apagar: [], fechar: [], criar: [{ usuarioId: 7, postoId: 3, desde: agora }] });
});
test('mudança no mesmo dia da ligação é correção: apaga e herda o desde', () => {
  const abertas = [{ id: 51, usuarioId: 7, postoId: 1, desde: null, criadoEm: new Date('2026-11-25T11:00:00Z') }];
  const r = s.planejarPessoasDoPosto({ postoId: 2, usuarioIds: [7], abertas, comHistorico: new Set([7]), agora });
  assert.deepEqual(r, { apagar: [51], fechar: [], criar: [{ usuarioId: 7, postoId: 2, desde: null }] });
});
test('tirar a pessoa do posto encerra a passagem; quem já está no posto não muda', () => {
  const abertas = [{ id: 52, usuarioId: 7, postoId: 4, desde: null, criadoEm: ontem },
                   { id: 53, usuarioId: 8, postoId: 4, desde: null, criadoEm: ontem }];
  const r = s.planejarPessoasDoPosto({ postoId: 4, usuarioIds: [8], abertas, comHistorico: new Set([7, 8]), agora });
  assert.deepEqual(r, { apagar: [], fechar: [{ id: 52, ate: agora }], criar: [] });
});
test('posto: nome obrigatório, até 60 caracteres, setor/tipo da lista', () => {
  assert.throws(() => s.validarPosto({ nome: '', setor: 'M', tipo: 'fixo' }), (e) => !!e.errors.nome);
  assert.throws(() => s.validarPosto({ nome: 'x'.repeat(61), setor: 'M', tipo: 'fixo' }), (e) => !!e.errors.nome);
  assert.throws(() => s.validarPosto({ nome: 'P', setor: 'X', tipo: 'fixo' }), (e) => !!e.errors.setor);
});
test('posto fixo aceita no máximo 1 pessoa; avulsas nenhuma', () => {
  assert.throws(() => s.validarPessoasDoPosto({ tipo: 'fixo' }, [1, 2]));
  assert.throws(() => s.validarPessoasDoPosto({ tipo: 'avulsas' }, [1]));
  assert.deepEqual(s.validarPessoasDoPosto({ tipo: 'bancada' }, [1, 2, 2]), [1, 2]);
});
test('margem de 0 a 20 dias úteis', () => {
  assert.deepEqual(s.validarConfig({ margemDias: '3' }), { margemDias: 3 });
  assert.throws(() => s.validarConfig({ margemDias: 21 }));
});
test('montarResposta junta projeto, produção e estimativa por O.C., com cliente do cadastro', () => {
  const r = s.montarResposta({
    projetos: [{ ordemdecompra: 10, cliente: 'Antigo', tblCliente: { name: 'Cliente Teste' }, contrato: 5, numproj: '01/02',
      ambiente: 'Cozinha', vendedor: 'V', lote: 7, dataentrega: '2026-12-01', pendencia: true }],
    producao: [{ ordemdecompra: 10, montageminicio: new Date('2026-11-25T13:00:00Z'), montagemfim: null, montagemresp: 9 }],
    estimativas: [{ ordemdecompra: 10, montagem: 8, paineis: null, acabamento: 0 }],
    postos: [], postoUsuario: [], usuarios: [], config: [{ chave: 'margem_dias', valor: '2' }],
    agora: new Date('2026-11-25T15:00:00Z'),
  });
  const p = r.pedidos[0];
  assert.equal(p.cliente, 'Cliente Teste');
  assert.equal(p.numproj, '01/02');
  assert.deepEqual(p.montagem, { inicio: '2026-11-25 10:00:00', fim: null, resp: 9 });
  assert.equal(p.paineis.inicio, null);
  assert.deepEqual(r.estimativas[0], { oc: 10, montagem: 8, paineis: null, acabamento: 0 });
  assert.equal(r.config.margemDias, 2);
  assert.equal(r.agora, '2026-11-25 12:00:00');
  assert.equal(p.pronto, null);
});

test('montarResposta converte O.C. e contrato (BIGINT em texto) para número', () => {
  const r = s.montarResposta({
    projetos: [{ ordemdecompra: '10', cliente: 'X', contrato: '5' }, { ordemdecompra: '11', cliente: 'Y', contrato: null }],
    producao: [], estimativas: [{ ordemdecompra: '10', montagem: 1 }],
    postos: [], postoUsuario: [], usuarios: [], config: [], agora: new Date('2026-11-25T15:00:00Z'),
  });
  assert.strictEqual(r.pedidos[0].oc, 10);
  assert.strictEqual(r.pedidos[0].contrato, 5);
  assert.strictEqual(r.pedidos[1].contrato, null);
  assert.strictEqual(r.estimativas[0].oc, 10);
});

test('endurecimento: criadoEm ausente é tratado como antigo (fecha, nunca apaga)', () => {
  for (const criadoEm of [null, undefined]) {
    const abertas = [{ id: 60, usuarioId: 7, postoId: 1, desde: null, criadoEm }];
    const r = s.planejarPessoasDoPosto({ postoId: 2, usuarioIds: [7], abertas, comHistorico: new Set([7]), agora });
    assert.deepEqual(r.apagar, []);
    assert.deepEqual(r.fechar, [{ id: 60, ate: agora }]);
  }
});
test('endurecimento: ids em texto se comportam como números', () => {
  const abertas = [{ id: '61', usuarioId: '8', postoId: '4', desde: null, criadoEm: ontem }];
  const r = s.planejarPessoasDoPosto({ postoId: '4', usuarioIds: ['8'], abertas, comHistorico: new Set([8]), agora });
  assert.deepEqual(r, { apagar: [], fechar: [], criar: [] });
});
test('endurecimento: ativo só aceita booleano ou "true"/"false"', () => {
  assert.equal(s.validarPosto({ nome: 'P', setor: 'M', tipo: 'fixo', ativo: 'false' }).ativo, false);
  for (const v of [1, 'sim', null, 0]) {
    assert.throws(() => s.validarPosto({ nome: 'P', setor: 'M', tipo: 'fixo', ativo: v }), (e) => !!e.errors.ativo);
  }
});
test('endurecimento: usuarioIds que não é lista vira erro de validação', () => {
  for (const v of [undefined, null, '1', { a: 1 }]) {
    assert.throws(() => s.validarPessoasDoPosto({ tipo: 'bancada' }, v), (e) => e.code === 'VALIDACAO' && !!e.errors.usuarioIds);
  }
});
test('endurecimento: limites de ordem e O.C.', () => {
  assert.throws(() => s.validarPosto({ nome: 'P', setor: 'M', tipo: 'fixo', ordem: 32768 }), (e) => !!e.errors.ordem);
  assert.equal(s.validarPosto({ nome: 'P', setor: 'M', tipo: 'fixo', ordem: 32767 }).ordem, 32767);
  assert.throws(() => s.validarEstimativa({ ordemdecompra: 2 ** 60, montagem: 1 }, comPrazo), (e) => !!e.errors.ordemdecompra);
  assert.throws(() => s.validarEstimativa({ ordemdecompra: 0, montagem: 1 }, comPrazo), (e) => !!e.errors.ordemdecompra);
});
test('endurecimento: margem salva fora de 0–20 volta ao padrão 2', () => {
  const base = { projetos: [], producao: [], estimativas: [], postos: [], postoUsuario: [], usuarios: [], agora };
  assert.equal(s.montarResposta({ ...base, config: [{ chave: 'margem_dias', valor: '99' }] }).config.margemDias, 2);
  assert.equal(s.montarResposta({ ...base, config: [{ chave: 'margem_dias', valor: '5' }] }).config.margemDias, 5);
});

// "Confirmar posto" de A conferir: nova ligação desde o início apontado (agora = 25/11 14:00 Brasília)
const inicio = new Date('2026-11-20T12:10:00Z'); // 20/11 09:10 Brasília
test('desdeInicio: com histórico e início depois da última saída → desde = início', () => {
  const r = s.planejarPessoasDoPosto({
    postoId: 2, usuarioIds: [7], abertas: [], comHistorico: new Set([7]), agora,
    desdeInicio: { usuarioId: 7, inicio }, ultimoAte: new Date('2026-11-10T20:00:00Z'),
  });
  assert.deepEqual(r, { apagar: [], fechar: [], criar: [{ usuarioId: 7, postoId: 2, desde: inicio }] });
});
test('desdeInicio: início antes da última saída de posto (sobrepõe o histórico) → erro', () => {
  assert.throws(() => s.planejarPessoasDoPosto({
    postoId: 2, usuarioIds: [7], abertas: [], comHistorico: new Set([7]), agora,
    desdeInicio: { usuarioId: 7, inicio }, ultimoAte: new Date('2026-11-21T12:00:00Z'), nomeDesde: 'pessoa1',
  }), (e) => e.code === 'VALIDACAO' && /^pessoa1 esteve em outro posto até 2026-11-21 09:00/.test(e.errors.desdeInicio));
});
test('desdeInicio: pessoa com ligação aberta em outro posto → erro (não reescreve o histórico)', () => {
  const abertas = [{ id: 70, usuarioId: 7, postoId: 1, desde: null, criadoEm: ontem }];
  assert.throws(() => s.planejarPessoasDoPosto({
    postoId: 2, usuarioIds: [7], abertas, comHistorico: new Set([7]), agora, desdeInicio: { usuarioId: 7, inicio }, nomeDesde: 'pessoa1',
  }), (e) => e.errors.desdeInicio === 'pessoa1 já está ligado a outro posto desde antes desse início — ajuste pelo cadastro de postos');
});
test('desdeInicio: sem histórico continua desde sempre (null)', () => {
  const r = s.planejarPessoasDoPosto({
    postoId: 2, usuarioIds: [7], abertas: [], comHistorico: new Set(), agora, desdeInicio: { usuarioId: 7, inicio },
  });
  assert.deepEqual(r.criar, [{ usuarioId: 7, postoId: 2, desde: null }]);
});
test('desdeInicio: início no futuro → erro; outras pessoas da lista usam agora', () => {
  assert.throws(() => s.planejarPessoasDoPosto({
    postoId: 2, usuarioIds: [7], abertas: [], comHistorico: new Set([7]), agora,
    desdeInicio: { usuarioId: 7, inicio: new Date('2026-11-26T12:00:00Z') },
  }), (e) => !!e.errors.desdeInicio);
  const r = s.planejarPessoasDoPosto({
    postoId: 4, usuarioIds: [7, 8], abertas: [], comHistorico: new Set([7, 8]), agora, desdeInicio: { usuarioId: 7, inicio },
  });
  assert.deepEqual(r.criar, [{ usuarioId: 7, postoId: 4, desde: inicio }, { usuarioId: 8, postoId: 4, desde: agora }]);
});
test('validarDesdeInicio: formato estrito, pessoa da lista, horário de Brasília', () => {
  assert.equal(s.validarDesdeInicio(undefined, [7]), null);
  assert.equal(s.validarDesdeInicio(null, [7]), null);
  const v = s.validarDesdeInicio({ usuarioId: 7, inicio: '2026-11-20 09:10:00' }, [7]);
  assert.equal(v.usuarioId, 7);
  assert.equal(v.inicio.toISOString(), '2026-11-20T12:10:00.000Z');
  for (const ruim of [
    'x', [], { usuarioId: 8, inicio: '2026-11-20 09:10:00' }, { usuarioId: '7', inicio: '2026-11-20 09:10:00' },
    { usuarioId: 7, inicio: '2026-11-20T09:10:00' }, { usuarioId: 7, inicio: '2026-02-31 09:10:00' },
    { usuarioId: 7, inicio: '2026-11-20 25:10:00' }, { usuarioId: 7, inicio: 20261120 }, { usuarioId: 7 },
  ]) {
    assert.throws(() => s.validarDesdeInicio(ruim, [7]), (e) => e.code === 'VALIDACAO' && !!e.errors.desdeInicio, JSON.stringify(ruim));
  }
});

test('desdeInicio: posto fixo ocupado por outra pessoa (desde antes ou depois do início) → erro', () => {
  for (const desde of [null, new Date('2026-11-01T12:00:00Z'), new Date('2026-11-22T12:00:00Z')]) {
    const abertas = [{ id: 80, usuarioId: 8, postoId: 2, desde, criadoEm: ontem }];
    assert.throws(() => s.planejarPessoasDoPosto({
      postoId: 2, usuarioIds: [7], abertas, comHistorico: new Set([7, 8]), agora,
      desdeInicio: { usuarioId: 7, inicio }, posto: { nome: 'M2', tipo: 'fixo' }, nomes: new Map([[8, 'pessoa2']]),
    }), (e) => e.errors.desdeInicio === 'O Posto M2 já estava com pessoa2 nesse horário — tire pessoa2 do posto pelo cadastro antes, ou escolha outro posto');
  }
});
test('desdeInicio: bancada ocupada aceita (várias pessoas ao mesmo tempo)', () => {
  const abertas = [{ id: 81, usuarioId: 8, postoId: 4, desde: null, criadoEm: ontem }];
  const r = s.planejarPessoasDoPosto({
    postoId: 4, usuarioIds: [8, 7], abertas, comHistorico: new Set([7, 8]), agora,
    desdeInicio: { usuarioId: 7, inicio }, posto: { nome: 'Bancada Livre', tipo: 'bancada' }, nomes: new Map([[8, 'pessoa2']]),
  });
  assert.deepEqual(r, { apagar: [], fechar: [], criar: [{ usuarioId: 7, postoId: 4, desde: inicio }] });
});
test('desdeInicio: posto fixo vago aceita', () => {
  const r = s.planejarPessoasDoPosto({
    postoId: 2, usuarioIds: [7], abertas: [], comHistorico: new Set([7]), agora,
    desdeInicio: { usuarioId: 7, inicio }, posto: { nome: 'M2', tipo: 'fixo' },
  });
  assert.deepEqual(r.criar, [{ usuarioId: 7, postoId: 2, desde: inicio }]);
});

// ── Correções da revisão final ──
test('posto: setor Flexível não aceita tipo fixo (sumiria da grade); bancada aceita', () => {
  assert.throws(() => s.validarPosto({ nome: 'F1', setor: 'F', tipo: 'fixo' }), (e) => e.code === 'VALIDACAO' && !!e.errors.tipo);
  assert.equal(s.validarPosto({ nome: 'F1', setor: 'F', tipo: 'bancada' }).tipo, 'bancada');
  assert.equal(s.validarPosto({ nome: 'M1', setor: 'M', tipo: 'fixo' }).tipo, 'fixo');
});
test('posto: novo posto não pode ser do tipo Sem Mont./Custom.; o cadastrado continua editável', () => {
  assert.throws(() => s.validarPosto({ nome: 'X', setor: 'F', tipo: 'avulsas' }, { novo: true }), (e) => !!e.errors.tipo);
  assert.equal(s.validarPosto({ nome: 'Sem Mont./Custom.', setor: 'F', tipo: 'avulsas' }).tipo, 'avulsas');
});
test('posto Sem Mont./Custom. não pode ser desativado nem mudar de tipo', () => {
  const av = { id: 9, tipo: 'avulsas', ativo: true };
  assert.throws(() => s.validarMudancaDePosto(av, { tipo: 'avulsas', ativo: false }), (e) => e.code === 'VALIDACAO' && !!e.errors.ativo);
  assert.throws(() => s.validarMudancaDePosto(av, { tipo: 'bancada', ativo: true }), (e) => !!e.errors.tipo);
  assert.doesNotThrow(() => s.validarMudancaDePosto(av, { tipo: 'avulsas', ativo: true }));
  // Outros postos podem ser desativados
  assert.doesNotThrow(() => s.validarMudancaDePosto({ id: 1, tipo: 'fixo', ativo: true }, { tipo: 'fixo', ativo: false }));
});
test('apontamento: responsável 0 (padrão da tblProducao) vira "ninguém"', () => {
  assert.equal(s.apontamento({ montageminicio: new Date('2026-11-25T13:00:00Z'), montagemresp: 0 }, 'montagem').resp, null);
  assert.equal(s.apontamento({ montagemresp: '0' }, 'montagem').resp, null);
  assert.equal(s.apontamento({ montagemresp: null }, 'montagem').resp, null);
  assert.equal(s.apontamento({ montagemresp: 7 }, 'montagem').resp, 7);
  assert.equal(s.apontamento({ montagemresp: '7' }, 'montagem').resp, 7);
  assert.equal(s.apontamento(undefined, 'montagem').resp, null);
});
test('pessoa desativada: mensagem com o nome e o caminho para reativar', () => {
  assert.throws(() => s.conferirPessoasAtivas([7], [{ id: 7, login: 'pessoa1', ativo: false }]),
    (e) => e.errors.usuarioIds === 'pessoa1 está desativado no sistema — reative em Cadastros → Usuários para ligar a um posto');
  assert.throws(() => s.conferirPessoasAtivas([7, 8], [{ id: 7, login: 'pessoa1', ativo: true }]), (e) => e.errors.usuarioIds === 'Pessoa inválida');
  assert.doesNotThrow(() => s.conferirPessoasAtivas([7], [{ id: '7', login: 'pessoa1', ativo: true }]));
  assert.doesNotThrow(() => s.conferirPessoasAtivas([], []));
});
test('responsáveis fora dos ativos: ignora 0 e quem está ativo', () => {
  const prod = [{ montagemresp: 7, paineisresp: 0, acabamentoresp: 9 }, { montagemresp: 9, paineisresp: null, acabamentoresp: 8 }];
  assert.deepEqual(s.respsForaDosAtivos(prod, [{ id: 8 }]).sort(), [7, 9]);
  const r = s.montarResposta({ projetos: [], producao: [], estimativas: [], postos: [], postoUsuario: [], usuarios: [],
    inativos: [{ id: 7, login: 'pessoa1' }], config: [], agora });
  assert.deepEqual(r.usuariosInativos, [{ id: 7, nome: 'pessoa1' }]);
});
test('desdeInicio: posto fixo com passagem encerrada de outra pessoa depois do início → erro', () => {
  const base = {
    postoId: 2, usuarioIds: [7], abertas: [], comHistorico: new Set([7, 8]), agora,
    desdeInicio: { usuarioId: 7, inicio }, posto: { nome: 'M2', tipo: 'fixo' }, nomes: new Map([[8, 'pessoa2']]),
  };
  assert.throws(() => s.planejarPessoasDoPosto({ ...base, outrasFechadas: [{ usuarioId: 8, ate: new Date('2026-11-22T12:00:00Z') }] }),
    (e) => e.errors.desdeInicio === 'O Posto M2 esteve com pessoa2 até 2026-11-22 09:00, depois desse início — escolha outro posto ou ajuste pelo cadastro de postos');
  // Encerrada antes do início: não sobrepõe, aceita
  const r = s.planejarPessoasDoPosto({ ...base, outrasFechadas: [{ usuarioId: 8, ate: new Date('2026-11-19T12:00:00Z') }] });
  assert.deepEqual(r.criar, [{ usuarioId: 7, postoId: 2, desde: inicio }]);
  // Bancada aceita várias pessoas: não confere
  const b = s.planejarPessoasDoPosto({ ...base, posto: { nome: 'Bancada', tipo: 'bancada' },
    outrasFechadas: [{ usuarioId: 8, ate: new Date('2026-11-22T12:00:00Z') }] });
  assert.deepEqual(b.criar, [{ usuarioId: 7, postoId: 2, desde: inicio }]);
});

test('montarResposta: texto da pendência vem das observações da produção, só com a pendência marcada', () => {
  const base = { estimativas: [], postos: [], postoUsuario: [], usuarios: [], config: [], agora: new Date('2026-11-25T15:00:00Z') };
  const proj = (oc, pendencia) => ({ ordemdecompra: oc, tblCliente: { name: 'Cliente Teste' }, ambiente: 'Cozinha', dataentrega: '2026-12-01', pendencia, pronto: oc === 1 ? '2026-11-20' : null });
  const r = s.montarResposta({
    ...base,
    projetos: [proj(1, true), proj(2, false), proj(3, true), proj(4, true)],
    producao: [
      { ordemdecompra: 1, observacoes: '  Lateral danificada, aguardando peça  ' },
      { ordemdecompra: 2, observacoes: 'Anotação qualquer' },
      { ordemdecompra: 3, observacoes: '   ' },
    ],
  });
  assert.deepEqual(r.pedidos.map((p) => p.pendenciaTxt), ['Lateral danificada, aguardando peça', null, null, null]);
  assert.deepEqual(r.pedidos.map((p) => p.pronto), ['2026-11-20', null, null, null]);
});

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
});

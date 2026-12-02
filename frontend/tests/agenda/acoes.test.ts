import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { DadosAgenda, Posto } from '../../src/features/agenda/engine/tipos.ts';
import type { ItemConferir } from '../../src/features/agenda/engine/apontamentos.ts';
import {
  avisosDeTroca, candidatosDoPosto, deveAvisarHoje, lerDias, lerErroApi, passoDias, lerMargem, listaAoColocar,
  chaveConferir, mensagemConferir, mensagemSemPosto, paraCampo, passamTxt, pessoasDoPosto, postoAtualDe, postosOrdenados,
  nomePessoa, pessoaDesativadaTxt, quandoTxt, tiposDoSetor, validarEstimativa, validarNovoPosto,
} from '../../src/features/agenda/acoes.ts';

const posto = (id: number, nome: string, setor: Posto['setor'], tipo: Posto['tipo'], ordem = id, ativo = true): Posto =>
  ({ id, nome, setor, tipo, ordem, ativo });

// 1 = M1 (Pessoa 1), 2 = M2 (vago), 3 = C1 (Pessoa 2), 4 = Bancada (Pessoa 3), 5 = Sem Mont./Custom.
function dados(): Pick<DadosAgenda, 'postos' | 'postoUsuario' | 'usuarios'> {
  return {
    postos: [posto(3, 'C1', 'C', 'fixo', 1), posto(1, 'M1', 'M', 'fixo', 1), posto(2, 'M2', 'M', 'fixo', 2),
      posto(4, 'Bancada Livre', 'F', 'bancada', 1), posto(5, 'Sem Mont./Custom.', 'F', 'avulsas', 2)],
    postoUsuario: [
      { usuario: 10, posto: 1, desde: null, ate: null },
      { usuario: 11, posto: 3, desde: '2026-10-01 08:00:00', ate: null },
      { usuario: 11, posto: 2, desde: null, ate: '2026-10-01 08:00:00' }, // passagem antiga, já fechada
      { usuario: 12, posto: 4, desde: null, ate: null },
    ],
    usuarios: [{ id: 10, nome: 'Pessoa 1' }, { id: 11, nome: 'Pessoa 2' }, { id: 12, nome: 'Pessoa 3' }, { id: 13, nome: 'Pessoa 4' }, { id: 130, nome: 'Pessoa 5' }],
  };
}

test('lerDias: dias de ¼ em ¼ viram quartos; vazio é null; recusa lixo e mais de 50 dias', () => {
  assert.deepEqual(lerDias(''), { quartos: null });
  assert.deepEqual(lerDias('  '), { quartos: null });
  assert.deepEqual(lerDias('1'), { quartos: 4 });
  assert.deepEqual(lerDias('0,25'), { quartos: 1 });
  assert.deepEqual(lerDias('1.5'), { quartos: 6 });
  assert.deepEqual(lerDias('0'), { quartos: 0 });
  assert.deepEqual(lerDias('0,3'), { quartos: 1 }); // arredonda ao ¼ mais próximo, como o protótipo
  assert.deepEqual(lerDias('50'), { quartos: 200 });
  for (const ruim of ['-1', 'abc', '1e2', '1,5,5', '50,25', '9999']) assert.ok('erro' in lerDias(ruim), ruim);
});

test('paraCampo: quartos → dias no campo', () => {
  assert.equal(paraCampo(null), '');
  assert.equal(paraCampo(undefined), '');
  assert.equal(paraCampo(6), '1,5');
  assert.equal(paraCampo(0), '0');
});

test('validarEstimativa: envia os três campos; vazio = null; erro por campo', () => {
  const r = validarEstimativa({ montagem: '2', paineis: '', acabamento: '0,5' });
  assert.deepEqual(r, { envio: { montagem: 8, paineis: null, acabamento: 2 }, erros: {}, tudoZerado: false });
  const e = validarEstimativa({ montagem: 'x', paineis: '1', acabamento: '-2' });
  assert.equal(e.envio, null);
  assert.deepEqual(Object.keys(e.erros).sort(), ['acabamento', 'montagem']);
});

test('validarEstimativa: zero ou vazio nos três pede confirmação e grava 0 nos três', () => {
  for (const campos of [{ montagem: '', paineis: '', acabamento: '' }, { montagem: '0', paineis: '', acabamento: '0' }]) {
    const r = validarEstimativa(campos);
    assert.equal(r.tudoZerado, true);
    assert.deepEqual(r.envio, { montagem: 0, paineis: 0, acabamento: 0 });
  }
});

test('lerMargem: inteiro de 0 a 10, como o protótipo', () => {
  assert.equal(lerMargem('3'), 3);
  assert.equal(lerMargem(''), 0);
  assert.equal(lerMargem('abc'), 0);
  assert.equal(lerMargem('-4'), 0);
  assert.equal(lerMargem('25'), 10);
  assert.equal(lerMargem('2.7'), 2);
});

test('passamTxt: singular, plural e zero', () => {
  assert.equal(passamTxt(0), '');
  assert.equal(passamTxt(1), '1 bloco passa do prazo');
  assert.equal(passamTxt(4), '4 blocos passam do prazo');
});

test('pessoasDoPosto e postoAtualDe usam só passagens abertas', () => {
  const d = dados();
  assert.deepEqual(pessoasDoPosto(d, 1), [10]);
  assert.deepEqual(pessoasDoPosto(d, 2), []);
  assert.equal(postoAtualDe(d, 11)?.nome, 'C1');
  assert.equal(postoAtualDe(d, 13), null);
});

test('postosOrdenados: Montagem, Customização, Flexível e ordem', () => {
  assert.deepEqual(postosOrdenados(dados().postos).map((p) => p.id), [1, 2, 3, 4, 5]);
});

test('candidatosDoPosto: fixo aceita quem não é da bancada; bancada só quem está sem posto', () => {
  const d = dados();
  assert.deepEqual(candidatosDoPosto(d, 2, '').map((x) => x.id), []); // busca vazia → nada
  // M2 (fixo): Pessoa 1 (M1), Pessoa 2 (C1), Pessoas 4 e 5 (sem posto); Pessoa 3 está na bancada → fora
  assert.deepEqual(candidatosDoPosto(d, 2, 'pessoa').map((x) => x.id), [10, 11, 13, 130]);
  assert.deepEqual(candidatosDoPosto(d, 2, 'pessoa 5').map((x) => x.id), [130]); // parte do nome
  assert.deepEqual(candidatosDoPosto(d, 1, 'pessoa 1').map((x) => x.id), []); // Pessoa 1 já está no M1
  assert.deepEqual(candidatosDoPosto(d, 4, 'pessoa').map((x) => x.id), [13, 130]); // bancada: só sem posto
  assert.deepEqual(candidatosDoPosto(d, 2, '13').map((x) => x.id), [13, 130]); // busca por ID
});

test('listaAoColocar: fixo troca a pessoa; bancada soma', () => {
  const d = dados();
  assert.deepEqual(listaAoColocar(d, 1, 13), [13]);
  assert.deepEqual(listaAoColocar(d, 4, 13), [12, 13]);
});

test('avisosDeTroca: avisa quem sai de outro posto (texto do dono); sem posto não avisa', () => {
  const d = dados();
  assert.deepEqual(avisosDeTroca(d, 2, [10]), [
    'Pessoa 1 sai do M1 a partir de agora — os blocos que ela já fez continuam no M1.',
  ]);
  assert.deepEqual(avisosDeTroca(d, 2, [13]), []);
  assert.deepEqual(avisosDeTroca(d, 1, [10]), []); // já está no posto
});

test('validarNovoPosto: obrigatórios, limite de 60 e ordem depois do último do setor', () => {
  const ps = dados().postos;
  assert.deepEqual(validarNovoPosto({ nome: '  M3 ', setor: 'M', tipo: 'fixo' }, ps).envio,
    { nome: 'M3', setor: 'M', tipo: 'fixo', ordem: 3, ativo: true });
  const r = validarNovoPosto({ nome: 'x'.repeat(61), setor: 'Z', tipo: 'outro' }, ps);
  assert.equal(r.envio, null);
  assert.deepEqual(Object.keys(r.erros).sort(), ['nome', 'setor', 'tipo']);
  assert.ok(validarNovoPosto({ nome: ' ', setor: 'C', tipo: 'fixo' }, ps).erros.nome);
});

test('quandoTxt: manhã antes do meio-dia, tarde depois', () => {
  assert.equal(quandoTxt('2026-11-26 09:10:00'), 'qui 26/11, manhã');
  assert.equal(quandoTxt('2026-11-26 13:00:00'), 'qui 26/11, tarde');
});

test('mensagemConferir: um texto claro por motivo', () => {
  const d = dados();
  const item = (motivo: ItemConferir['motivo'], usuarioId: number | null = 13): ItemConferir =>
    ({ oc: 501, setor: 'C', parte: 'paineis', usuarioId, inicio: '2026-11-26 09:10:00', motivo });
  assert.equal(mensagemConferir(d, item('sem-posto')), 'Pessoa 4 iniciou customização · O.C. 501 em qui 26/11, manhã, mas não está em nenhum posto.');
  assert.match(mensagemConferir(d, item('posto-invalido')), /^Pessoa 4 iniciou customização · O\.C\. 501 .*Revise o cadastro de postos\.$/);
  assert.match(mensagemConferir(d, item('sem-responsavel', null)), /^Início de customização · O\.C\. 501 .*sem responsável/);
  assert.match(mensagemConferir(d, item('fora-da-janela')), /fora do período que a agenda mostra/);
});

test('mensagemSemPosto: sem pessoa por setor; não cabe', () => {
  assert.equal(mensagemSemPosto({ oc: 7, setor: 'M', motivo: 'sem-pessoa' }), 'Nenhum posto de Montagem tem pessoa — cadastre uma pessoa num posto.');
  assert.equal(mensagemSemPosto({ oc: 7, setor: 'C', motivo: 'sem-pessoa' }), 'Nenhum posto de Customização tem pessoa — cadastre uma pessoa num posto.');
  assert.equal(mensagemSemPosto({ oc: 7, setor: 'C', motivo: 'nao-cabe' }), 'O.C. 7 não cabe na agenda — revise a estimativa.');
});

test('deveAvisarHoje: uma vez por dia', () => {
  assert.equal(deveAvisarHoje(null, '2026-11-26'), true);
  assert.equal(deveAvisarHoje('2026-11-25', '2026-11-26'), true);
  assert.equal(deveAvisarHoje('2026-11-26', '2026-11-26'), false);
  assert.equal(deveAvisarHoje(null, ''), false); // dia do servidor inválido: não avisa
});

test('lerErroApi: 403, 400 com campos, 409 e outros', () => {
  assert.equal(lerErroApi({ status: 403, message: 'Forbidden' }).mensagem, 'Você não tem permissão para editar a agenda.');
  const r = lerErroApi({ status: 400, message: 'Dados inválidos', errors: { prazo: 'Pedido sem data de entrega', x: 3 } });
  assert.deepEqual(r.campos, { prazo: 'Pedido sem data de entrega' });
  assert.equal(lerErroApi({ status: 409, message: 'Posto já existe' }).mensagem, 'Posto já existe');
  assert.equal(lerErroApi(new Error('falhou')).mensagem, 'falhou');
  assert.equal(lerErroApi(null).mensagem, 'Não foi possível salvar. Tente de novo.');
});

test('avisosDeTroca: posto fixo com outra pessoa avisa quem é substituído; tirar pelo × não avisa', () => {
  const d = dados();
  assert.deepEqual(avisosDeTroca(d, 1, [13]), [
    'Pessoa 1 sai do M1 a partir de agora e fica sem posto — os blocos que ela já fez continuam no M1.',
  ]);
  // Pessoa 2 (C1) vai para o M1 no lugar da Pessoa 1: dois avisos
  assert.equal(avisosDeTroca(d, 1, [11]).length, 2);
  assert.deepEqual(avisosDeTroca(d, 1, []), []); // só tirou
  assert.deepEqual(avisosDeTroca(d, 4, [12, 13]), []); // bancada soma, ninguém sai
});

test('validarNovoPosto: o Sem Mont./Custom. (avulsas) não se cria pela tela', () => {
  assert.ok(validarNovoPosto({ nome: 'X', setor: 'F', tipo: 'avulsas' }, dados().postos).erros.tipo);
  assert.equal(validarNovoPosto({ nome: 'X', setor: 'F', tipo: 'bancada' }, dados().postos).envio?.tipo, 'bancada');
});

test('chaveConferir: mesma O.C., parte, início e pessoa', () => {
  const a: ItemConferir = { oc: 1, setor: 'M', parte: 'montagem', usuarioId: 7, inicio: '2026-11-20 09:10:00', motivo: 'sem-posto' };
  assert.equal(chaveConferir(a), chaveConferir({ ...a }));
  assert.notEqual(chaveConferir(a), chaveConferir({ ...a, inicio: '2026-11-20 09:11:00' }));
  assert.equal(chaveConferir({ ...a, usuarioId: null }), '1|montagem|2026-11-20 09:10:00|');
});

test('validarNovoPosto: setor Flexível não aceita posto fixo (sumiria da grade); só Bancada', () => {
  const ps = dados().postos;
  const r = validarNovoPosto({ nome: 'F2', setor: 'F', tipo: 'fixo' }, ps);
  assert.equal(r.envio, null);
  assert.equal(r.erros.tipo, 'Posto do setor Flexível não pode ser fixo — escolha Bancada');
  assert.equal(validarNovoPosto({ nome: 'F2', setor: 'F', tipo: 'bancada' }, ps).envio?.tipo, 'bancada');
  assert.ok(validarNovoPosto({ nome: 'X', setor: 'F', tipo: 'avulsas' }, ps).erros.tipo, 'Sem Mont./Custom. não se cria');
  assert.deepEqual(tiposDoSetor('F'), ['bancada']);
  assert.deepEqual(tiposDoSetor('M'), ['fixo', 'bancada']);
});

test('pessoa desativada: nome vem da lista de inativos e a mensagem explica como reativar', () => {
  const d = { ...dados(), usuariosInativos: [{ id: 77, nome: 'Pessoa 77' }] };
  assert.equal(nomePessoa(d, 77), 'Pessoa 77');
  assert.equal(pessoaDesativadaTxt(d, 77), 'Pessoa 77 está desativado no sistema — reative em Cadastros → Usuários para ligar a um posto.');
  assert.equal(pessoaDesativadaTxt(dados(), 78), 'Usuário 78 está desativado no sistema — reative em Cadastros → Usuários para ligar a um posto.');
  assert.equal(pessoaDesativadaTxt(d, 10), null); // ativa
  assert.equal(pessoaDesativadaTxt(d, null), null); // sem responsável
});

test('passoDias: ▲▼ somam ou tiram ¼ de dia, com vírgula, sem passar de 0 nem de 50 dias', () => {
  assert.equal(passoDias('', 1), '0,25');
  assert.equal(passoDias('2,5', 1), '2,75');
  assert.equal(passoDias('1.5', -1), '1,25');
  assert.equal(passoDias('0', -1), '0');
  assert.equal(passoDias('50', 1), '50');
  assert.equal(passoDias('1..2', 1), null);
});

test('lerDias aceita vírgula', () => {
  assert.deepEqual(lerDias('2,5'), { quartos: 10 });
});

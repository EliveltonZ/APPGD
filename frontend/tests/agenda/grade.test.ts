import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { DadosAgenda, PedidoAgenda, Estimativa, Apontamento, PostoUsuario } from '../../src/features/agenda/engine/tipos.ts';
import { Q, criarCalendario } from '../../src/features/agenda/engine/calendario.ts';
import { montarAgenda } from '../../src/features/agenda/engine/montar.ts';
import {
  contarForaDaGrade, diaMes, diaNoTopo, foraDaGrade, foraDaGradeTxt, infoDia, larguraBase, limitarZoom, montarColunas, montarDesenhos, montarLinhas,
  trechoDoTexto, trechos, ALTURA_PARADO,
} from '../../src/features/agenda/grade.ts';

// Postos: 1 = M1 (pessoa 1), 2 = M2 (vago), 3 = C1 (pessoa 3), 4 = Bancada (pessoas 5 e 4), 5 = Sem Mont./Custom., 6 = M3 inativo
const M1 = 1, M2 = 2, C1 = 3, BANCADA = 4, AVULSAS = 5, M3 = 6;

const vazio = (): Apontamento => ({ inicio: null, fim: null, resp: null });
const ap = (inicio: string | null, fim: string | null, resp: number | null): Apontamento => ({ inicio, fim, resp });

function pedido(oc: number, over: Partial<PedidoAgenda> = {}): PedidoAgenda {
  return {
    oc, cliente: `Cliente Teste ${oc}`, contrato: null, numproj: null, ambiente: 'Cozinha', vendedor: null,
    lote: null, prazo: '2026-12-15', pendencia: false,
    previos: { corte: vazio(), duplagem: vazio(), coladeira: vazio(), usinagem: vazio() },
    montagem: vazio(), paineis: vazio(), acabamento: vazio(),
    ...over,
  };
}
const est = (oc: number, montagem: number | null, paineis: number | null = null, acabamento: number | null = null): Estimativa =>
  ({ oc, montagem, paineis, acabamento });
const passagem = (usuario: number, posto: number, desde: string | null = null, ate: string | null = null): PostoUsuario =>
  ({ usuario, posto, desde, ate });

function dados(over: Partial<DadosAgenda> = {}): DadosAgenda {
  return {
    agora: '2026-11-25 14:00:00',
    pedidos: [],
    estimativas: [],
    postos: [
      { id: AVULSAS, nome: 'Sem Mont./Custom.', setor: 'F', tipo: 'avulsas', ordem: 9, ativo: true },
      { id: M2, nome: 'M2', setor: 'M', tipo: 'fixo', ordem: 2, ativo: true },
      { id: M1, nome: 'M1', setor: 'M', tipo: 'fixo', ordem: 1, ativo: true },
      { id: M3, nome: 'M3', setor: 'M', tipo: 'fixo', ordem: 3, ativo: false },
      { id: C1, nome: 'C1', setor: 'C', tipo: 'fixo', ordem: 4, ativo: true },
      { id: BANCADA, nome: 'Bancada Livre', setor: 'F', tipo: 'bancada', ordem: 8, ativo: true },
    ],
    postoUsuario: [
      passagem(1, M1), passagem(3, C1), passagem(5, BANCADA), passagem(4, BANCADA),
      passagem(2, M2, '2026-01-01 00:00:00', '2026-06-01 00:00:00'), // passagem fechada: M2 fica vago
    ],
    usuarios: [
      { id: 1, nome: 'Pessoa 1' }, { id: 2, nome: 'Pessoa 2' }, { id: 3, nome: 'Pessoa 3' }, { id: 4, nome: 'Pessoa 4' }, { id: 5, nome: 'Pessoa 5' },
    ],
    config: { margemDias: 0 },
    ...over,
  };
}

test('colunas: montagem pela ordem, vago marcado, inativo sem peça escondido', () => {
  const d = dados();
  const { montagem } = montarColunas(montarAgenda(d), d);
  assert.deepEqual(montagem.map((c) => c.nome), ['M1', 'M2']);
  assert.equal(montagem[0].pessoa, 'Pessoa 1');
  assert.equal(montagem[0].vago, false);
  assert.equal(montagem[1].vago, true);
});

test('colunas: customização, depois Bancada (uma coluna só, com as pessoas por nome) e Sem Mont./Custom.', () => {
  const d = dados();
  const { customizacao } = montarColunas(montarAgenda(d), d);
  assert.deepEqual(customizacao.map((c) => [c.nome, c.pessoa, c.grupo]), [
    ['C1', 'Pessoa 3', 'C'],
    ['Bancada Livre', null, 'F'],
    ['Sem Mont./Custom.', null, 'F'],
  ]);
  assert.equal(customizacao[1].chave, `${BANCADA}`);
  assert.deepEqual(customizacao[1].pessoas, ['Pessoa 4', 'Pessoa 5']);
});

test('Bancada: blocos de pessoas diferentes no mesmo trecho dividem a linha em faixas; fora disso, linha inteira', () => {
  const d = dados({
    pedidos: [
      pedido(40, { montagem: ap('2026-11-24 08:00:00', null, 4) }), // Pessoa 4: 24/11 o dia todo e 25/11
      pedido(41, { montagem: ap('2026-11-25 13:30:00', null, 5) }), // Pessoa 5: 25/11 à tarde
    ],
    estimativas: [est(40, 8), est(41, 2)],
  });
  const ag = montarAgenda(d);
  const { montagem, customizacao } = montarColunas(ag, d);
  const ds = montarDesenhos(ag, [...montagem, ...customizacao]);
  const a = ds.find((x) => x.id === '40:M');
  const b = ds.find((x) => x.id === '41:M');
  assert.equal(a?.coluna, `${BANCADA}`);
  assert.equal(b?.coluna, `${BANCADA}`);
  const d24 = ag.cal.diaDe('2026-11-24'), d25 = ag.cal.diaDe('2026-11-25');
  assert.equal(a?.faixas?.[d24], undefined); // 24/11 sozinho: linha inteira
  assert.deepEqual(a?.faixas?.[d25], { i: 0, n: 2 });
  assert.deepEqual(b?.faixas?.[d25], { i: 1, n: 2 });
});

test('colunas: posto inativo aparece quando tem peça na janela', () => {
  // Pessoa 2 estava no M3 (hoje inativo) quando começou a montagem
  const d = dados({
    postoUsuario: [...dados().postoUsuario, passagem(2, M3, '2026-11-01 00:00:00', null)],
    pedidos: [pedido(10, { montagem: ap('2026-11-24 08:00:00', null, 2) })],
    estimativas: [est(10, 4)],
  });
  const { montagem } = montarColunas(montarAgenda(d), d);
  assert.deepEqual(montagem.map((c) => c.nome), ['M1', 'M2', 'M3']);
});

test('desenhos: peça em andamento no posto de quem apontou, fila com par e cor por estado', () => {
  const d = dados({
    pedidos: [
      pedido(10, { montagem: ap('2026-11-25 08:00:00', null, 1) }),
      pedido(11, { previos: { corte: ap('2026-11-20 08:00:00', null, 9), duplagem: vazio(), coladeira: vazio(), usinagem: vazio() } }),
    ],
    estimativas: [est(10, 4, 2), est(11, 0, 4)],
  });
  const ag = montarAgenda(d);
  const { montagem, customizacao } = montarColunas(ag, d);
  const ds = montarDesenhos(ag, [...montagem, ...customizacao]);
  const peca = ds.find((x) => x.id === '10:M');
  assert.ok(peca);
  assert.equal(peca.coluna, `${M1}`);
  assert.equal(peca.cor, 'and');
  assert.ok(peca.texto?.icones.includes('par'), 'montagem 10 tem par na customização');
  const filaC = ds.find((x) => x.id === '10:C');
  assert.equal(filaC?.cor, 'agenda');
  assert.equal(filaC?.fila, true);
  const prod = ds.find((x) => x.id === '11:C');
  assert.equal(prod?.cor, 'prod');
  assert.ok(!prod?.texto?.icones.includes('par'), '11 não tem montagem');
  assert.equal(prod?.texto?.prazo, '15/12');
});

test('desenhos: peça na Bancada vai para a coluna da Bancada e mostra "fora" do quadro', () => {
  const d = dados({ pedidos: [pedido(20, { paineis: ap('2026-11-25 08:00:00', null, 4) })], estimativas: [est(20, 0, 2, 2)] });
  const ag = montarAgenda(d);
  const { montagem, customizacao } = montarColunas(ag, d);
  const ds = montarDesenhos(ag, [...montagem, ...customizacao]);
  const p = ds.find((x) => x.id.startsWith('20:C'));
  assert.ok(p);
  assert.equal(p.coluna, `${BANCADA}`);
  assert.ok(p.texto?.icones.includes('fora'));
  // Peça única (id "20:C") com só painéis começado: sem etiqueta de parte
  assert.equal(p.id, '20:C');
  assert.deepEqual(p.texto?.etiquetas, []);
});

test('desenhos: customização dividida entre postos ganha PAINÉIS / ACABAM.', () => {
  const d = dados({
    pedidos: [pedido(21, { paineis: ap('2026-11-25 08:00:00', null, 3), acabamento: ap('2026-11-25 08:00:00', null, 4) })],
    estimativas: [est(21, 0, 2, 2)],
  });
  const ag = montarAgenda(d);
  const { montagem, customizacao } = montarColunas(ag, d);
  const ds = montarDesenhos(ag, [...montagem, ...customizacao]);
  assert.deepEqual(ds.find((x) => x.id === '21:C:paineis')?.texto?.etiquetas, ['PAINÉIS']);
  assert.deepEqual(ds.find((x) => x.id === '21:C:acabamento')?.texto?.etiquetas, ['ACABAM.']);
});

test('desenhos: pausa ganha etiqueta e a peça agrupada vira "+1" na que ocupa o ¼', () => {
  // 30 começou sábado (cai na segunda 07:30) e 31 começou segunda 07:40 no mesmo posto: 30 agrupada em 31.
  // O 33 (aberto desde 16/11) faz a janela começar antes, para o 30 caber nela.
  const d = dados({
    pedidos: [
      pedido(33, { paineis: ap('2026-11-16 08:00:00', null, 3) }),
      pedido(30, { montagem: ap('2026-11-21 09:00:00', '2026-11-21 10:00:00', 1) }),
      pedido(31, { montagem: ap('2026-11-23 07:40:00', null, 1) }),
      pedido(32, { montagem: ap('2026-11-24 08:00:00', null, 1) }),
    ],
    estimativas: [est(30, 1), est(31, 4), est(32, 4), est(33, 0, 2)],
  });
  const ag = montarAgenda(d);
  const { montagem, customizacao } = montarColunas(ag, d);
  const ds = montarDesenhos(ag, [...montagem, ...customizacao]);
  assert.equal(ds.find((x) => x.id === '30:M'), undefined);
  const p31 = ds.find((x) => x.id === '31:M');
  assert.equal(p31?.cor, 'int');
  assert.equal(p31?.texto?.agrupadas, 1);
  assert.ok(p31?.texto?.etiquetas.includes('⏸ EM PAUSA'));
});

test('desenhos: lembretes ½ dia cada, o 2º vira "+N ver lista" quando há mais de 2', () => {
  const peds = [40, 41, 42].map((oc) => pedido(oc, { prazo: '2026-12-01', pendencia: oc === 40 }));
  const d = dados({ pedidos: peds, estimativas: peds.map((p) => est(p.oc, 0, 0, 0)) });
  const ag = montarAgenda(d);
  const { montagem, customizacao } = montarColunas(ag, d);
  const ds = montarDesenhos(ag, [...montagem, ...customizacao]);
  const dia = ag.cal.diaDe('2026-12-01');
  const av = ds.filter((x) => x.tipo === 'lembrete' || x.tipo === 'mais');
  assert.equal(av.length, 2);
  assert.equal(av[0].id, 'av:40');
  assert.deepEqual(av[0].slots, [dia * Q, dia * Q + 1]);
  assert.equal(av[0].texto?.pendencia, true);
  assert.equal(av[1].id, `avd:${dia}`);
  assert.equal(av[1].mais, 2);
  assert.deepEqual(av[1].slots, [dia * Q + 2, dia * Q + 3]);
});

test('desenhos: lembrete atrasado fica marcado', () => {
  const d = dados({ pedidos: [pedido(50, { prazo: '2026-11-20' })], estimativas: [est(50, 0, 0, 0)] });
  const ag = montarAgenda(d);
  const { montagem, customizacao } = montarColunas(ag, d);
  const l = montarDesenhos(ag, [...montagem, ...customizacao]).find((x) => x.id === 'av:50');
  assert.equal(l?.atrasado, true);
  assert.deepEqual(l?.slots, [ag.hojeDia * Q, ag.hojeDia * Q + 1]);
});

test('linhas: dia parado baixinho; 25/12 é feriado e diaNoTopo acha a linha', () => {
  const cal = criarCalendario('2026-12-24', 10);
  const l = montarLinhas(cal, 4, 88);
  // 24 qui (útil), 25 sex (Natal), 26 sáb, 27 dom, 28 seg
  assert.deepEqual(l.altura, [88, ALTURA_PARADO, ALTURA_PARADO, ALTURA_PARADO, 88]);
  assert.equal(l.total, 88 * 2 + ALTURA_PARADO * 3);
  assert.equal(diaNoTopo(l, 0), 0);
  assert.equal(diaNoTopo(l, 87), 0);
  assert.equal(diaNoTopo(l, 88), 1);
  assert.equal(diaNoTopo(l, 99999), 4);
  assert.equal(infoDia(cal, 1).motivo, 'Feriado · Natal');
  assert.equal(infoDia(cal, 2).motivo, 'Sábado · sem expediente');
  assert.equal(infoDia(cal, 3).motivo, 'Domingo');
  assert.equal(infoDia(cal, 4).semana, 'seg');
  assert.equal(infoDia(cal, 4).motivo, null);
});

test('trechos: um por dia, e o texto vai no mais comprido', () => {
  const t = trechos([2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(t, [{ dia: 0, q0: 2, q1: 3 }, { dia: 1, q0: 0, q1: 3 }, { dia: 2, q0: 0, q1: 0 }]);
  assert.equal(trechoDoTexto(t), 1);
});

test('medidas: zoom limitado e largura base para 6 postos', () => {
  assert.equal(limitarZoom(0.5), 0.7);
  assert.equal(limitarZoom(3), 2);
  assert.equal(limitarZoom(1.234), 1.23);
  assert.equal(larguraBase(1200, 7), Math.floor((1200 / 6 - 8) / 4));
  assert.equal(larguraBase(300, 7), 41);
  assert.equal(diaMes('2026-12-25'), '25/12');
});

test('fora da grade: peça em posto fixo do Flexível (sem coluna) é contada, não some sem aviso', () => {
  // Posto 7 = "F fixo" cadastrado antes da regra que proíbe; a Pessoa 2 está nele
  const d = dados({
    postos: [...dados().postos, { id: 7, nome: 'F fixo', setor: 'F', tipo: 'fixo', ordem: 10, ativo: true }],
    postoUsuario: [...dados().postoUsuario, passagem(2, 7, '2026-11-01 00:00:00', null)],
    pedidos: [pedido(40, { montagem: ap('2026-11-24 08:00:00', null, 2) })],
    estimativas: [est(40, 4)],
  });
  const ag = montarAgenda(d);
  const { montagem, customizacao } = montarColunas(ag, d);
  const colunas = [...montagem, ...customizacao];
  assert.ok(!colunas.some((c) => c.postoId === 7), 'posto fixo do Flexível não tem coluna');
  assert.ok(!montarDesenhos(ag, colunas).some((x) => x.id === '40:M'), 'não é desenhada');
  assert.deepEqual(foraDaGrade(ag, colunas), ['40:M']);
  assert.equal(contarForaDaGrade(ag, d), 1);
  assert.equal(foraDaGradeTxt(1), '1 bloco em posto sem coluna na grade — revise o cadastro de postos (posto fixo só em Montagem ou Customização).');
  assert.match(foraDaGradeTxt(3), /^3 blocos em posto sem coluna/);
  assert.equal(foraDaGradeTxt(0), '');
  // Sem nada fora: zero
  const d0 = dados();
  assert.equal(contarForaDaGrade(montarAgenda(d0), d0), 0);
});

test('colunas: Sem Mont./Custom. aparece mesmo desativado (os lembretes não somem)', () => {
  const d = dados({
    postos: dados().postos.map((p) => (p.id === AVULSAS ? { ...p, ativo: false } : p)),
    pedidos: [pedido(50, { prazo: '2026-11-27' })],
    estimativas: [est(50, 0, 0, 0)],
  });
  const ag = montarAgenda(d);
  const { montagem, customizacao } = montarColunas(ag, d);
  const av = customizacao.find((c) => c.tipo === 'avulsas');
  assert.ok(av, 'coluna do Sem Mont./Custom. continua');
  assert.ok(montarDesenhos(ag, [...montagem, ...customizacao]).some((x) => x.id === 'av:50'));
});

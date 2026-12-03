import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { DadosAgenda, PedidoAgenda, Estimativa, Apontamento, PostoUsuario } from '../../src/features/agenda/engine/tipos.ts';
import { montarAgenda } from '../../src/features/agenda/engine/montar.ts';
import {
  acharItem, detalheDe, dicaDe, dias, durTxt, fmtData, fmtHorario, fmtSlot, lembretesDoDia, lerId, paresDe, postoTxt, servicos,
} from '../../src/features/agenda/detalhe.ts';
import { montarColunas, montarDesenhos } from '../../src/features/agenda/grade.ts';

// Postos: 1 = M1 (Pessoa 1), 2 = M2 (vago), 3 = C1 (Pessoa 3), 4 = Bancada (Pessoa 5 e Pessoa 4), 5 = Sem Mont./Custom.
const M1 = 1, M2 = 2, C1 = 3, BANCADA = 4, AVULSAS = 5;

const vazio = (): Apontamento => ({ inicio: null, fim: null, resp: null });
const ap = (inicio: string | null, fim: string | null, resp: number | null): Apontamento => ({ inicio, fim, resp });
const passagem = (usuario: number, posto: number, desde: string | null = null, ate: string | null = null): PostoUsuario =>
  ({ usuario, posto, desde, ate });

function pedido(oc: number, over: Partial<PedidoAgenda> = {}): PedidoAgenda {
  return {
    oc, cliente: `Cliente Teste ${oc}`, contrato: 900 + oc, numproj: null, ambiente: 'Cozinha', vendedor: 'Vendedor Teste',
    lote: 7, prazo: '2026-12-15', pendencia: false,
    previos: { corte: vazio(), duplagem: vazio(), coladeira: vazio(), usinagem: vazio() },
    montagem: vazio(), paineis: vazio(), acabamento: vazio(),
    ...over,
  };
}
const est = (oc: number, montagem: number | null, paineis: number | null = null, acabamento: number | null = null): Estimativa =>
  ({ oc, montagem, paineis, acabamento });

function dados(over: Partial<DadosAgenda> = {}): DadosAgenda {
  return {
    agora: '2026-11-25 14:00:00',
    pedidos: [],
    estimativas: [],
    postos: [
      { id: AVULSAS, nome: 'Sem Mont./Custom.', setor: 'F', tipo: 'avulsas', ordem: 9, ativo: true },
      { id: M2, nome: 'M2', setor: 'M', tipo: 'fixo', ordem: 2, ativo: true },
      { id: M1, nome: 'M1', setor: 'M', tipo: 'fixo', ordem: 1, ativo: true },
      { id: C1, nome: 'C1', setor: 'C', tipo: 'fixo', ordem: 4, ativo: true },
      { id: BANCADA, nome: 'Bancada Livre', setor: 'F', tipo: 'bancada', ordem: 8, ativo: true },
    ],
    postoUsuario: [passagem(1, M1), passagem(3, C1), passagem(5, BANCADA), passagem(4, BANCADA)],
    usuarios: [{ id: 1, nome: 'Pessoa 1' }, { id: 3, nome: 'Pessoa 3' }, { id: 4, nome: 'Pessoa 4' }, { id: 5, nome: 'Pessoa 5' }],
    config: { margemDias: 0 },
    ...over,
  };
}

test('lerId: lembrete, "+N ver lista" e bloco', () => {
  assert.deepEqual(lerId('av:123'), { tipo: 'lembrete', oc: 123 });
  assert.deepEqual(lerId('avd:14'), { tipo: 'dia', dia: 14 });
  assert.deepEqual(lerId('10:M'), { tipo: 'bloco', id: '10:M' });
  assert.equal(lerId('av:'), null);
  assert.equal(lerId('avd:x'), null);
  assert.equal(lerId(''), null);
});

test('textos: datas, quartos e durações', () => {
  assert.equal(fmtData('2026-11-25'), 'qua 25/11');
  assert.equal(fmtHorario('2026-11-25 09:12:00'), 'qua 25/11 às 09:12');
  const cal = { data: () => '2026-11-26' };
  assert.equal(fmtSlot(cal, 1), 'qui 26/11, manhã');
  assert.equal(fmtSlot(cal, 2), 'qui 26/11, tarde');
  assert.equal(durTxt(1), '¼ de dia');
  assert.equal(durTxt(2), '½ dia');
  assert.equal(durTxt(7), '1 dia e ¾');
  assert.equal(durTxt(8), '2 dias');
  assert.equal(durTxt(0), 'menos de ¼ de dia');
  assert.equal(dias(6), '1,5 dia');
  assert.equal(dias(8), '2 dias');
  assert.equal(dias(1), '0,25 dia');
});

test('par: peça de montagem acha o bloco de customização da mesma O.C. e vice-versa', () => {
  const d = dados({
    pedidos: [pedido(10, { montagem: ap('2026-11-25 08:00:00', null, 1) }), pedido(11)],
    estimativas: [est(10, 4, 2), est(11, 4)],
  });
  const ag = montarAgenda(d);
  assert.deepEqual(paresDe(ag, '10:M'), ['10:C']);
  assert.deepEqual(paresDe(ag, '10:C'), ['10:M']);
  assert.deepEqual(paresDe(ag, '11:M'), [], 'só montagem: sem par');
  assert.deepEqual(paresDe(ag, null), []);
  assert.deepEqual(paresDe(ag, 'nao-existe'), []);
  assert.equal(acharItem(ag, '10:M')?.tipo, 'peca');
  assert.equal(acharItem(ag, '10:C')?.tipo, 'fila');
  assert.equal(servicos(ag, 10), 'Montagem + Customização');
  assert.equal(servicos(ag, 11), 'Só Montagem');
});

test('par: customização dividida em dois postos → os dois são par da montagem', () => {
  const d = dados({
    pedidos: [pedido(21, { paineis: ap('2026-11-25 08:00:00', null, 3), acabamento: ap('2026-11-25 08:00:00', null, 4) })],
    estimativas: [est(21, 4, 2, 2)],
  });
  const ag = montarAgenda(d);
  assert.deepEqual([...paresDe(ag, '21:M')].sort(), ['21:C:acabamento', '21:C:paineis']);
});

test('detalhes da peça: quem apontou pelo nome, posto, início apontado, estimativa e par', () => {
  const d = dados({
    pedidos: [pedido(10, { montagem: ap('2026-11-25 08:00:00', null, 1), numproj: ' 2/3 ' })],
    estimativas: [est(10, 4, 2)],
  });
  const ag = montarAgenda(d);
  const det = detalheDe(ag, d, '10:M');
  assert.ok(det);
  assert.equal(det.eyebrow, 'Montagem / separação');
  assert.equal(det.contrato, 910);
  assert.equal(det.vendedor, 'Vendedor Teste');
  assert.equal(det.numproj, '2/3');
  const v = Object.fromEntries(det.linhas.map((l) => [l.rotulo, l.valor]));
  assert.equal(v['Apontado por'], 'Pessoa 1');
  assert.equal(v['Posto'], 'M1 (Pessoa 1)');
  assert.equal(v['Início'], 'qua 25/11 às 08:00');
  assert.equal(v['Estimativa'], '1 dia');
  assert.equal(v['Lote'], '7');
  assert.equal(v['Prazo de produção'], 'ter 15/12');
  assert.deepEqual(det.chips[0], { texto: 'Em andamento', cls: 'st-and' });
  assert.equal(det.par?.id, '10:C');
  assert.equal(det.par?.titulo, 'Customização deste ambiente');
  assert.match(det.par?.onde ?? '', /^C1 \(Pessoa 3\) · /);
  assert.equal(det.estourou, null);
});

test('detalhes: estimativa estourada mostra o aviso e "sem término previsto"', () => {
  // Começou 20/11 com estimativa de ½ dia: em 25/11 já passou
  const d = dados({ pedidos: [pedido(12, { montagem: ap('2026-11-20 08:00:00', null, 1) })], estimativas: [est(12, 2)] });
  const ag = montarAgenda(d);
  const det = detalheDe(ag, d, '12:M');
  assert.ok(det);
  assert.match(det.estourou ?? '', /^Estimativa: ½ dia · Realizado: \d+ dias/);
  assert.equal(det.linhas.find((l) => l.rotulo === 'Término')?.valor, 'sem término previsto');
});

test('detalhes do bloco da fila: posto, início e término previstos', () => {
  const d = dados({ pedidos: [pedido(11, { prazo: '2026-11-25' })], estimativas: [est(11, 8)] });
  const ag = montarAgenda(d);
  const det = detalheDe(ag, d, '11:M');
  assert.ok(det);
  assert.equal(det.tipo, 'fila');
  const v = Object.fromEntries(det.linhas.map((l) => [l.rotulo, l.valor]));
  assert.equal(v['Posto'], 'M1 (Pessoa 1)');
  assert.match(v['Início'], /^previsto /);
  assert.equal(v['Estimativa'], '2 dias');
  assert.ok(det.chips.some((c) => c.texto === 'Passa do prazo'));
  assert.equal(det.alertaPrazo, 'Termina depois do prazo (qua 25/11).');
  assert.equal(postoTxt(d, M2), 'M2 (vago)');
  assert.equal(postoTxt(d, BANCADA, 5), 'Bancada Livre (Pessoa 5)');
});

test('detalhes: serviços curtos agrupados aparecem no bloco que os recebeu', () => {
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
  const det = detalheDe(ag, d, '31:M');
  assert.deepEqual(det?.agrupadas, [{
    id: '30:M', oc: 30, cliente: 'Cliente Teste 30', ambiente: 'Cozinha', servico: 'Montagem',
    quem: 'Pessoa 1', inicio: 'sáb 21/11 às 09:00', fim: 'sáb 21/11 às 10:00',
  }]);
  assert.equal(det?.pausa, true);
});

test('dica: tipo do ambiente, setor, cliente, prazo e lote, chips e par', () => {
  const d = dados({
    pedidos: [pedido(10, { montagem: ap('2026-11-25 08:00:00', null, 1), pendencia: true })],
    estimativas: [est(10, 4, 2)],
  });
  const ag = montarAgenda(d);
  const t = dicaDe(ag, d, '10:M');
  assert.ok(t);
  assert.equal(t.titulo, 'Montagem + Customização');
  assert.equal(t.setor, 'M');
  assert.equal(t.fora, null);
  assert.equal(t.cliente, 'Cliente Teste 10');
  assert.equal(t.prazoLote, 'Prazo 15/12 · L7');
  assert.equal(t.chips[0].texto, '▶ Em andamento');
  assert.ok(t.chips.some((c) => c.texto.startsWith('⇄ Customização: C1, ')));
  assert.equal(t.pendencia, true);
  assert.equal(dicaDe(ag, d, 'avd:3')?.texto, 'Mais blocos neste dia · clique para ver a lista');
  assert.equal(dicaDe(ag, d, 'sumiu'), null);
});

test('dica: customização na Bancada mostra que está em posto flexível', () => {
  const d = dados({ pedidos: [pedido(20, { paineis: ap('2026-11-25 08:00:00', null, 4) })], estimativas: [est(20, 0, 2, 2)] });
  const ag = montarAgenda(d);
  const t = dicaDe(ag, d, '20:C');
  assert.equal(t?.titulo, 'Só Customização');
  assert.equal(t?.setor, 'C');
  assert.equal(t?.fora, 'em posto flexível (Bancada Livre)');
});

test('lembretes: detalhes e lista do dia', () => {
  const peds = [40, 41, 42].map((oc) => pedido(oc, { prazo: '2026-12-01' }));
  const d = dados({ pedidos: peds, estimativas: peds.map((p) => est(p.oc, 0, 0, 0)) });
  const ag = montarAgenda(d);
  const det = detalheDe(ag, d, 'av:40');
  assert.equal(det?.tipo, 'lembrete');
  assert.equal(det?.par, null);
  assert.deepEqual(paresDe(ag, 'av:40'), []);
  const dia = ag.cal.diaDe('2026-12-01');
  assert.deepEqual(lembretesDoDia(ag, dia).map((x) => x.id), ['av:40', 'av:41', 'av:42']);
  assert.equal(lembretesDoDia(ag, dia)[0].situacao, 'Em agenda');
});

// ── Montagem + customização no mesmo bloco ("M+C") e serviços curtos ──
const colunasDe = (ag: ReturnType<typeof montarAgenda>, d: DadosAgenda) => {
  const c = montarColunas(ag, d);
  return [...c.montagem, ...c.customizacao];
};

test('M+C: mesma pessoa, mesmo posto e mesmo ¼ → um bloco só, estimativa somada, sem "+1" e sem ✓', () => {
  const ini = '2026-11-23 10:12:00', fim = '2026-11-24 13:28:00';
  const d = dados({
    pedidos: [pedido(50, { montagem: ap(ini, fim, 1), acabamento: ap(ini, fim, 1) })],
    estimativas: [est(50, 4, 0, 2)],
  });
  const ag = montarAgenda(d);
  const doPedido = ag.pecas.filter((p) => p.oc === 50);
  assert.equal(doPedido.length, 1);
  const p = doPedido[0];
  assert.equal(p.id, '50:MC');
  assert.equal(p.ambos, true);
  assert.equal(p.setor, 'M');
  assert.deepEqual(p.partes, ['montagem', 'acabamento']);
  assert.equal(p.estado, 'concluido');
  assert.equal(p.estimativa, 6);
  assert.equal(servicos(ag, 50), 'Montagem + Customização');

  const dica = dicaDe(ag, d, '50:MC');
  assert.equal(dica?.titulo, 'Montagem + Customização');
  assert.equal(dica?.setor, 'M+C');
  assert.equal(dica?.fora, null);
  assert.equal(detalheDe(ag, d, '50:MC')?.eyebrow, 'Montagem + Customização (mesmo bloco)');

  const desenho = montarDesenhos(ag, colunasDe(ag, d)).find((x) => x.id === '50:MC');
  assert.deepEqual(desenho?.texto?.icones, ['mc']);
  assert.equal(desenho?.texto?.agrupadas, 0);
});

test('M+C: só termina quando as duas partes têm fim', () => {
  const ini = '2026-11-24 08:00:00';
  const d = dados({
    pedidos: [pedido(52, { montagem: ap(ini, '2026-11-24 15:00:00', 1), acabamento: ap(ini, null, 1) })],
    estimativas: [est(52, 4, 0, 4)],
  });
  const p = montarAgenda(d).pecas.find((x) => x.oc === 52);
  assert.equal(p?.id, '52:MC');
  assert.equal(p?.estado, 'andamento');
});

test('M+C: começos em ¼ diferentes continuam dois blocos em sequência', () => {
  const d = dados({
    pedidos: [pedido(51, { montagem: ap('2026-11-24 08:00:00', '2026-11-24 11:00:00', 1), acabamento: ap('2026-11-24 13:30:00', null, 1) })],
    estimativas: [est(51, 2, 0, 2)],
  });
  const ids = montarAgenda(d).pecas.filter((x) => x.oc === 51).map((x) => x.id).sort();
  assert.deepEqual(ids, ['51:C', '51:M']);
});

test('bloco concluído não ganha ícone ✓ (fica só na caixa do mouse e nos detalhes)', () => {
  const d = dados({
    pedidos: [pedido(53, { montagem: ap('2026-11-23 08:00:00', '2026-11-23 16:00:00', 1) })],
    estimativas: [est(53, 4)],
  });
  const ag = montarAgenda(d);
  const desenho = montarDesenhos(ag, colunasDe(ag, d)).find((x) => x.id === '53:M');
  assert.equal(desenho?.cor, 'conc');
  assert.deepEqual(desenho?.texto?.icones, []);
  assert.match(dicaDe(ag, d, '53:M')?.chips[0].texto ?? '', /Concluído/);
});

test('serviços curtos: caixa do mouse lista O.C., cliente diferente, ambiente e serviço; detalhes da curta abrem sem erro', () => {
  const d = dados({
    pedidos: [
      pedido(33, { paineis: ap('2026-11-16 08:00:00', null, 3) }),
      pedido(30, { ambiente: 'Banheiro', numproj: '02/03', montagem: ap('2026-11-21 09:00:00', '2026-11-21 10:00:00', 1) }),
      pedido(31, { montagem: ap('2026-11-23 07:40:00', null, 1) }),
      pedido(32, { montagem: ap('2026-11-24 08:00:00', null, 1) }),
    ],
    estimativas: [est(30, 1), est(31, 4), est(32, 4), est(33, 0, 2)],
  });
  const ag = montarAgenda(d);
  assert.deepEqual(dicaDe(ag, d, '31:M')?.curtas, ['+ 30 · Cliente Teste 30 · Banheiro · 02/03 (Montagem)']);
  const det = detalheDe(ag, d, '30:M');
  assert.match(det?.texto ?? '', /dentro do bloco da O\.C\. 31/);
  assert.ok(det?.linhas.some((l) => l.rotulo === 'Término'));
});

test('serviços curtos: mesmo cliente não se repete; mais de 3 vira "e mais N"', () => {
  const curta = (oc: number, h: string) => pedido(oc, { cliente: 'Cliente Igual', montagem: ap(`2026-11-24 ${h}`, `2026-11-24 ${h}`, 1) });
  const d = dados({
    pedidos: [
      curta(60, '08:00:00'), curta(61, '08:10:00'), curta(62, '08:20:00'), curta(63, '08:30:00'),
      pedido(64, { cliente: 'Cliente Igual', montagem: ap('2026-11-24 08:40:00', null, 1) }),
    ],
    estimativas: [est(64, 4)],
  });
  const ag = montarAgenda(d);
  assert.deepEqual(dicaDe(ag, d, '64:M')?.curtas, [
    '+ 60 · Cozinha (Montagem)', '+ 61 · Cozinha (Montagem)', '+ 62 · Cozinha (Montagem)', 'e mais 1',
  ]);
  assert.equal(detalheDe(ag, d, '64:M')?.agrupadas.length, 4);
  assert.equal(detalheDe(ag, d, '64:M')?.agrupadas[0].cliente, null);
});

test('pendência: caixa do mouse e detalhes mostram o texto da Expedição; sem texto fica null', () => {
  const d = dados({
    pedidos: [
      pedido(70, { pendencia: true, pendenciaTxt: 'Lateral danificada', montagem: ap('2026-11-24 08:00:00', null, 1) }),
      pedido(71, { pendencia: true, pendenciaTxt: null, paineis: ap('2026-11-24 08:00:00', null, 3) }),
    ],
    estimativas: [est(70, 4), est(71, 0, 4)],
  });
  const ag = montarAgenda(d);
  assert.equal(dicaDe(ag, d, '70:M')?.pendenciaTxt, 'Lateral danificada');
  assert.equal(detalheDe(ag, d, '70:M')?.pendenciaTxt, 'Lateral danificada');
  assert.equal(dicaDe(ag, d, '71:C')?.pendencia, true);
  assert.equal(dicaDe(ag, d, '71:C')?.pendenciaTxt, null);
});

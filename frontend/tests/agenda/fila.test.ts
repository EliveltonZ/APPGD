import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { DadosAgenda, PedidoAgenda, Estimativa, Apontamento, PostoUsuario } from '../../src/features/agenda/engine/tipos.ts';
import { criarCalendario, Q } from '../../src/features/agenda/engine/calendario.ts';
import { lerApontamentos } from '../../src/features/agenda/engine/apontamentos.ts';
import { estadoDoPedido, montarFila } from '../../src/features/agenda/engine/fila.ts';
import { montarAgenda } from '../../src/features/agenda/engine/montar.ts';

// Calendário de teste: começa na segunda 09/11/2026. Hoje (25/11, quarta) = dia 16.
// Atenção: 20/11 é feriado (Consciência Negra).
const cal = criarCalendario('2026-11-09', 60);
const dia = (iso: string): number => cal.diaDe(iso);

// Postos: 1 = M1 (pessoa 1), 2 = M2 (pessoa 2), 3 = C1 (pessoa 3), 4 = Bancada (pessoas 4 e 5), 5 = Sem Mont./Custom.
const M1 = 1, M2 = 2, C1 = 3, BANCADA = 4, AVULSAS = 5;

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
      { id: M1, nome: 'M1', setor: 'M', tipo: 'fixo', ordem: 1, ativo: true },
      { id: M2, nome: 'M2', setor: 'M', tipo: 'fixo', ordem: 2, ativo: true },
      { id: C1, nome: 'C1', setor: 'C', tipo: 'fixo', ordem: 3, ativo: true },
      { id: BANCADA, nome: 'Bancada Livre', setor: 'F', tipo: 'bancada', ordem: 4, ativo: true },
      { id: AVULSAS, nome: 'Sem Mont./Custom.', setor: 'F', tipo: 'avulsas', ordem: 5, ativo: true },
    ],
    postoUsuario: [passagem(1, M1), passagem(2, M2), passagem(3, C1), passagem(4, BANCADA), passagem(5, BANCADA)],
    usuarios: [1, 2, 3, 4, 5, 6].map((id) => ({ id, nome: `Pessoa ${id}` })),
    config: { margemDias: 2 },
    ...over,
  };
}

const faixa = (a: number, b: number): number[] => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// Monta a fila com o calendário de teste
const fila = (d: DadosAgenda) =>
  montarFila({ dados: d, cal, hojeDia: cal.diaDe(d.agora), apont: lerApontamentos(d, cal) });

const bloco = (blocos: { oc: number; setor: 'M' | 'C' }[], oc: number, setor: 'M' | 'C' = 'M') => {
  const b = blocos.find((x) => x.oc === oc && x.setor === setor);
  assert.ok(b, `bloco ${oc}:${setor} não encontrado`);
  return b;
};

test('1. estadoDoPedido: 4 prévios com fim → pronto; só corte iniciado → producao; nada → agenda', () => {
  const fim = ap('2026-11-20 08:00:00', '2026-11-20 10:00:00', 1);
  assert.equal(estadoDoPedido(pedido(1, { previos: { corte: fim, duplagem: fim, coladeira: fim, usinagem: fim } })), 'pronto');
  assert.equal(estadoDoPedido(pedido(2, {
    previos: { corte: ap('2026-11-20 08:00:00', null, 1), duplagem: vazio(), coladeira: vazio(), usinagem: vazio() },
  })), 'producao');
  assert.equal(estadoDoPedido(pedido(3)), 'agenda');
});

test('2. dois postos M livres, margem 0: menor prazo no 1º posto, a 2ª no outro, a 3ª depois da 1ª', () => {
  const r = fila(dados({
    config: { margemDias: 0 },
    pedidos: [
      pedido(30, { prazo: '2026-12-03' }),
      pedido(10, { prazo: '2026-12-01' }),
      pedido(20, { prazo: '2026-12-02' }),
    ],
    estimativas: [est(10, 4), est(20, 4), est(30, 4)],
  }));
  const hoje = dia('2026-11-25') * Q;
  assert.deepEqual(r.fila.map((b) => b.oc), [10, 20, 30]);
  const b10 = bloco(r.fila, 10), b20 = bloco(r.fila, 20), b30 = bloco(r.fila, 30);
  assert.equal(b10.postoId, M1);
  assert.deepEqual(b10.slots, faixa(hoje, hoje + 3));
  assert.equal(b20.postoId, M2);
  assert.deepEqual(b20.slots, faixa(hoje, hoje + 3));
  assert.equal(b30.postoId, M1);
  assert.deepEqual(b30.slots, faixa(hoje + 4, hoje + 7));
  assert.equal(b10.duracao, 4);
  assert.equal(b10.id, '10:M');
  assert.equal(b10.estado, 'agenda');
  assert.equal(b10.passaDoPrazo, false);
  assert.deepEqual(r.faixaMargem[M1], []);
  assert.deepEqual(r.semPosto, []);
});

test('3. margem 2, hoje qua 25/11: faixa ocupa 25 e 26/11 e o bloco começa na sex 27/11', () => {
  const r = fila(dados({ pedidos: [pedido(1)], estimativas: [est(1, 4)] }));
  assert.equal(r.faixaMargem[M1].length, 8);
  assert.deepEqual(r.faixaMargem[M1], faixa(dia('2026-11-25') * Q, dia('2026-11-26') * Q + 3));
  assert.deepEqual(r.faixaMargem[M2], faixa(dia('2026-11-25') * Q, dia('2026-11-26') * Q + 3));
  const b = bloco(r.fila, 1);
  assert.equal(b.postoId, M1);
  assert.equal(b.slots[0], dia('2026-11-27') * Q);
  // Postos fora da fila (Bancada Livre e Sem Mont./Custom.) não têm faixa
  assert.equal(r.faixaMargem[BANCADA], undefined);
  assert.equal(r.faixaMargem[AVULSAS], undefined);
});

test('4. posto com peça em andamento até amanhã: a fila começa depois dela + margem', () => {
  const r = fila(dados({
    postoUsuario: [passagem(1, M1), passagem(3, C1)], // M2 vago
    pedidos: [
      pedido(1, { montagem: ap('2026-11-25 07:30:00', null, 1) }), // estimativa 8 → até o fim de 26/11
      pedido(2),
    ],
    estimativas: [est(1, 8), est(2, 4)],
  }));
  // Margem de 2 dias úteis depois da peça: sex 27/11 e seg 30/11
  assert.deepEqual(r.faixaMargem[M1], [...faixa(dia('2026-11-27') * Q, dia('2026-11-27') * Q + 3), ...faixa(dia('2026-11-30') * Q, dia('2026-11-30') * Q + 3)]);
  const b = bloco(r.fila, 2);
  assert.equal(b.postoId, M1);
  assert.deepEqual(b.slots, faixa(dia('2026-12-01') * Q, dia('2026-12-01') * Q + 3));
  // A peça iniciada não vira bloco de fila
  assert.equal(r.fila.some((x) => x.oc === 1), false);
  // Posto vago não recebe bloco nem faixa
  assert.equal(r.faixaMargem[M2], undefined);
});

test('5. prazo amanhã e duração de 3 dias → passaDoPrazo; montarAgenda conta 1', () => {
  const d = dados({
    config: { margemDias: 0 },
    pedidos: [pedido(1, { prazo: '2026-11-26' }), pedido(2, { prazo: '2026-12-20' })],
    estimativas: [est(1, 12), est(2, 4)],
  });
  const r = fila(d);
  assert.equal(bloco(r.fila, 1).passaDoPrazo, true);
  assert.equal(bloco(r.fila, 2).passaDoPrazo, false);
  const a = montarAgenda(d);
  assert.equal(a.passamDoPrazo, 1);
  assert.equal(a.fila.find((b) => b.oc === 1)?.passaDoPrazo, true);
});

test('6. pedido sem prazo e com estimativa: fora da fila e dos lembretes, em semEstimativa com semPrazo só se não começou; peça iniciada continua na grade', () => {
  const a = montarAgenda(dados({
    pedidos: [
      pedido(7, { prazo: null, montagem: ap('2026-11-24 07:30:00', null, 1) }),
      pedido(8, { prazo: null }),
    ],
    estimativas: [est(7, 8, 4), est(8, 0, 0, 0)],
  }));
  assert.equal(a.fila.some((b) => b.oc === 7 || b.oc === 8), false);
  assert.deepEqual(a.lembretes, []);
  // O 7 já está em produção (montagem apontada): sai da lista, mas a peça continua na grade
  assert.deepEqual(a.semEstimativa, [{ oc: 8, semPrazo: true }]);
  const p = a.pecas.find((x) => x.oc === 7);
  assert.ok(p);
  assert.equal(p.estado, 'andamento');
  assert.deepEqual(a.semPosto, []);
});

test('7. nenhum posto C com pessoa → customização em semPosto, montagem normal', () => {
  const r = fila(dados({
    postoUsuario: [passagem(1, M1), passagem(2, M2), passagem(3, C1, '2026-01-01 00:00:00', '2026-11-01 00:00:00')],
    pedidos: [pedido(1)],
    estimativas: [est(1, 4, 2, 2)],
  }));
  const m = bloco(r.fila, 1, 'M');
  assert.equal(m.postoId, M1);
  assert.equal(m.slots.length, 4);
  assert.equal(r.fila.some((b) => b.setor === 'C'), false);
  assert.deepEqual(r.semPosto, [
    { id: '1:C', oc: 1, setor: 'C', postoId: null, slots: [], duracao: 4, estado: 'agenda', passaDoPrazo: false, motivo: 'sem-pessoa' },
  ]);
  assert.equal(r.faixaMargem[C1], undefined);
});

test('8. feriado no meio (20/11/2026) → nenhum slot de bloco cai nesse dia', () => {
  const r = fila(dados({
    agora: '2026-11-19 08:00:00',
    config: { margemDias: 0 },
    postoUsuario: [passagem(1, M1), passagem(3, C1)],
    pedidos: [pedido(1)],
    estimativas: [est(1, 8)],
  }));
  const b = bloco(r.fila, 1);
  assert.equal(b.slots.some((s) => Math.floor(s / Q) === dia('2026-11-20')), false);
  assert.deepEqual(b.slots, [...faixa(dia('2026-11-19') * Q, dia('2026-11-19') * Q + 3), ...faixa(dia('2026-11-23') * Q, dia('2026-11-23') * Q + 3)]);
});

test('9. montarAgenda: sem estimativa fora da fila; 0/0/0 vira lembrete no dia do prazo', () => {
  const a = montarAgenda(dados({
    pedidos: [
      pedido(20),
      pedido(21),
      pedido(22, { prazo: '2026-12-10' }),
      pedido(23, { prazo: '2026-12-11', montagem: ap('2026-11-24 10:00:00', '2026-11-24 10:00:00', null) }),
    ],
    estimativas: [est(21, null, null, null), est(22, 0, 0, 0), est(23, 0, 0, 0)],
  }));
  assert.deepEqual(a.semEstimativa, [{ oc: 20, semPrazo: false }, { oc: 21, semPrazo: false }]);
  assert.deepEqual(a.fila, []);
  assert.deepEqual(a.lembretes, [
    { oc: 22, dia: a.cal.diaDe('2026-12-10'), concluido: false, atrasado: false },
    { oc: 23, dia: a.cal.diaDe('2026-12-11'), concluido: true, atrasado: false },
  ]);
  assert.equal(a.pedidos.get(22)?.oc, 22);
  // Janela começa 10 dias antes de hoje (nenhuma peça aberta antes) e "último dia" = maior dia usado + 7
  assert.equal(a.cal.inicio, '2026-11-15');
  assert.equal(a.cal.nDias, 400);
  assert.equal(a.hojeDia, 10);
  assert.equal(a.ultimoDia, a.cal.diaDe('2026-12-11') + 7);
});

test('10. montarAgenda: janela começa na peça aberta mais antiga, no máximo 30 dias antes de hoje', () => {
  const a = montarAgenda(dados({
    pedidos: [
      pedido(1, { montagem: ap('2026-11-10 07:30:00', null, 1) }),
      pedido(2, { paineis: ap('2026-11-12 07:30:00', null, 3) }),
      pedido(3, { montagem: ap('2026-11-02 07:30:00', '2026-11-03 10:00:00', 2) }), // concluída: não conta
    ],
    estimativas: [est(1, 4), est(2, null, 4)],
  }));
  assert.equal(a.cal.inicio, '2026-11-10');
  assert.equal(a.hojeDia, a.cal.diaDe('2026-11-25'));
  assert.ok(a.pecas.some((p) => p.oc === 1 && p.estado === 'andamento'));

  const b = montarAgenda(dados({
    pedidos: [pedido(1, { acabamento: ap('2026-09-01 07:30:00', null, 3) })],
    estimativas: [est(1, null, null, 4)],
  }));
  assert.equal(b.cal.inicio, '2026-10-26');
  assert.equal(b.hojeDia, 30);
});

test('11. estimativa absurda (horizonte excedido / fora da janela) não derruba a agenda: vai para semPosto', () => {
  const a = montarAgenda(dados({
    config: { margemDias: 0 },
    postoUsuario: [passagem(1, M1), passagem(3, C1)], // só M1 com pessoa
    pedidos: [
      pedido(1, { prazo: '2026-12-01' }),
      pedido(2, { prazo: '2026-12-02' }),
      pedido(3, { prazo: '2026-12-03' }),
    ],
    estimativas: [est(1, 4), est(2, 5000, 2), est(3, 4)],
  }));
  // O.C. 1 entra; a 2 estoura o horizonte e vai sozinha para semPosto; a 3 continua sendo posicionada
  assert.deepEqual(a.fila.map((b) => b.id), ['1:M', '2:C', '3:M']);
  assert.deepEqual(a.semPosto.map((b) => b.id), ['2:M']);
  assert.equal(a.semPosto[0].duracao, 5000);
  assert.equal(a.semPosto[0].motivo, 'nao-cabe');
  const b3 = a.fila.find((b) => b.id === '3:M');
  assert.ok(b3);
  assert.equal(b3.postoId, M1);
  assert.equal(b3.slots[0], a.fila[0].slots[3] + 1);

  // Não estoura o horizonte, mas passaria do fim da janela de 400 dias → também semPosto
  const b = montarAgenda(dados({
    config: { margemDias: 0 },
    postoUsuario: [passagem(1, M1)],
    pedidos: [pedido(1)],
    estimativas: [est(1, 1500)],
  }));
  assert.deepEqual(b.fila, []);
  assert.deepEqual(b.semPosto.map((x) => x.id), ['1:M']);
  assert.equal(b.semPosto[0].motivo, 'nao-cabe');
});

test('12. blocos grandes enchem o posto, mas um bloco pequeno que ainda cabe continua sendo posicionado', () => {
  // 8 blocos de 150 quartos: os 7 primeiros cabem nos ~1100 quartos úteis da janela, o 8º não
  const ocs = [1, 2, 3, 4, 5, 6, 7, 8];
  const a = montarAgenda(dados({
    config: { margemDias: 0 },
    postoUsuario: [passagem(1, M1)],
    pedidos: [...ocs.map((oc) => pedido(oc, { prazo: `2026-12-0${oc}` })), pedido(9, { prazo: '2026-12-20' })],
    estimativas: [...ocs.map((oc) => est(oc, 150)), est(9, 4)],
  }));
  // Cada bloco está na fila ou em semPosto por não caber — nenhum some
  assert.equal(a.fila.length + a.semPosto.length, 9);
  assert.deepEqual(a.fila.filter((b) => b.duracao === 150).map((b) => b.oc), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(a.semPosto.map((b) => [b.id, b.motivo]), [['8:M', 'nao-cabe']]);
  const b8 = a.fila.find((b) => b.oc === 9);
  assert.ok(b8, 'o bloco de 4 quartos deve ser posicionado');
  assert.equal(b8.postoId, M1);
  assert.equal(b8.slots.length, 4);
  // Nenhum slot passa do fim da janela, e o último dia fica dentro do calendário
  assert.ok(a.fila.every((b) => b.slots.every((s) => s < a.cal.nDias * Q)));
  assert.ok(a.ultimoDia <= a.cal.nDias - 1);
});

test('13. lembretes: prazo no sábado → sexta; vencido sem conclusão → hoje e atrasado; concluído vencido → dia do prazo', () => {
  const avulsa = ap('2026-11-17 10:00:00', '2026-11-17 10:00:00', null);
  const a = montarAgenda(dados({
    pedidos: [
      pedido(1, { montagem: ap('2026-11-12 07:30:00', null, 1) }), // abre a janela em 12/11 (antes dos 10 dias)
      pedido(30, { prazo: '2026-12-12' }), // sábado
      pedido(31, { prazo: '2026-11-18' }), // vencido, não concluído
      pedido(32, { prazo: '2026-11-18', montagem: avulsa }), // vencido, concluído
      pedido(33, { prazo: '2026-10-01', montagem: avulsa }), // concluído antes da janela: histórico
    ],
    estimativas: [est(1, 4), est(30, 0, 0, 0), est(31, 0, 0, 0), est(32, 0, 0, 0), est(33, 0, 0, 0)],
  }));
  assert.equal(a.cal.inicio, '2026-11-12');
  assert.deepEqual(a.lembretes, [
    { oc: 30, dia: a.cal.diaDe('2026-12-11'), concluido: false, atrasado: false },
    { oc: 31, dia: a.hojeDia, concluido: false, atrasado: true },
    { oc: 32, dia: a.cal.diaDe('2026-11-18'), concluido: true, atrasado: false },
  ]);
});

test('10. Sem estimativa: só pedidos sem nada de montagem, painéis ou acabamento apontado', () => {
  const fim = (r: number) => ap('2026-11-20 08:00:00', '2026-11-20 16:00:00', r);
  const a = montarAgenda(dados({
    pedidos: [
      pedido(60, { montagem: fim(1), paineis: fim(3), acabamento: fim(3) }), // tudo concluído → fora
      pedido(61, { montagem: fim(1) }), // montagem feita → em produção, fora (estima pelo bloco)
      pedido(62, { montagem: fim(1), acabamento: fim(3) }), // sem painéis, montagem e acabamento feitos → fora
      pedido(63, { prazo: null, montagem: fim(1) }), // sem prazo mas já em produção → fora
      pedido(64, { paineis: ap('2026-11-24 08:00:00', null, 3) }), // painéis em andamento → fora
      pedido(65), // nada apontado → entra
      pedido(66, { prazo: null }), // nada apontado e sem prazo → entra travado
      pedido(67, { previos: { corte: fim(2), duplagem: ap(null, null, null), coladeira: ap(null, null, null), usinagem: ap(null, null, null) } }), // só prévios → entra
    ],
  }));
  assert.deepEqual(a.semEstimativa, [{ oc: 65, semPrazo: false }, { oc: 66, semPrazo: true }, { oc: 67, semPrazo: false }]);
});

test('11. contador de prazo: peça aberta atrasada conta; concluída não; fila atrasada continua contando', () => {
  const a = montarAgenda(dados({
    config: { margemDias: 0 },
    pedidos: [
      // peça em andamento (estimativa 12 = 3 dias úteis a partir de 25/11) com prazo amanhã → atrasada
      pedido(1, { prazo: '2026-11-26', montagem: ap('2026-11-25 07:30:00', null, 1) }),
      // peça em pausa no prazo folgado → não conta
      pedido(2, { prazo: '2026-12-30', montagem: ap('2026-11-25 07:30:00', null, 2) }),
      // peça concluída com prazo vencido → não conta
      pedido(3, { prazo: '2026-11-24', montagem: ap('2026-11-23 08:00:00', '2026-11-25 10:00:00', 3) }),
      // bloco da fila que passa do prazo → conta
      pedido(4, { prazo: '2026-11-26' }),
    ],
    estimativas: [est(1, 12), est(2, 4), est(3, 4), est(4, 12)],
  }));
  const peca = (oc: number) => a.pecas.find((p) => p.oc === oc);
  assert.equal(peca(1)?.estado, 'andamento');
  assert.equal(peca(3)?.estado, 'concluido');
  assert.equal(a.fila.filter((b) => b.passaDoPrazo).length, 1);
  assert.equal(a.passamDoPrazo, 2); // 1 peça aberta atrasada + 1 bloco da fila
});

test('pedido marcado como Pronto: fora de Sem estimativa e da fila; lembrete conta como concluído', () => {
  const a = montarAgenda(dados({
    pedidos: [
      pedido(80, { prazo: '2024-10-31', pronto: '2024-11-05' }), // embalado aguardando pagamento, sem estimativa
      pedido(81, { prazo: '2026-12-10', pronto: '2026-11-20' }), // pronto, com estimativa: sem bloco na fila
      pedido(82, { prazo: '2026-12-11', pronto: '2026-11-20' }), // pronto, 0/0/0: lembrete concluído
      pedido(83, { prazo: '2026-12-10' }), // normal: continua em Sem estimativa
    ],
    estimativas: [est(81, 4, 2, 2), est(82, 0, 0, 0)],
  }));
  assert.deepEqual(a.semEstimativa, [{ oc: 83, semPrazo: false }]);
  assert.equal(a.fila.filter((b) => b.oc === 81).length, 0);
  assert.deepEqual(a.lembretes.find((l) => l.oc === 82), { oc: 82, dia: a.cal.diaDe('2026-12-11'), concluido: true, atrasado: false });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { DadosAgenda, PedidoAgenda, Estimativa, Apontamento, PostoUsuario } from '../../src/features/agenda/engine/tipos.ts';
import { Q } from '../../src/features/agenda/engine/calendario.ts';
import { montarAgenda } from '../../src/features/agenda/engine/montar.ts';
import { buscarNaAgenda } from '../../src/features/agenda/engine/busca.ts';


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


test('1. "joao" acha "Cliente João" (sem acento e sem maiúsculas)', () => {
  const ag = montarAgenda(dados({ pedidos: [pedido(10, { cliente: 'Cliente João' }), pedido(11)], estimativas: [est(10, 4), est(11, 4)] }));
  assert.deepEqual(buscarNaAgenda(ag, 'joao').map((r) => r.oc), [10]);
});

test('2. consulta com acento ("joão") acha "Cliente Joao"', () => {
  const ag = montarAgenda(dados({ pedidos: [pedido(10, { cliente: 'Cliente Joao' })], estimativas: [est(10, 4)] }));
  assert.deepEqual(buscarNaAgenda(ag, 'JOÃO').map((r) => r.oc), [10]);
});

test('3. "123" acha a O.C. 1001234', () => {
  const ag = montarAgenda(dados({ pedidos: [pedido(1001234), pedido(55)], estimativas: [est(1001234, 4), est(55, 4)] }));
  assert.deepEqual(buscarNaAgenda(ag, '123').map((r) => r.oc), [1001234]);
});

test('4. 12 possíveis → volta no máximo 10, ordenados por prazo e O.C.', () => {
  const peds = Array.from({ length: 12 }, (_, i) => pedido(200 + i, { prazo: i === 0 ? '2026-12-30' : '2026-12-20' }));
  const ag = montarAgenda(dados({ pedidos: peds, estimativas: peds.map((p) => est(p.oc, 2)) }));
  const r = buscarNaAgenda(ag, 'cliente');
  assert.equal(r.length, 10);
  assert.deepEqual(r.map((x) => x.oc), [201, 202, 203, 204, 205, 206, 207, 208, 209, 210]);
});

test('5. pedido sem estimativa → sem-estimativa', () => {
  const ag = montarAgenda(dados({ pedidos: [pedido(20)] }));
  assert.equal(buscarNaAgenda(ag, '20')[0].onde.tipo, 'sem-estimativa');
});

test('6. montagem na fila → bloco com o primeiro slot', () => {
  const ag = montarAgenda(dados({ pedidos: [pedido(30)], estimativas: [est(30, 4, 4)] }));
  const b = ag.fila.find((x) => x.oc === 30 && x.setor === 'M');
  assert.ok(b);
  const o = buscarNaAgenda(ag, '30')[0].onde;
  assert.equal(o.tipo, 'bloco');
  assert.equal(o.id, b.id);
  assert.equal(o.slot, b.slots[0]);
});

test('7. peça agrupada → aponta a peça que ocupa o quarto', () => {
  const ag = montarAgenda(dados({ pedidos: [pedido(40)], estimativas: [est(40, 4)] }));
  ag.pecas.push(
    { id: 'dest', oc: 99, setor: 'M', partes: [], postoId: M1, usuarioId: 1, inicio: 5, slots: [5, 6], estado: 'andamento', estimativa: null, realizado: null, estourou: false },
    { id: 'agr', oc: 40, setor: 'M', partes: [], postoId: M1, usuarioId: 1, inicio: 5, slots: [], estado: 'concluido', estimativa: null, realizado: null, estourou: false, agrupadaEm: 'dest' },
  );
  const o = buscarNaAgenda(ag, '40')[0].onde;
  assert.deepEqual(o, { tipo: 'peca', id: 'dest', slot: 5 });
});

test('8. só lembrete → avulsa no slot do dia', () => {
  const ag = montarAgenda(dados({ pedidos: [pedido(50)], estimativas: [est(50, 0, 0, 0)] }));
  const l = ag.lembretes.find((x) => x.oc === 50);
  assert.ok(l);
  assert.deepEqual(buscarNaAgenda(ag, '50')[0].onde, { tipo: 'avulsa', slot: l.dia * Q });
});

test('9. só em semPosto → fora', () => {
  // Estimativa gigante: o bloco não cabe em nenhum posto
  const ag = montarAgenda(dados({ pedidos: [pedido(60)], estimativas: [est(60, 100000)] }));
  assert.ok(ag.semPosto.some((b) => b.oc === 60));
  assert.equal(buscarNaAgenda(ag, '60')[0].onde.tipo, 'fora');
});

test('10. texto vazio ou só espaços → []', () => {
  const ag = montarAgenda(dados({ pedidos: [pedido(10)], estimativas: [est(10, 4)] }));
  assert.deepEqual(buscarNaAgenda(ag, ''), []);
  assert.deepEqual(buscarNaAgenda(ag, '   '), []);
});

test('11. trabalho feito no sábado (visto no próprio sábado) → acha como peça na segunda', () => {
  const ag = montarAgenda(dados({
    agora: '2026-11-28 14:00:00', // sábado
    pedidos: [pedido(70, { montagem: ap('2026-11-28 08:00:00', '2026-11-28 12:00:00', 1) })],
    estimativas: [est(70, 4)],
  }));
  const p = ag.pecas.find((x) => x.oc === 70);
  assert.ok(p);
  assert.equal(p.slots.length, 1);
  const o = buscarNaAgenda(ag, '70')[0].onde;
  assert.deepEqual(o, { tipo: 'peca', id: p.id, slot: p.slots[0] });
  assert.equal(o.slot, (ag.cal.diaDe('2026-11-30')) * Q); // primeiro ¼ da segunda
});

test('12. cliente vazio vindo do banco não quebra a busca', () => {
  const ped = pedido(71);
  (ped as unknown as { cliente: string | null }).cliente = null;
  const ag = montarAgenda(dados({ pedidos: [ped], estimativas: [est(71, 4)] }));
  assert.deepEqual(buscarNaAgenda(ag, 'cliente'), []);
  const r = buscarNaAgenda(ag, '71');
  assert.equal(r.length, 1);
  assert.equal(r[0].cliente, '');
});

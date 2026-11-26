import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { DadosAgenda, PedidoAgenda, Estimativa, Apontamento, PostoUsuario } from '../../src/features/agenda/engine/tipos.ts';
import { criarCalendario, Q } from '../../src/features/agenda/engine/calendario.ts';
import { lerApontamentos } from '../../src/features/agenda/engine/apontamentos.ts';

// Calendário de teste: começa na segunda 09/11/2026. Hoje (25/11, quarta) = dia 16.
// Atenção: 20/11 é feriado (Consciência Negra).
const cal = criarCalendario('2026-11-09', 60);
const HOJE = cal.diaDe('2026-11-25');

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
const peca = (r: ReturnType<typeof lerApontamentos>, oc: number) => {
  const p = r.pecas.find((x) => x.oc === oc);
  assert.ok(p, `peça da O.C. ${oc} não encontrada`);
  return p;
};

test('1. montagem iniciada e terminada vira peça concluída com todos os quartos', () => {
  const r = lerApontamentos(dados({
    pedidos: [pedido(1, { montagem: ap('2026-11-23 09:00:00', '2026-11-25 16:00:00', 1) })],
    estimativas: [est(1, 8)],
  }), cal);
  assert.equal(r.pecas.length, 1);
  const p = r.pecas[0];
  assert.equal(p.postoId, M1);
  assert.equal(p.setor, 'M');
  assert.deepEqual(p.partes, ['montagem']);
  assert.equal(p.usuarioId, 1);
  assert.equal(p.estado, 'concluido');
  assert.equal(p.inicio, cal.diaDe('2026-11-23') * Q);
  assert.deepEqual(p.slots, faixa(cal.diaDe('2026-11-23') * Q, HOJE * Q + 3));
  assert.equal(p.realizado, null);
  assert.equal(p.estourou, false);
});

test('2. bloco sem fim e outro começando depois no posto fixo → pausa', () => {
  const r = lerApontamentos(dados({
    pedidos: [
      pedido(1, { montagem: ap('2026-11-23 09:00:00', null, 1) }),
      pedido(2, { montagem: ap('2026-11-24 09:00:00', null, 1) }),
    ],
    estimativas: [est(1, 8), est(2, 8)],
  }), cal);
  const p1 = peca(r, 1), p2 = peca(r, 2);
  assert.equal(p1.estado, 'pausa');
  assert.equal(p1.slots[p1.slots.length - 1], p2.inicio - 1);
  assert.deepEqual(p1.slots, faixa(cal.diaDe('2026-11-23') * Q, cal.diaDe('2026-11-24') * Q - 1));
  assert.equal(p1.realizado, 4);
  assert.equal(p2.estado, 'andamento');
  assert.equal(p2.inicio, cal.diaDe('2026-11-24') * Q);
  // estimativa 8 = 2 dias (ter e qua) → termina no fim de hoje
  assert.deepEqual(p2.slots, faixa(cal.diaDe('2026-11-24') * Q, HOJE * Q + 3));
  assert.equal(p2.realizado, 4 + 3);
  assert.equal(p2.estourou, false);
});

test('3. Bancada Livre: duas pessoas no mesmo horário → as duas em andamento', () => {
  const r = lerApontamentos(dados({
    pedidos: [
      pedido(3, { montagem: ap('2026-11-24 09:00:00', null, 4) }),
      pedido(4, { montagem: ap('2026-11-24 09:00:00', null, 5) }),
    ],
    estimativas: [est(3, 4), est(4, 4)],
  }), cal);
  const p3 = peca(r, 3), p4 = peca(r, 4);
  assert.equal(p3.postoId, BANCADA);
  assert.equal(p4.postoId, BANCADA);
  assert.equal(p3.estado, 'andamento');
  assert.equal(p4.estado, 'andamento');
  assert.equal(r.pecas.filter((p) => p.estado === 'pausa').length, 0);
  assert.equal(p3.usuarioId, 4);
  assert.equal(p4.usuarioId, 5);
});

test('4a. painéis e acabamento em postos diferentes → duas peças', () => {
  const r = lerApontamentos(dados({
    pedidos: [pedido(5, {
      paineis: ap('2026-11-24 09:00:00', null, 3),
      acabamento: ap('2026-11-24 13:00:00', null, 4),
    })],
    estimativas: [est(5, null, 4, 2)],
  }), cal);
  assert.equal(r.pecas.length, 2);
  const pa = r.pecas.find((p) => p.partes[0] === 'paineis');
  const ac = r.pecas.find((p) => p.partes[0] === 'acabamento');
  assert.ok(pa && ac);
  assert.deepEqual(pa.partes, ['paineis']);
  assert.equal(pa.postoId, C1);
  assert.equal(pa.estimativa, 4);
  assert.equal(pa.setor, 'C');
  assert.deepEqual(ac.partes, ['acabamento']);
  assert.equal(ac.postoId, BANCADA);
  assert.equal(ac.estimativa, 2);
});

test('4b. painéis e acabamento pela mesma pessoa → uma peça só com a soma da estimativa', () => {
  const r = lerApontamentos(dados({
    pedidos: [pedido(5, {
      paineis: ap('2026-11-24 13:00:00', null, 3),
      acabamento: ap('2026-11-24 09:00:00', null, 3),
    })],
    estimativas: [est(5, null, 4, 2)],
  }), cal);
  assert.equal(r.pecas.length, 1);
  const p = r.pecas[0];
  assert.deepEqual(p.partes, ['paineis', 'acabamento']);
  assert.equal(p.postoId, C1);
  assert.equal(p.estimativa, 6);
  assert.equal(p.inicio, cal.diaDe('2026-11-24') * Q); // o início mais cedo das duas partes
});

test('4c. só uma parte começou → uma peça com a estimativa somada', () => {
  const r = lerApontamentos(dados({
    pedidos: [pedido(5, { paineis: ap('2026-11-24 09:00:00', '2026-11-24 16:00:00', 3) })],
    estimativas: [est(5, null, 4, 2)],
  }), cal);
  assert.equal(r.pecas.length, 1);
  const p = r.pecas[0];
  assert.deepEqual(p.partes, ['paineis']);
  assert.equal(p.estimativa, 6);
  // o acabamento (estimado) ainda não terminou → o bloco de customização continua em andamento
  assert.equal(p.estado, 'andamento');
});

test('5. início por pessoa sem posto → A conferir, nenhuma peça', () => {
  const r = lerApontamentos(dados({
    pedidos: [pedido(6, { montagem: ap('2026-11-24 09:00:00', null, 6) })],
    estimativas: [est(6, 4)],
  }), cal);
  assert.equal(r.pecas.length, 0);
  assert.deepEqual(r.aConferir, [{ oc: 6, setor: 'M', parte: 'montagem', usuarioId: 6, inicio: '2026-11-24 09:00:00' }]);
});

test('6. sem responsável e início = fim no mesmo dia → peça avulsa concluída', () => {
  const r = lerApontamentos(dados({
    pedidos: [
      pedido(7, { montagem: ap('2026-11-24 10:00:00', '2026-11-24 10:00:00', null) }),
      pedido(8, { acabamento: ap('2026-11-23 08:00:00', '2026-11-23 15:00:00', null) }),
    ],
  }), cal);
  assert.equal(r.pecas.length, 0);
  assert.equal(r.aConferir.length, 0);
  assert.equal(r.avulsasConcluidas.has(7), true);
  assert.equal(r.avulsasConcluidas.has(8), true);
});

test('7. início antigo sem fim → andamento até hoje, estourou e realizado', () => {
  const r = lerApontamentos(dados({
    pedidos: [pedido(9, { montagem: ap('2026-11-10 07:30:00', null, 1) })], // 10 dias úteis atrás (20/11 é feriado)
    estimativas: [est(9, 2)],
  }), cal);
  const p = peca(r, 9);
  assert.equal(p.estado, 'andamento');
  assert.equal(p.slots[p.slots.length - 1], HOJE * Q + 3);
  assert.equal(p.estourou, true);
  // 10 dias úteis inteiros (40 quartos) + 3 quartos de hoje até 14h
  assert.equal(p.realizado, 43);
  // o feriado não entra nos quartos da peça
  const feriado = cal.diaDe('2026-11-20');
  assert.equal(p.slots.some((s) => Math.floor(s / Q) === feriado), false);
});

test('8. fim antes do início → não quebra; peça concluída com 1 quarto', () => {
  const r = lerApontamentos(dados({
    pedidos: [pedido(10, { montagem: ap('2026-11-24 13:30:00', '2026-11-23 09:00:00', 1) })],
    estimativas: [est(10, 4)],
  }), cal);
  const p = peca(r, 10);
  assert.equal(p.estado, 'concluido');
  assert.deepEqual(p.slots, [cal.diaDe('2026-11-24') * Q + 2]);
});

test('9. fimTravado do posto = slot seguinte ao último quarto da última peça', () => {
  const r = lerApontamentos(dados({
    pedidos: [
      pedido(1, { montagem: ap('2026-11-16 09:00:00', '2026-11-17 16:00:00', 1) }),
      pedido(2, { montagem: ap('2026-11-18 09:00:00', null, 1) }),
    ],
    estimativas: [est(1, 8), est(2, 40)],
  }), cal);
  const p2 = peca(r, 2);
  assert.equal(p2.estado, 'andamento');
  // estimativa 40 a partir de 18/11 passa do fim de hoje → o fim previsto manda
  const ultimo = p2.slots[p2.slots.length - 1];
  assert.ok(ultimo > HOJE * Q + 3);
  assert.equal(r.fimTravado[M1], ultimo + 1);
  // posto sem peça fica com 0
  assert.equal(r.fimTravado[M2], 0);
});

test('10. transferência: o posto vem da passagem válida no horário do início', () => {
  const r = lerApontamentos(dados({
    postoUsuario: [
      passagem(1, M1, null, '2026-11-24 10:00:00'),
      passagem(1, M2, '2026-11-24 10:00:00', null),
      passagem(6, M2, '2026-11-01 00:00:00', '2026-11-20 00:00:00'),
      passagem(3, C1),
    ],
    pedidos: [
      pedido(11, { montagem: ap('2026-11-23 09:00:00', '2026-11-23 16:00:00', 1) }),
      pedido(12, { montagem: ap('2026-11-25 07:30:00', null, 1) }),
      pedido(13, { montagem: ap('2026-11-19 07:30:00', '2026-11-19 16:00:00', 6) }),
    ],
    estimativas: [est(11, 4), est(12, 4), est(13, 4)],
  }), cal);
  const p11 = peca(r, 11), p12 = peca(r, 12), p13 = peca(r, 13);
  assert.equal(p11.postoId, M1);
  assert.equal(p12.postoId, M2);
  assert.equal(p13.postoId, M2);
  assert.equal(p13.usuarioId, 6);
  assert.equal(p13.estado, 'concluido');
  assert.deepEqual(p13.slots, faixa(cal.diaDe('2026-11-19') * Q, cal.diaDe('2026-11-19') * Q + 3));
  // nas peças de M2 nenhum quarto se repete
  const m2 = r.pecas.filter((p) => p.postoId === M2).flatMap((p) => p.slots);
  assert.equal(new Set(m2).size, m2.length);
  assert.equal(p12.estado, 'andamento');
  assert.equal(r.aConferir.length, 0);
});

test('11. passagem só a partir de hoje e apontamento de ontem → ontem vai para A conferir', () => {
  const r = lerApontamentos(dados({
    postoUsuario: [passagem(6, M2, '2026-11-25 00:00:00', null)],
    pedidos: [
      pedido(14, { montagem: ap('2026-11-24 09:00:00', null, 6) }),
      pedido(15, { montagem: ap('2026-11-25 09:00:00', null, 6) }),
    ],
    estimativas: [est(14, 4), est(15, 4)],
  }), cal);
  assert.deepEqual(r.aConferir.map((i) => i.oc), [14]);
  assert.equal(peca(r, 15).postoId, M2);
  assert.equal(r.pecas.some((p) => p.oc === 14), false);
});

// ── Casos de borda extras ──────────────────────────────────────────

test('início antes da janela do calendário → começa no slot 0 e o realizado conta o histórico todo', () => {
  const r = lerApontamentos(dados({
    pedidos: [pedido(16, { montagem: ap('2026-11-06 07:30:00', null, 1) })], // sexta antes da janela
    estimativas: [est(16, 4)],
  }), cal);
  const p = peca(r, 16);
  assert.equal(p.inicio, 0);
  assert.equal(p.slots[0], 0);
  assert.equal(p.realizado, 4 + 11 * 4 + 3); // sexta 06/11 + 11 dias úteis da janela antes de hoje (20/11 é feriado) + 3 de hoje
});

test('peça concluída inteira antes da janela é descartada', () => {
  const r = lerApontamentos(dados({
    pedidos: [pedido(17, { montagem: ap('2026-11-03 07:30:00', '2026-11-04 16:00:00', 1) })],
    estimativas: [est(17, 4)],
  }), cal);
  assert.equal(r.pecas.length, 0);
});

test('passagem para o posto Sem Mont./Custom. não recebe peça → A conferir', () => {
  const r = lerApontamentos(dados({
    postoUsuario: [passagem(1, AVULSAS)],
    pedidos: [pedido(18, { montagem: ap('2026-11-24 09:00:00', null, 1) })],
    estimativas: [est(18, 4)],
  }), cal);
  assert.equal(r.pecas.length, 0);
  assert.deepEqual(r.aConferir.map((i) => i.oc), [18]);
  assert.equal(AVULSAS in r.fimTravado, false);
});

test('posto inativo continua mostrando o histórico', () => {
  const d = dados({
    pedidos: [pedido(19, { montagem: ap('2026-11-23 09:00:00', '2026-11-23 16:00:00', 2) })],
    estimativas: [est(19, 4)],
  });
  d.postos = d.postos.map((p) => (p.id === M2 ? { ...p, ativo: false } : p));
  const r = lerApontamentos(d, cal);
  assert.equal(peca(r, 19).postoId, M2);
});

test('andamento iniciado hoje: realizado conta só os quartos da peça já começados', () => {
  const r = lerApontamentos(dados({
    pedidos: [pedido(20, { montagem: ap('2026-11-25 13:00:00', null, 1) })],
    estimativas: [est(20, 1)],
  }), cal);
  const p = peca(r, 20);
  assert.equal(p.realizado, 1); // só o ¼ das 13h
  assert.equal(p.estourou, false); // fim previsto (15h15) ainda não passou
  assert.deepEqual(p.slots, [HOJE * Q + 2, HOJE * Q + 3]); // estica até o fim de hoje
});

test('estimativa ausente → duração 1 e estimativa null', () => {
  const r = lerApontamentos(dados({
    pedidos: [pedido(21, { montagem: ap('2026-11-24 09:00:00', null, 1) })],
  }), cal);
  const p = peca(r, 21);
  assert.equal(p.estimativa, null);
  assert.equal(p.estourou, true);
});

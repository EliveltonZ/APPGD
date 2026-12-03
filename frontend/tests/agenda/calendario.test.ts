import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pascoa, sugestoesFeriados } from '../../src/features/agenda/engine/feriados.ts';
import { criarCalendario, slotDe, quartosPassados, avancarUteis, Q } from '../../src/features/agenda/engine/calendario.ts';

test('pascoa calcula a data certa', () => {
  assert.equal(pascoa(2026), '2026-04-05');
  assert.equal(pascoa(2027), '2027-03-28');
});

test('sugestoesFeriados traz os feriados e facultativos', () => {
  const s = sugestoesFeriados(2026);
  assert.deepEqual(s['2026-12-08'], { tipo: 'feriado', nome: 'Aniversário de Diadema' });
  assert.deepEqual(s['2026-04-03'], { tipo: 'feriado', nome: 'Sexta-feira Santa' });
  assert.equal(s['2026-02-16'].tipo, 'facultativo');
  assert.equal(s['2026-02-16'].nome, 'Carnaval');
  assert.equal(s['2026-02-17'].tipo, 'facultativo');
  assert.equal(s['2026-02-17'].nome, 'Carnaval');
  assert.equal(s['2026-02-18'].nome, 'Quarta-feira de Cinzas');
  assert.deepEqual(s['2026-06-04'], { tipo: 'facultativo', nome: 'Corpus Christi' });
  assert.equal(s['2026-07-09'].tipo, 'feriado');
});

test('calendário: fim de semana e feriado não são úteis', () => {
  const cal = criarCalendario('2026-11-16', 30); // segunda
  assert.equal(cal.util(0), true);
  assert.equal(cal.util(5), false); // sábado
  assert.equal(cal.util(6), false); // domingo
  const d = cal.diaDe('2026-11-20');
  assert.equal(cal.util(d), false);
  assert.equal(cal.feriado(d), 'Consciência Negra');
  assert.equal(cal.data(d), '2026-11-20');
});

test('calendário: facultativo é dia normal com aviso', () => {
  const cal = criarCalendario('2026-02-16', 10);
  assert.equal(cal.util(0), true);
  assert.equal(cal.facultativo(0), 'Carnaval');
  assert.equal(cal.feriado(0), null);
});

test('calendário atravessa a virada de ano', () => {
  const cal = criarCalendario('2026-12-28', 10);
  assert.equal(cal.data(4), '2027-01-01');
  assert.equal(cal.util(4), false); // Confraternização
});

test('slotDe converte horário em quarto de dia', () => {
  const cal = criarCalendario('2026-11-16', 30);
  assert.equal(slotDe(cal, '2026-11-17 07:40:00', 'inicio'), 1 * Q + 0);
  assert.equal(slotDe(cal, '2026-11-17 10:00:00', 'inicio'), 1 * Q + 1);
  assert.equal(slotDe(cal, '2026-11-17 12:30:00', 'inicio'), 1 * Q + 2);
  assert.equal(slotDe(cal, '2026-11-17 12:30:00', 'fim'), 1 * Q + 1);
  assert.equal(slotDe(cal, '2026-11-17 16:00:00', 'inicio'), 1 * Q + 3);
  assert.equal(slotDe(cal, '2026-11-21 09:00:00', 'inicio'), cal.diaDe('2026-11-23') * Q);
  // fim em dia parado vai para o último quarto útil anterior (sexta é feriado 20 → quinta 19)
  assert.equal(slotDe(cal, '2026-11-22 09:00:00', 'fim'), cal.diaDe('2026-11-19') * Q + 3);
});

test('quartosPassados', () => {
  assert.equal(quartosPassados('2026-11-17 07:00:00'), 0);
  assert.equal(quartosPassados('2026-11-17 09:45:00'), 2);
  assert.equal(quartosPassados('2026-11-17 18:00:00'), 4);
});

test('avancarUteis pula dias parados', () => {
  const cal = criarCalendario('2026-11-16', 30);
  // 2 quartos a partir do último quarto de quinta (19) → sexta feriado, sáb, dom pulados
  const ini = cal.diaDe('2026-11-19') * Q + 3;
  assert.equal(avancarUteis(cal, ini, 2), cal.diaDe('2026-11-23') * Q + 1);
  assert.equal(avancarUteis(cal, 0, 3), 3);
});

test('avancarUteis lança erro se nunca achar quarto livre', () => {
  const cal = criarCalendario('2026-11-16', 30);
  assert.throws(() => avancarUteis(cal, 0, 1, () => false), /horizonte excedido/);
});

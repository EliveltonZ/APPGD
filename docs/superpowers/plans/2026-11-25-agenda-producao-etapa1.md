# Agenda de Produção — Etapa 1 ("ver a fábrica de verdade") — Plano de Implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans para executar este plano tarefa por tarefa. Os passos usam caixas (`- [ ]`) para acompanhamento.

**Objetivo:** tela Fábrica → Agenda (`/fabrica/agenda`) que lê pedidos e apontamentos reais, posiciona a fila de montagem e customização em "Mais cedo possível" e permite cadastrar postos e estimativas.

**Arquitetura:** o backend expõe um endpoint único de leitura (`GET /api/agenda`) e alguns de escrita (postos, estimativas, config). O cálculo da agenda roda no navegador, num "motor" em TypeScript puro (`frontend/src/features/agenda/engine/`), sem React e sem acesso à rede — por isso pode ser testado com o executor de testes do próprio Node (`node --test`), sem instalar nada. A tela React só desenha o resultado do motor.

**Stack:** Express 4 + Sequelize (CommonJS) · React 19 + TS + Vite · Postgres (Supabase) · testes com `node:test` (embutido no Node 24 — nenhuma dependência nova).

**Spec:** `docs/superpowers/specs/2026-11-25-agenda-producao-design.md` (ler inteiro antes de começar).
**Referência visual e de comportamento:** `docs/superpowers/specs/2026-11-25-agenda-prototipo.html` (cópia do protótipo aprovado, dados fictícios; abrir no navegador). Funções do protótipo citadas abaixo estão nesse arquivo.

## Restrições globais

- Branch `claude/agenda-producao`. Antes de cada tarefa: `git fetch` e, se `origin/main` tiver commits novos, avisar e trazer (`git merge origin/main`) antes de continuar.
- Nenhuma dependência nova (npm). Testes só com `node:test` / `node:assert`.
- **Nunca gravar em `tblProjetos` nem `tblProducao`.** A agenda só lê essas tabelas.
- Só tabelas **novas**; nenhuma alteração em tabela existente além das 2 colunas de permissão em `tblUsuario`. Toda tabela nova com `ENABLE ROW LEVEL SECURITY`, sem policy.
- Migrations: só gerar e mostrar. **Quem aplica é o Matheus** (`npm run migrate -w backend`), depois do ok dele. Banco único (teste = produção).
- Leitura `rp('agenda_ver')`; toda escrita `rp('agenda_editar')`.
- Nomes de tabela só via `backend/src/config/tables.js`.
- Textos livres (nome de posto) com limite de 60 caracteres, validados no backend.
- Nenhum dado real de cliente ou nome real de funcionário em testes, exemplos ou commits — use "Cliente Teste", "Pessoa 1" etc.
- Comentários e mensagens de commit em português, no passado, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Arquivos compartilhados com o Elivelton (`appRoutes.ts`, `tables.js`, `routes/index.js`, `main.tsx`, `usuariosRepository.js`, `tblUsuario.js`, `services/usuarios.ts`, `init-models.js`): ao terminar a tarefa que os altera, listar para o Matheus avisar o Elivelton.
- Motor (`engine/`): só sintaxe que o Node consegue rodar sem compilar — `import type` para tipos, imports entre arquivos do motor **com extensão `.ts`**, sem `enum`/`namespace` (o `tsconfig.app.json` já tem `allowImportingTsExtensions` e `erasableSyntaxOnly`).
- `npm run build` sem erros ao fim de toda tarefa que mexe no frontend.

## Decisões do construtor (spec seção 12) tomadas neste plano

- Cálculo no navegador; um endpoint de leitura único.
- Tabelas: `tblAgendaPostos`, `tblAgendaPostoUsuario`, `tblAgendaEstimativa`, `tblAgendaConfig` (chave/valor).
- Janela da agenda: começa no menor entre hoje e o início do bloco em andamento mais antigo, limitado a 30 dias para trás; o motor calcula até 400 dias à frente e a tela mostra até 7 dias depois do último bloco.
- Horários do terminal chegam do backend como texto `"AAAA-MM-DD HH:MM:SS"` já em horário de Brasília (`fmtDate` de `utils/dateBR.js`). O motor nunca usa fuso do navegador para eles.
- **Histórico de postos (decisão do Matheus):** `tblAgendaPostoUsuario` guarda passagens com `desde`/`ate`. O bloco apontado fica no posto em que a pessoa estava **no horário do início** do apontamento — não vai junto quando ela é transferida. A fila futura usa as ligações abertas (`ate` vazio).
  - Primeira ligação de uma pessoa: `desde` vazio = "desde sempre" (senão os apontamentos dos últimos 30 dias cairiam todos em A conferir no primeiro dia).
  - Transferência: fecha a passagem aberta com `ate = agora` e abre outra com `desde = agora`.
  - Ligação criada hoje e mudada no mesmo dia = correção de engano: a linha é apagada (e a nova herda o `desde` dela), sem gerar histórico.
- **Pedido sem data de entrega (decisão do Matheus):** nunca entra na fila. Fica em "Sem estimativa" com o aviso "sem data de entrega — cadastre no pedido", e salvar a estimativa é bloqueado na tela e recusado pelo backend (400). Se perder a data depois de ter estimativa, volta para essa lista (a estimativa fica guardada); apontamentos já feitos continuam aparecendo na grade.
- Bloco iniciado sem estimativa aparece com 1 quarto de duração e o ambiente continua listado em "Sem estimativa".
- Bancada Livre: a detecção de pausa é **por pessoa**, não por posto; na tela, a Bancada tem uma subcoluna por pessoa ligada a ela.
- Permissões novas começam `false` para todos; o Matheus marca as dele em Configurações → Acessos (e sai/entra de novo para o token pegar).

## Ponto de atenção (Review Focus)

1. **Bancada Livre com várias pessoas ao mesmo tempo** — dois blocos simultâneos de pessoas diferentes na Bancada não podem virar "Em pausa". (Teste na Tarefa 6.)
2. **Fim apontado antes do início, ou início sem fim há semanas** — não pode quebrar a tela: fim < início é tratado como fim = início; início antigo sem fim estica até hoje e é marcado "passou do tempo estimado". (Teste na Tarefa 6.)
3. **Pessoa transferida de posto, ou ligada a um posto que já foi de outra pessoa** — os blocos antigos dela continuam no posto onde foram feitos e nada se sobrepõe; a correção no mesmo dia não deixa histórico. (Testes nas Tarefas 3 e 6.)
4. **Nenhum posto de um setor com pessoa** (ex.: todos de férias e desligados) — a fila daquele setor não pode sumir em silêncio: os blocos vão para "Sem posto disponível" dentro de A conferir, com o aviso "Cadastre uma pessoa num posto de Montagem/Customização". (Teste na Tarefa 7.)
5. **Estimativa com valor absurdo** (negativo, fracionado, texto, > 200 quartos) — o backend recusa com 400 e mensagem por campo. (Teste na Tarefa 3.)

---

## Mapa de arquivos

**Backend (criar)**
- `backend/src/migrations/20261126100000-add-agenda-permissions-to-tblUsuario.js`
- `backend/src/migrations/20261126100100-create-agenda-tables.js`
- `backend/src/models/tblAgendaPostos.js`, `tblAgendaPostoUsuario.js`, `tblAgendaEstimativa.js`, `tblAgendaConfig.js`
- `backend/src/repositories/agendaRepository.js` — único que fala com o banco
- `backend/src/services/agendaService.js` — validação e montagem da resposta (funções puras exportadas)
- `backend/src/controllers/agendaController.js`
- `backend/src/routes/agenda.js`
- `backend/tests/agenda/agendaService.test.js`

**Backend (alterar)**
- `backend/src/config/tables.js`, `backend/src/models/init-models.js`, `backend/src/models/tblUsuario.js`, `backend/src/repositories/usuariosRepository.js`, `backend/src/routes/index.js`, `backend/package.json` (script `test`)

**Frontend (criar)**
- `frontend/src/features/agenda/engine/tipos.ts` — tipos compartilhados (dados vindos da API e resultado do motor)
- `frontend/src/features/agenda/engine/feriados.ts`
- `frontend/src/features/agenda/engine/calendario.ts`
- `frontend/src/features/agenda/engine/apontamentos.ts` — blocos iniciados/concluídos, pausa, A conferir
- `frontend/src/features/agenda/engine/fila.ts` — "Mais cedo possível", margem, atraso
- `frontend/src/features/agenda/engine/montar.ts` — junta tudo (`montarAgenda`)
- `frontend/src/features/agenda/engine/busca.ts`
- `frontend/tests/agenda/*.test.ts` (fora de `src/`, então o `tsc -b` do build não os vê)
- `frontend/src/services/agenda.ts`
- `frontend/src/pages/Fabrica/Agenda/index.tsx` + `Agenda.css`
- `frontend/src/features/agenda/components/` — `AgendaHeader.tsx`, `AgendaGrade.tsx`, `BlocoAgenda.tsx`, `PainelAgenda.tsx`, `DetalheBloco.tsx`, `DicaBloco.tsx`, `ModalSemEstimativa.tsx`, `ModalAConferir.tsx`, `ModalEstimativa.tsx`, `ModalPostos.tsx`, `BuscaAgenda.tsx`

**Frontend (alterar)**
- `frontend/src/config/appRoutes.ts`, `frontend/src/main.tsx`, `frontend/src/services/usuarios.ts`, `frontend/package.json` (script `test:agenda`)

---

### Task 1 (Tarefa 1): Migrations, models e nomes de tabela

**Arquivos:**
- Criar: as 2 migrations e os 4 models listados acima
- Alterar: `backend/src/config/tables.js`, `backend/src/models/init-models.js`

**Interfaces:**
- Produz (tables.js): `agendaPostos`, `agendaPostoUsuario`, `agendaEstimativa`, `agendaConfig` (`{ name, pk }`).
- Produz (models, exportados por `client/db`): `AgendaPostos`, `AgendaPostoUsuario`, `AgendaEstimativa`, `AgendaConfig`.

- [ ] **Passo 1: Migration de permissões** — copiar o estilo de `20261117100000-add-estoque-lancamento-solicitacao-permissions-to-tblUsuario.js`: colunas `agenda_ver` e `agenda_editar`, `BOOLEAN, allowNull: true, defaultValue: false`, numa transação; `down` remove as duas.

- [ ] **Passo 2: Migration das tabelas**, numa transação, com `ENABLE ROW LEVEL SECURITY` logo após cada `createTable`:

| Tabela | Colunas |
|---|---|
| `tblAgendaPostos` | `id` INTEGER pk autoincrement · `nome` VARCHAR(60) not null · `setor` CHAR(1) not null (`M`, `C`, `F`) · `tipo` VARCHAR(10) not null (`fixo`, `bancada`, `avulsas`) · `ordem` SMALLINT not null default 0 · `ativo` BOOLEAN not null default true |
| `tblAgendaPostoUsuario` (histórico de passagens) | `id` INTEGER pk autoincrement · `usuario_id` INTEGER not null · `posto_id` INTEGER not null FK → `tblAgendaPostos.id` (ON DELETE RESTRICT — postos são desativados, não apagados) · `desde` TIMESTAMP null (vazio = desde sempre) · `ate` TIMESTAMP null (vazio = passagem atual) · `criado_em` TIMESTAMP not null · índice único **parcial** em `usuario_id` `WHERE ate IS NULL` (garante 1 posto atual por pessoa) · índice em `posto_id` · CHECK `ate IS NULL OR desde IS NULL OR ate >= desde` |
| `tblAgendaEstimativa` | `ordemdecompra` BIGINT **pk** · `montagem`, `paineis`, `acabamento` SMALLINT null (quartos de dia) · `informado_por` INTEGER null · `informado_em` TIMESTAMP not null |
| `tblAgendaConfig` | `chave` VARCHAR(40) pk · `valor` VARCHAR(200) not null |

Dados iniciais no mesmo `up` (sem dados de cliente): postos `Posto M1`…`Posto M7` (setor M, fixo, ordem 1–7), `Posto C1`…`Posto C4` (setor C, fixo, ordem 11–14), `Bancada Livre` (F, bancada, 21), `Sem Mont./Custom.` (F, avulsas, 22); config `('margem_dias','2')`. `down` derruba as 4 tabelas na ordem inversa.

- [ ] **Passo 3: Models** — seguir `models/tblCorSetor.js` (atributos em camelCase com `field` em snake_case, `tableName: T.<chave>.name`, `timestamps: false`). Registrar os 4 em `init-models.js` e acrescentar as 4 chaves em `tables.js` numa seção `// ── Agenda de Produção`.

- [ ] **Passo 4: Conferir que os models carregam**

Run: `cd backend && node -e "const db=require('./src/client/db');console.log(['AgendaPostos','AgendaPostoUsuario','AgendaEstimativa','AgendaConfig'].every(k=>db[k]))"`
Esperado: `true` (só carrega; não consulta o banco).

- [ ] **Passo 5: Apresentar ao Matheus (skill `/migration`, passo 6)** — em linguagem simples: o que cada tabela guarda, que nada existente muda, que as permissões nascem desligadas para todos, e que `npm run migrate:undo -w backend` (duas vezes) desfaz. **Parar e aguardar o "pode aplicar".**

- [ ] **Passo 6: Depois que o Matheus aplicar** — `npm run migrate:status -w backend` mostra as 2 como `up`; consulta de amostra `SELECT nome, setor, tipo FROM "tblAgendaPostos" ORDER BY ordem` traz 13 postos. Entregar o texto do aviso ao Elivelton (modelo da skill `/migration`, passo 8).

- [ ] **Passo 7: Commit**

```bash
git add backend/src/migrations/2026112610* backend/src/models/tblAgenda*.js backend/src/models/init-models.js backend/src/config/tables.js
git commit -m "Criou tabelas da Agenda de Produção e permissões agenda_ver/agenda_editar"
```

---

### Task 2 (Tarefa 2): Permissões ligadas no sistema + página vazia no menu

**Arquivos:**
- Alterar: `backend/src/models/tblUsuario.js`, `backend/src/repositories/usuariosRepository.js`, `frontend/src/services/usuarios.ts`, `frontend/src/config/appRoutes.ts`, `frontend/src/main.tsx`
- Criar: `frontend/src/pages/Fabrica/Agenda/index.tsx` (provisório: título "Agenda de Produção" e texto "Em construção")

**Interfaces:**
- Produz: chaves de permissão `agenda_ver` (rota `/fabrica/agenda`, menu "Agenda", grupo `fabrica`) e `agenda_editar` (mesma rota, `hidden: true`); componente `AgendaPage` exportado por `pages/Fabrica/Agenda/index.tsx`.

- [ ] **Passo 1:** acrescentar `agendaVer`/`agendaEditar` (fields `agenda_ver`/`agenda_editar`) em `tblUsuario.js`, nos três lugares de `usuariosRepository.js` (`ACESSO_ATTRS`, `rowToSnake`, `atualizarAcessos`) e nos dois mapas de `services/usuarios.ts` — exatamente como `fabrica_solicitacao_interna`.
- [ ] **Passo 2:** em `appRoutes.ts`, logo após `fabrica_solicitacao_interna`: `buildSidebarList('agenda_ver', '/fabrica/agenda', 'fabrica', 'Agenda')` e `buildSidebarList('agenda_editar', '/fabrica/agenda', 'fabrica', 'Agenda (editar)', false, true)`. Em `main.tsx`, `agenda_ver: AgendaPage` e `agenda_editar: AgendaPage` no `PAGE_MAP`.
- [ ] **Passo 3: Build** — Run: `npm run build` · Esperado: termina sem erro de TypeScript.
- [ ] **Passo 4: Conferência manual** (`npm run dev`): em Configurações → Acessos aparecem as duas permissões; marcando `agenda_ver` para o próprio usuário, saindo e entrando, "Agenda" aparece em Fábrica e abre a página provisória; sem a permissão, `/fabrica/agenda` não abre.
- [ ] **Passo 5: Commit** — `"Ligou as permissões da Agenda no sistema e criou a página no menu Fábrica"`. Listar ao Matheus os arquivos compartilhados alterados.

---

### Task 3 (Tarefa 3): Backend — validação e montagem da resposta (funções puras, com testes)

**Arquivos:**
- Criar: `backend/src/services/agendaService.js`, `backend/tests/agenda/agendaService.test.js`
- Alterar: `backend/package.json` → `"test": "node --test \"tests/**/*.test.js\""`

**Interfaces:**
- Produz (`agendaService.js`):
  - `validarEstimativa(body, pedido) → { ordemdecompra:number, montagem:number|null, paineis:number|null, acabamento:number|null }` — lança `ValidationError` (`validation/ValidationError.js`) com `errors` por campo. `pedido` = `{ dataentrega }` lido do banco pelo controller, ou `null`: `null` → `errors.ordemdecompra` "Pedido não encontrado"; `dataentrega` vazia → `errors.prazo` "Pedido sem data de entrega — cadastre a data no pedido antes de informar a estimativa".
  - `planejarPessoasDoPosto({ postoId, usuarioIds, abertas, comHistorico, agora }) → { apagar:number[], fechar:{ id:number, ate:Date }[], criar:{ usuarioId:number, postoId:number, desde:Date|null }[] }` — regra do histórico (ver "Decisões"). `abertas` = ligações com `ate` vazio `{ id, usuarioId, postoId, desde:Date|null, criadoEm:Date }`; `comHistorico:Set<number>` = pessoas que já tiveram alguma ligação. Encerrar uma ligação: se `criadoEm` é do mesmo dia de `agora` (horário de Brasília) → `apagar` e a nova ligação da pessoa (se houver) herda o `desde` dela; senão → `fechar` com `ate = agora`. Nova ligação: `desde = agora`, ou `null` se a pessoa não está em `comHistorico`. Ligação aberta que já está no posto certo → nada muda.
  - `validarPosto(body) → { nome:string, setor:'M'|'C'|'F', tipo:'fixo'|'bancada'|'avulsas', ordem:number, ativo:boolean }`.
  - `validarPessoasDoPosto(posto, usuarioIds:number[]) → number[]` — lança se posto `fixo` recebe mais de 1 pessoa ou se `tipo === 'avulsas'` recebe alguma.
  - `validarConfig(body) → { margemDias:number }`.
  - `montarResposta({ projetos, producao, estimativas, postos, postoUsuario, usuarios, config, agora }) → DadosAgenda` (formato na Tarefa 4).
  - `apontamento(prod, etapa) → { inicio:string|null, fim:string|null, resp:number|null }` — `inicio`/`fim` via `fmtDate` de `utils/dateBR.js`.

- [ ] **Passo 1: Escrever os testes que falham**

```js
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
    assert.throws(() => s.validarEstimativa({ ordemdecompra: 1, montagem: v }, comPrazo), (e) => e.code === 'VALIDACAO' && e.errors.montagem);
  }
});
test('estimativa exige O.C. e pedido existente', () => {
  assert.throws(() => s.validarEstimativa({ montagem: 2 }, comPrazo), (e) => e.errors.ordemdecompra);
  assert.throws(() => s.validarEstimativa({ ordemdecompra: 1, montagem: 2 }, null), (e) => e.errors.ordemdecompra);
});
test('estimativa recusa pedido sem data de entrega', () => {
  for (const d of [null, undefined, '']) {
    assert.throws(() => s.validarEstimativa({ ordemdecompra: 1, montagem: 2 }, { dataentrega: d }), (e) => e.errors.prazo);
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
  assert.throws(() => s.validarPosto({ nome: '', setor: 'M', tipo: 'fixo' }), (e) => e.errors.nome);
  assert.throws(() => s.validarPosto({ nome: 'x'.repeat(61), setor: 'M', tipo: 'fixo' }), (e) => e.errors.nome);
  assert.throws(() => s.validarPosto({ nome: 'P', setor: 'X', tipo: 'fixo' }), (e) => e.errors.setor);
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
```

- [ ] **Passo 2: Rodar e ver falhar** — Run: `npm test -w backend` · Esperado: FAIL (`Cannot find module '../../src/services/agendaService'`).
- [ ] **Passo 3: Implementar** as funções acima. Mapeamento das etapas: `montagem` ← `montagem*`; `paineis` ← `paineis*`; `acabamento` ← `acabamento*`; `previos.corte` ← `corte*`; `previos.duplagem` ← `customizacao*` (a "customização" do sistema é duplagem); `previos.coladeira` ← `coladeira*`; `previos.usinagem` ← `usinagem*`. Cliente: `tblCliente?.name ?? cliente ?? ''`.
- [ ] **Passo 4: Rodar e ver passar** — Run: `npm test -w backend` · Esperado: todos PASS.
- [ ] **Passo 5: Commit** — `"Criou validações e montagem dos dados da Agenda, com testes"`.

---

### Task 4 (Tarefa 4): Backend — repositório, rotas e endpoints

**Arquivos:**
- Criar: `backend/src/repositories/agendaRepository.js`, `backend/src/controllers/agendaController.js`, `backend/src/routes/agenda.js`
- Alterar: `backend/src/routes/index.js` (`router.use('/agenda', require('./agenda'))`, depois de `/cor-setor`)

**Interfaces:**
- Consome: funções da Tarefa 3.
- Produz (HTTP, todos sob `auth`):

| Método e caminho | Permissão | Corpo | Resposta |
|---|---|---|---|
| `GET /api/agenda` | `agenda_ver` | — | `DadosAgenda` (abaixo) |
| `PUT /api/agenda/estimativas/:oc` | `agenda_editar` | `{ montagem, paineis, acabamento }` | estimativa gravada |
| `POST /api/agenda/postos` | `agenda_editar` | posto | posto criado |
| `PUT /api/agenda/postos/:id` | `agenda_editar` | posto | posto atualizado |
| `PUT /api/agenda/postos/:id/pessoas` | `agenda_editar` | `{ usuarioIds: number[] }` | lista de `{ usuario, posto }` |
| `PUT /api/agenda/config` | `agenda_editar` | `{ margemDias }` | `{ margemDias }` |

`DadosAgenda` (o mesmo formato vira tipo TS na Tarefa 5):
```
{ agora: "AAAA-MM-DD HH:MM:SS",
  pedidos: [{ oc, cliente, contrato, numproj, ambiente, vendedor, lote, prazo: "AAAA-MM-DD"|null, pendencia,
              previos: { corte, duplagem, coladeira, usinagem }, montagem, paineis, acabamento }],   // cada etapa = { inicio, fim, resp }
  estimativas: [{ oc, montagem, paineis, acabamento }],
  postos: [{ id, nome, setor, tipo, ordem, ativo }],
  postoUsuario: [{ usuario, posto, desde: "AAAA-MM-DD HH:MM:SS"|null, ate: "AAAA-MM-DD HH:MM:SS"|null }],   // passagens abertas + encerradas nos últimos 60 dias
  usuarios: [{ id, nome }],          // só ativos; nome = login
  config: { margemDias } }
```

- [ ] **Passo 1: Repositório.** `listarProjetosDaAgenda()`: `tblProjetos` com `tipoProjeto: 'PROJETO'` e (`entrega IS NULL` **ou** algum de `montagemfim`/`paineisfim`/`acabamentofim` nos últimos 30 dias), com `include` de `Clientes` (só `name`) e `Producao` (só as colunas `*inicio/*fim/*resp` das 7 etapas). Demais funções: `listarEstimativas`, `salvarEstimativa(dados, usuarioId)` (upsert com `informado_em = agora`), `listarPostos`, `criarPosto`, `atualizarPosto`, `definirPessoasDoPosto(postoId, usuarioIds, agora)` (numa transação: lê as ligações abertas daquele posto e dessas pessoas + quem tem histórico, chama `planejarPessoasDoPosto` e aplica `apagar`/`fechar`/`criar`; **nunca** apaga passagem já encerrada), `listarPostoUsuario` (abertas + encerradas há até 60 dias, com `desde`/`ate` via `fmtDate`), `buscarPrazoDoPedido(oc)` (`{ dataentrega }` ou `null`, usado antes de `validarEstimativa`), `listarUsuariosAtivos` (`id`, `login`), `lerConfig`, `salvarConfig`. Atributos sempre explícitos (nada de `SELECT *` em `tblProjetos`).
- [ ] **Passo 2: Controller e rotas** — no `PUT /estimativas/:oc` o controller passa `{ ...req.body, ordemdecompra: req.params.oc }` para `validarEstimativa`. O controller chama service/repositório e repassa erros com `next(err)` (o `errorHandler` já transforma `ValidationError` em 400). `usuarioId` vem de `req.user.sub`.
- [ ] **Passo 3: Confirmar a regra das peças avulsas (spec 13.2)** — consulta só de contagem, sem nomes, rodada uma vez e não commitada:
  `SELECT 'montagem' etapa, count(*) FROM "tblProducao" WHERE montageminicio::date = montagemfim::date AND montagemresp IS NULL UNION ALL …paineis… UNION ALL …acabamento…`. Mostrar os 3 números ao Matheus. A regra do motor (Tarefa 6) aceita as três etapas; se alguma der zero, avisar.
- [ ] **Passo 4: Conferência com o servidor local** (`npm run dev:backend`, usuário com `agenda_ver`): `GET /api/agenda` responde 200 com `postos` = 13 e `config.margemDias` = 2; com usuário sem a permissão responde 403. `PUT /api/agenda/estimativas/<uma O.C. real>` com `{"montagem":-1}` responde 400 com `errors.montagem`. **Não colar nada da resposta (nomes de clientes) em commits ou mensagens.**
- [ ] **Passo 5: Commit** — `"Criou os endpoints da Agenda de Produção (leitura, postos, estimativas e margem)"`. Avisar: `routes/index.js` alterado.

---

### Task 5 (Tarefa 5): Motor — tipos, feriados e calendário

**Arquivos:**
- Criar: `engine/tipos.ts`, `engine/feriados.ts`, `engine/calendario.ts` (em `frontend/src/features/agenda/`), `frontend/tests/agenda/calendario.test.ts`
- Alterar: `frontend/package.json` → `"test:agenda": "node --test \"tests/agenda/*.test.ts\""`

**Interfaces:**
- Produz (`tipos.ts`): `Setor = 'M'|'C'|'F'`, `TipoPosto`, `Apontamento`, `PedidoAgenda`, `Estimativa`, `Posto`, `DadosAgenda` (espelho exato do formato da Tarefa 4).
- Produz (`feriados.ts`): `pascoa(ano:number): string` (ISO) · `sugestoesFeriados(ano:number): Record<string, { tipo:'feriado'|'facultativo'; nome:string }>` — mesma lista de `sugestoes()` do protótipo (spec 6.10).
- Produz (`calendario.ts`): `Q = 4`; `interface Calendario { inicio:string; nDias:number; data(d:number):string; diaDe(iso:string):number; util(d:number):boolean; feriado(d:number):string|null; facultativo(d:number):string|null }`; `criarCalendario(inicioISO:string, nDias:number): Calendario`; `slotDe(cal:Calendario, horario:string, papel:'inicio'|'fim'): number`; `quartosPassados(horario:string): number` (0–4, como `quartosHoje()` do protótipo); `avancarUteis(cal, slot:number, n:number, livre?:(s:number)=>boolean): number`.

Regras de `slotDe` (¼ começa 7h30, 9h45, 13h, 15h15): antes de 9h45 → quarto 0; até 12h → 1; 12h–13h → `inicio` cai no 2, `fim` no 1; até 15h15 → 2; depois → 3. Dia não útil: `inicio` vai para o primeiro quarto útil seguinte, `fim` para o último útil anterior.

- [ ] **Passo 1: Testes que falham** (`calendario.test.ts`, importando de `../../src/features/agenda/engine/*.ts`):
  - `pascoa(2026) === '2026-04-05'`, `pascoa(2027) === '2027-03-28'`.
  - `sugestoesFeriados(2026)['2026-12-08']` → `{ tipo:'feriado', nome:'Aniversário de Diadema' }`; `['2026-04-03']` Sexta-feira Santa `feriado`; `['2026-02-16']` e `['2026-02-17']` Carnaval `facultativo`; `['2026-06-04']` Corpus Christi `facultativo`; `['2026-07-09']` `feriado`.
  - `criarCalendario('2026-11-16', 30)`: `util` falso em sáb/dom e em `2026-11-20` (feriado), com `feriado(d)` = "Consciência Negra". Num calendário que comece em `2026-02-16`: `util(0)` verdadeiro (Carnaval é facultativo = dia normal) e `facultativo(0)` = "Carnaval".
  - `slotDe(cal, '2026-11-17 07:40:00','inicio')` = dia 1 × 4 + 0; `'… 10:00:00'` → +1; `'… 12:30:00','inicio'` → +2; `'… 12:30:00','fim'` → +1; `'… 16:00:00'` → +3; `'2026-11-21 09:00:00','inicio'` (sábado) → `diaDe('2026-11-23')*4`.
  - `quartosPassados('2026-11-17 07:00:00')=0`, `'… 09:45:00'=2`, `'… 18:00:00'=4`.
- [ ] **Passo 2:** Run: `npm run test:agenda -w frontend` · Esperado: FAIL (módulo não encontrado).
- [ ] **Passo 3:** Implementar (portar `pascoa`, `sugestoes`, `quartosHoje` do protótipo; datas sempre como texto ISO, sem `Date` com fuso — usar `Date.UTC` só para aritmética de dias).
- [ ] **Passo 4:** Run: `npm run test:agenda -w frontend` · Esperado: PASS. Run: `npm run build` · Esperado: sem erro.
- [ ] **Passo 5: Commit** — `"Criou o calendário da Agenda com feriados sugeridos, com testes"`.

---

### Task 6 (Tarefa 6): Motor — blocos apontados, pausa, A conferir e peças avulsas

**Arquivos:**
- Criar: `engine/apontamentos.ts`, `frontend/tests/agenda/apontamentos.test.ts`

**Interfaces:**
- Consome: `Calendario`, `slotDe`, `quartosPassados`, `avancarUteis` (Tarefa 5); tipos de `tipos.ts`.
- Produz:
```ts
interface Peca { id:string; oc:number; setor:'M'|'C'; partes:('montagem'|'paineis'|'acabamento')[];
  postoId:number; usuarioId:number|null; inicio:number; slots:number[];
  estado:'andamento'|'pausa'|'concluido'; estimativa:number|null; realizado:number|null; estourou:boolean }
interface ItemConferir { oc:number; setor:'M'|'C'; parte:'montagem'|'paineis'|'acabamento'; usuarioId:number; inicio:string }
interface ResultadoApontamentos { pecas:Peca[]; fimTravado:Record<number,number>; aConferir:ItemConferir[]; avulsasConcluidas:Set<number> }
function lerApontamentos(dados:DadosAgenda, cal:Calendario): ResultadoApontamentos
```
`fimTravado[postoId]` = primeiro slot depois do último bloco iniciado do posto (base para a fila, Tarefa 7).

Regras (portar de `base()` do protótipo, linhas 713–755):
- Montagem: `montagem.inicio` preenchido → peça. Customização: `paineis` e `acabamento`; vira **uma** peça (estimativa = paineis + acabamento) se só uma parte começou ou se as duas pessoas estão no mesmo posto; senão, uma peça por parte.
- Posto = passagem de `resp` em `postoUsuario` válida no horário do **início** (`desde` vazio ou ≤ início, e `ate` vazio ou > início; comparação de textos "AAAA-MM-DD HH:MM:SS"). `resp` sem passagem válida nesse horário → `aConferir`. `resp` vazio **e** data de início = data de fim → não é peça: entra em `avulsasConcluidas` (vale para montagem, painéis ou acabamento).
- Por posto fixo, em ordem de início: peça com fim → `concluido` (fim cortado no início da seguinte, se passar); sem fim e com outra começando depois → `pausa` (vai até o início da seguinte); a última sem fim → `andamento`, estica até o fim de hoje ou até o fim previsto (início + estimativa em quartos úteis), o que for maior; `estourou = true` quando hoje já passou do fim previsto.
- Bancada Livre: as mesmas regras, mas agrupando **por pessoa** dentro do posto.
- `realizado` (só `andamento`/`pausa`): quartos úteis da peça antes de hoje + `min(quartos de hoje da peça, quartosPassados(agora))`.
- Fim anterior ao início → tratar como fim = início. Estimativa ausente → duração 1.

- [ ] **Passo 1: Testes que falham** — montar `DadosAgenda` pequenos à mão (helper `dados(over)` no topo do arquivo de teste; clientes "Cliente Teste N", pessoas 1–5; postos M1 (fixo, pessoa 1), M2 (fixo, pessoa 2), C1 (fixo, pessoa 3), Bancada (pessoas 4 e 5); `agora = '2026-11-25 14:00:00'`). Casos e asserções:
  1. Montagem iniciada seg 09h e terminada qua 16h por pessoa 1 → 1 peça em M1, `estado 'concluido'`, `slots` do primeiro ao último quarto.
  2. Pessoa 1 inicia O.C. 1 na seg e O.C. 2 na ter sem fechar a 1 → O.C. 1 `pausa` com último slot antes do início da O.C. 2; O.C. 2 `andamento`.
  3. **Bancada:** pessoas 4 e 5 iniciam O.C. 3 e O.C. 4 no mesmo horário sem fim → as duas `andamento`, nenhuma `pausa`.
  4. Painéis por pessoa 3 (C1) e acabamento por pessoa 4 (Bancada) → 2 peças (`partes ['paineis']` em C1 e `['acabamento']` na Bancada); as duas pela pessoa 3 → 1 peça com `estimativa` = paineis + acabamento.
  5. Início por pessoa sem posto → nenhuma peça; 1 item em `aConferir` com `usuarioId` e `parte`.
  6. Montagem com `resp: null`, início = fim no mesmo dia → `avulsasConcluidas.has(oc)`; nenhuma peça.
  7. Início antigo sem fim (estimativa 2, início 10 dias úteis atrás) → `andamento`, último slot no dia de hoje, `estourou true`, `realizado` = quartos úteis decorridos até 14h de hoje.
  8. Fim antes do início → não lança erro; peça `concluido` com 1 slot.
  9. `fimTravado[M1]` = slot seguinte ao último slot da última peça de M1.
  10. **Transferência:** pessoa 1 em M1 até ter 24/11 10:00 e em M2 depois. Montagem iniciada seg 23/11 → peça em M1; montagem iniciada qua 25/11 → peça em M2. Uma passagem antiga de pessoa 6 em M2 (encerrada em 20/11) com montagem de 19/11 → peça em M2 nos dias dela, sem se sobrepor às da pessoa 1.
  11. Pessoa com passagem só a partir de hoje e apontamento de ontem → ontem vai para `aConferir`.
- [ ] **Passo 2:** Run: `npm run test:agenda -w frontend` · Esperado: FAIL.
- [ ] **Passo 3:** Implementar `lerApontamentos`.
- [ ] **Passo 4:** Run: `npm run test:agenda -w frontend` · Esperado: PASS.
- [ ] **Passo 5: Commit** — `"Criou a leitura dos apontamentos na Agenda (andamento, pausa, A conferir), com testes"`.

---

### Task 7 (Tarefa 7): Motor — fila "Mais cedo possível", margem, atraso e montagem final

**Arquivos:**
- Criar: `engine/fila.ts`, `engine/montar.ts`, `frontend/tests/agenda/fila.test.ts`

**Interfaces:**
- Consome: Tarefas 5 e 6.
- Produz:
```ts
type EstadoFila = 'agenda'|'producao'|'pronto'
interface BlocoFila { id:string; oc:number; setor:'M'|'C'; postoId:number|null /* null só em semPosto */; slots:number[]; duracao:number; estado:EstadoFila; passaDoPrazo:boolean }
interface Lembrete { oc:number; dia:number; concluido:boolean }              // posto "Sem Mont./Custom."
interface Agenda { cal:Calendario; hojeDia:number; pedidos:Map<number,PedidoAgenda>; pecas:Peca[]; fila:BlocoFila[];
  lembretes:Lembrete[]; faixaMargem:Record<number,number[]>; semEstimativa:{ oc:number; semPrazo:boolean }[]; aConferir:ItemConferir[];
  semPosto:BlocoFila[]; passamDoPrazo:number; ultimoDia:number }
function estadoDoPedido(p:PedidoAgenda): EstadoFila
function montarFila(entrada:{ dados:DadosAgenda; cal:Calendario; hojeDia:number; apont:ResultadoApontamentos }): Pick<Agenda,'fila'|'faixaMargem'|'semPosto'>
function montarAgenda(dados:DadosAgenda): Agenda        // único ponto que a tela usa
```

Regras (portar `genCedo()` + `place()` do protótipo, linhas 757–792):
- `estadoDoPedido`: os 4 prévios (corte, duplagem, coladeira, usinagem) com `fim` → `pronto`; algum com `inicio` → `producao`; senão `agenda`.
- Entra na fila: pedido **com prazo** e com estimativa, parte com tempo > 0 e ainda não iniciada (montagem → setor M com `montagem`; customização → setor C com `paineis + acabamento`, só se nenhuma das duas começou).
- Postos candidatos: fixos ativos do setor **com pessoa na passagem aberta** (`ate` vazio). Nenhum → bloco vai para `semPosto` (não some; a tela mostra em A conferir).
- Cada posto começa a receber fila em `avancarUteis(max(início de hoje, fimTravado[posto]), margemDias × 4)`; os quartos úteis entre esses dois pontos são a `faixaMargem` do posto.
- Ordem: prazo, depois O.C., depois setor. Cada bloco vai para o posto onde **terminaria** mais cedo, ocupando quartos úteis contíguos na sequência do posto.
- `passaDoPrazo`: dia do último slot > dia do prazo.
- `montarAgenda`: janela começa em `min(hoje, data do início mais antigo de peça em andamento/pausa)`, no máximo 30 dias antes de hoje; `nDias = 400`. Sem estimativa = pedidos sem prazo (`semPrazo: true`, mesmo que tenham estimativa) **ou** sem linha em `estimativas` **ou** com as três vazias (`null`). Peças já apontadas de um pedido sem prazo continuam em `pecas`. Estimativa com as três = 0 → lembrete no dia do prazo (`concluido` = está em `avulsasConcluidas`). `ultimoDia` = maior dia usado + 7.

- [ ] **Passo 1: Testes que falham** (`fila.test.ts`, mesmo helper de dados da Tarefa 6, copiado):
  1. `estadoDoPedido` com os 4 `fim` → `'pronto'`; só `corte.inicio` → `'producao'`; nada → `'agenda'`.
  2. Dois postos M livres, margem 0, três pedidos com montagem 4/4/4 e prazos crescentes → O.C. de menor prazo começa hoje no primeiro posto, a segunda hoje no outro, a terceira no primeiro posto depois da primeira.
  3. Margem 2, hoje = qua 25/11/2026, posto sem nada iniciado → a faixa ocupa 25 e 26/11 (`faixaMargem[posto].length === 8`) e o primeiro bloco começa no primeiro quarto de sex 27/11.
  4. Posto com peça em andamento até amanhã → fila desse posto começa depois dela (+ margem).
  5. Prazo amanhã e duração de 3 dias → `passaDoPrazo true`; `montarAgenda(...).passamDoPrazo === 1`.
  6. Pedido sem prazo e com estimativa → não está em `fila` nem em `lembretes`; está em `semEstimativa` com `semPrazo: true`; se tinha montagem iniciada, a peça continua em `pecas`.
  7. Nenhum posto C com pessoa → blocos de customização em `semPosto`, montagem continua normal.
  8. Feriado no meio (20/11/2026) → nenhum slot de bloco cai nesse dia.
  9. `montarAgenda`: pedido sem estimativa aparece em `semEstimativa` e não na fila; estimativa 0/0/0 vira lembrete no dia do prazo.
- [ ] **Passo 2:** Run: `npm run test:agenda -w frontend` · Esperado: FAIL.
- [ ] **Passo 3:** Implementar `fila.ts` e `montar.ts`.
- [ ] **Passo 4:** Run: `npm run test:agenda -w frontend` · Esperado: todos PASS (Tarefas 5–7). Run: `npm run build` · Esperado: sem erro.
- [ ] **Passo 5: Commit** — `"Criou o cálculo da fila Mais cedo possível com margem e atraso, com testes"`.

---

### Task 8 (Tarefa 8): Busca por O.C. ou cliente (motor)

**Arquivos:**
- Criar: `engine/busca.ts`, `frontend/tests/agenda/busca.test.ts`

**Interfaces:**
- Consome: `Agenda` (Tarefa 7).
- Produz: `interface ResultadoBusca { oc:number; cliente:string; ambiente:string; onde:{ tipo:'bloco'|'peca'|'sem-estimativa'|'avulsa'|'fora'; id?:string; slot?:number } }` · `buscarNaAgenda(ag:Agenda, texto:string): ResultadoBusca[]`.

Regras (portar `onde()` e o filtro da busca do protótipo, linhas 1616–1650): texto vazio → `[]`; casa se o número da O.C. contém o texto ou se o cliente contém o texto, sem diferenciar maiúsculas nem acentos; ordena por prazo e O.C.; no máximo 10. `onde` prefere o bloco de montagem, depois o de customização; peça iniciada conta.

- [ ] **Passo 1: Testes que falham:** `'joao'` acha "Cliente João"; `'123'` acha a O.C. 1001234; 12 resultados possíveis → volta 10; pedido sem estimativa → `onde.tipo === 'sem-estimativa'`; pedido com montagem na fila → `'bloco'` com `slot` = primeiro slot.
- [ ] **Passo 2:** Run → FAIL. **Passo 3:** implementar. **Passo 4:** Run → PASS.
- [ ] **Passo 5: Commit** — `"Criou a busca por O.C. ou cliente da Agenda, com testes"`.

---

### Task 9 (Tarefa 9): Tela — carregamento, atualização e cabeçalho

**Arquivos:**
- Criar: `frontend/src/services/agenda.ts`, `features/agenda/components/AgendaHeader.tsx`, `features/agenda/components/BuscaAgenda.tsx`, `pages/Fabrica/Agenda/Agenda.css`
- Alterar: `pages/Fabrica/Agenda/index.tsx` (substitui o provisório)

**Interfaces:**
- Produz (`services/agenda.ts`, via `apiGet/apiPut/apiPost` de `services/api.ts`): `fetchAgenda(): Promise<DadosAgenda>`, `salvarEstimativa(oc:number, e:{montagem:number|null; paineis:number|null; acabamento:number|null}): Promise<void>`, `criarPosto(p)`, `atualizarPosto(id, p)`, `definirPessoasDoPosto(id, usuarioIds)`, `salvarMargem(margemDias:number)`.
- Produz (página): estado `dados`, `agenda = useMemo(() => montarAgenda(dados))`, `atualizar(): Promise<void>`, `atualizadoEm: string`, `podeEditar = user.permissions.agenda_editar`.

- [ ] **Passo 1:** Página **sem** `AppLayout` (cabeçalho próprio, spec 9), ocupando a tela inteira. Atualiza: ao abrir; a cada 60 min (`setInterval` de 3 600 000 ms, limpo ao sair); em `visibilitychange` quando a aba volta a ficar visível e a última atualização tem mais de 1 min; e no ↻. Erro de rede mostra toast (`useToast`) e mantém os dados anteriores.
- [ ] **Passo 2:** `AgendaHeader` com as cores do logo (fundo `#06324E`, texto branco): logo GD branco (`assets/logo.png` se for o branco; senão pedir ao Matheus o arquivo — **não** embutir base64) com link para `/` · ☰ (por ora: Cadastro de postos, Margem de segurança) · "Agenda de Produção" · `BuscaAgenda` · ↻ (gira ao clicar; `title` "Atualizado às HH:MM") · 📌 Fixar/Desafixar painel. **Sem** os botões de Plano oficial/Simulação (Etapa 2).
- [ ] **Passo 3:** `BuscaAgenda` usa `buscarNaAgenda`: até 10 sugestões "O.C. · cliente / ambiente · onde está"; ↑/↓/Enter/Esc; a lista abre com fundo branco. **Seleção no clique completo do mouse** (no `mousedown` só `preventDefault`; a escolha no `click`), para não perder a seleção — foi o bug corrigido no protótipo v78. Ao escolher chama `onEscolher(resultado)` (a Tarefa 11 liga ao rolar/selecionar).
- [ ] **Passo 4:** Run: `npm run build` · Esperado: sem erro. Conferência manual: abrir a tela, ver no DevTools → Rede o `GET /api/agenda`; trocar de aba por mais de 1 min e voltar → nova chamada; ↻ → nova chamada e `title` atualizado.
- [ ] **Passo 5: Commit** — `"Criou o cabeçalho da Agenda com busca, atualização automática e botão Atualizar"`.

---

### Task 10 (Tarefa 10): Tela — grade, blocos, cores, zoom e divisória

**Arquivos:**
- Criar: `features/agenda/components/AgendaGrade.tsx`, `BlocoAgenda.tsx`
- Alterar: `pages/Fabrica/Agenda/Agenda.css`, `index.tsx`

**Interfaces:**
- Consome: `Agenda` (Tarefa 7).
- Produz: `<AgendaGrade agenda selecionado onSelecionar(id|null) onAbrirDetalhe(id) onPassarMouse(id|null, x, y) />`; cada bloco tem `data-id` = `BlocoFila.id` ou `Peca.id`.

Seguir o protótipo (`paneHTML`, `segs`, `blockText`, `fitText`, `applySplit`, `setZoomTo`, CSS do topo do arquivo) — o visual já foi aprovado:
- Dois quadros, **Montagem | Customização + Flexíveis**, divisória arrastável (posição salva em `localStorage`, com `try/catch`), coluna de dias fixa com feriado/facultativo e fim de semana destacados, rolagem vertical sincronizada, linha de "hoje".
- Linha = dia; coluna = posto com 4 quartos; Bancada Livre com uma subcoluna por pessoa; posto "Sem Mont./Custom." com os lembretes (½ dia cada, até 2 por dia, "+N ver lista").
- Cores por estado (spec 6.4): cinza agenda, amarelo produção, azul pronto, verde claro andamento, verde claro listrado + "⏸ EM PAUSA", verde escuro ✓ concluído; "passa do prazo" com brilho vermelho pulsando 2,6 s por dentro; faixa da margem desenhada.
- Texto do bloco (spec 9, "Bloco"): O.C. marsala menor + ícones (⇄ quando tem par) · cliente em negrito · ambiente · `numproj` (só se preenchido) · 📅 prazo · etiquetas PAINÉIS/ACABAM., ⏸, ⚠ pendência; quebra em até 3 linhas sem cortar palavra.
- Zoom 70–200% ("− 100% +" no canto e Ctrl + rodinha), salvo em `localStorage`; largura base: a 100%, com a divisória toda à direita, cabem 6 postos de montagem (`calcBaseW` do protótipo).
- [ ] **Passo 1:** implementar a grade e o bloco.
- [ ] **Passo 2:** Run: `npm run build` · Esperado: sem erro.
- [ ] **Passo 3: Conferência manual com dados reais**, lado a lado com o protótipo: cores batem; um bloco em andamento real aparece no posto da pessoa que apontou; feriado 25/12 sem blocos; zoom e divisória funcionam; nada estoura a tela no notebook.
- [ ] **Passo 4: Commit** — `"Criou a grade da Agenda com blocos, cores por estado, zoom e divisória"`.

---

### Task 11 (Tarefa 11): Tela — seleção, par, dica, detalhes e ligação da busca

**Arquivos:**
- Criar: `features/agenda/components/DetalheBloco.tsx`, `DicaBloco.tsx`
- Alterar: `pages/Fabrica/Agenda/index.tsx`, `AgendaGrade.tsx`, `Agenda.css`

**Interfaces:**
- Consome: `Agenda`, `ResultadoBusca` (Tarefa 8), callbacks da Tarefa 10.
- Produz: `irPara(r:ResultadoBusca)` na página.

Seguir o protótipo (`openSel`, `revealPar`, `tipHTML`, `dBlock`, `dPiece`, `irPara`):
- 1 clique seleciona e destaca o par (mesma O.C. no outro setor: pula de leve e fica contornado; rola o quadro na horizontal se preciso). Clique de novo ou fora da agenda desfaz; Esc desfaz.
- 2 cliques abrem os detalhes (spec 9): "O.C. ### - Contrato ### · Vendedor", cliente · ambiente · `numproj`, Lote, Prazo, Apontado por (nome do usuário), Posto, Início, Estimativa, Término, aviso "Passou do tempo estimado. Estimativa: X · Realizado: Y." quando `estourou`, botão "Ir para o bloco" do par. Botão direito: "Abrir detalhes" / "Ir para o correspondente".
- Dica ao passar o mouse (spec 9, "Caixa ao passar o mouse").
- `irPara`: `sem-estimativa` abre a lista Sem estimativa (Tarefa 12); senão rola até o bloco (vertical e horizontal), seleciona como um clique, destaca o par e faz o bloco piscar 2 vezes com contorno amarelo.
- [ ] **Passo 1:** implementar. **Passo 2:** `npm run build` sem erro.
- [ ] **Passo 3: Conferência manual:** buscar uma O.C. pelo mouse e pelo teclado → bloco fica selecionado nos dois casos; par destacado; duplo clique abre os detalhes com o nome de quem apontou.
- [ ] **Passo 4: Commit** — `"Ligou seleção, par, detalhes e busca na Agenda"`.

---

### Task 12 (Tarefa 12): Tela — painel, Sem estimativa, A conferir, estimativa e cadastro de postos

**Arquivos:**
- Criar: `features/agenda/components/PainelAgenda.tsx`, `ModalSemEstimativa.tsx`, `ModalAConferir.tsx`, `ModalEstimativa.tsx`, `ModalPostos.tsx`
- Alterar: `pages/Fabrica/Agenda/index.tsx`, `Agenda.css`

**Interfaces:**
- Consome: serviços da Tarefa 9; `Agenda`; componentes existentes `Modal`, `SearchSelect`, `Button`, `ConfirmModal` (em `frontend/src/components/`).

Seguir o protótipo (`renderBar`, `renderTrays`, `openSemModal`, `openCfModal`, `openPostosModal`):
- **Painel** (fixo ou solto pelo 📌, preferência em `localStorage`): legenda; faixa dividida **Sem estimativa (n)** | **A conferir (n)**; "Reorganizar" mostra só **Mais cedo possível** (ativo, é o único na Etapa 1); Margem de segurança (campo numérico; salvar chama `salvarMargem` e recalcula); Ir para hoje; contador "N blocos passam do prazo".
- **Sem estimativa:** lista O.C. · cliente · ambiente · prazo; linha com `semPrazo` mostra "sem data de entrega — cadastre no pedido" e, no `ModalEstimativa`, os campos ficam só leitura e o salvar desabilitado com esse mesmo texto. Demais linhas abrem `ModalEstimativa` (3 campos em quartos de dia: Montagem, Painéis, Acabamento, com o texto de ajuda "1 = ¼ de dia; 4 = 1 dia"). Salvar tudo zerado pede confirmação ("vai para Sem Mont./Custom."). Depois de salvar: `atualizar()`.
- **A conferir:** itens de `aConferir` ("Fulano iniciou a O.C. ### mas não está em nenhum posto" + atalho "Ligar a um posto" que abre o cadastro de postos com a pessoa já escolhida) e de `semPosto` ("Nenhum posto de Montagem/Customização tem pessoa").
- **Cadastro de postos** (menu ☰): lista por setor; fixo mostra a pessoa e "trocar" (busca por nome ou ID com `SearchSelect`); flexível mostra etiquetas com "+ adicionar pessoa"; "+ Novo posto" (nome, setor, tipo); desativar posto. Pessoa já ligada a outro posto: avisar "sai do Posto X a partir de agora — os blocos que ela já fez continuam no Posto X" antes de salvar.
- Sem `agenda_editar`: botões de salvar escondidos e campos só leitura.
- A estimativa também pode ser editada pelos detalhes do bloco (botão "Editar estimativa" no `DetalheBloco`).
- **Avisos do dia** (spec 9): na primeira entrada do dia (data guardada em `localStorage`, com `try/catch`), janela com quantos itens há em Sem estimativa e A conferir, com atalhos para as duas listas. É a única janela que abre sozinha.
- Postos vagos e a Bancada Livre nunca recebem blocos da fila (já garantido pelo motor); na tela, posto vago mostra "(vago)" no título.
- [ ] **Passo 1:** implementar. **Passo 2:** `npm run build` sem erro.
- [ ] **Passo 3: Conferência manual com dados reais:** informar a estimativa de um pedido de "Sem estimativa" → ele sai da lista e aparece na fila do setor certo, na posição do prazo; ligar uma pessoa a um posto → itens dela saem de A conferir e os blocos aparecem no posto; mudar a margem para 3 → a fila anda 1 dia útil; usuário sem `agenda_editar` não vê os botões de salvar e recebe 403 se tentar pela API.
- [ ] **Passo 4: Commit** — `"Criou painel, listas Sem estimativa e A conferir, estimativa e cadastro de postos da Agenda"`.

---

### Task 13 (Tarefa 13): Fechamento da Etapa 1

- [ ] **Passo 1:** `git fetch` e trazer `origin/main` se houver novidade; resolver conflitos com cuidado nos arquivos compartilhados.
- [ ] **Passo 2:** Run: `npm test -w backend` e `npm run test:agenda -w frontend` → todos PASS; `npm run build` → sem erro.
- [ ] **Passo 3:** Rodar `/security-review` (mexe em banco e permissões) e corrigir o que aparecer.
- [ ] **Passo 4:** Procurar dados reais no que vai subir: `git diff origin/main --stat` e revisar que não há nomes de clientes nem de funcionários em testes, exemplos ou textos.
- [ ] **Passo 5:** Atualizar `CLAUDE.md` (domínio: uma linha "Agenda de Produção — fila de montagem/customização por posto, tabelas `tblAgenda*`") e `README.md` (seção do módulo: endpoints, tabelas, motor no navegador, como rodar os testes).
- [ ] **Passo 6:** Matheus reabilita o serviço de testes no Render; publicar a branch lá e conferir com ele o roteiro das Tarefas 10–12.
- [ ] **Passo 7:** `git push -u origin claude/agenda-producao` e abrir Pull Request → `main` com resumo em português, lista de arquivos compartilhados alterados e o aviso de banco. Merge só depois do teste do Matheus.

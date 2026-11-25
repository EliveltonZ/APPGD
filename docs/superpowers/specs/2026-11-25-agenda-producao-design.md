# Agenda de Produção — Documento de Projeto

**Data:** 2026-11-25 · **Responsável pelo pedido:** Matheus (gestor) · **Situação:** aguardando aprovação
**Protótipo de referência (aprovado):** https://claude.ai/artifact/4xZiSHyQAZvbQKEekuckBD (privado, dados fictícios — versão 75)

> O protótipo é a referência visual e de comportamento. Onde este documento e o protótipo divergirem, vale este documento.

---

## 1. Para que serve

Hoje a fábrica planeja montagem e customização numa planilha (`docs/PLANEJAMENTO PRODUÇÃO 2026.xlsx`, fora do git porque tem nomes de clientes). Cada linha é um dia, cada posto tem 4 blocos por dia (¼ de dia) e cada bloco é um ambiente (uma O.C.). A planilha é mantida à mão, não sabe o que já foi apontado, e repete blocos para contornar limites do Excel.

A **Agenda de Produção** substitui a planilha por uma tela do APPGD que:

- monta a fila de cada posto a partir dos pedidos que chegaram à fábrica;
- mostra o que **de fato** aconteceu, lendo os apontamentos que a fábrica já faz pelo terminal;
- prevê quando cada ambiente vai ser montado/customizado e **avisa o que vai passar do prazo**;
- deixa o gestor reorganizar a fila, simular mudanças e salvar um **plano oficial** visto por todos.

**Quem usa:** o gestor da produção (no início, só o Matheus). Os operadores **não** usam a agenda — eles só apontam no terminal, como hoje.

## 2. Objetivos, não-objetivos e anti-objetivos

**Objetivos**
- Ver, num só lugar, a fila de montagem e customização por posto e por dia, com os apontamentos reais.
- Projetos novos aparecem sozinhos em "Sem estimativa" até alguém informar o tempo.
- Prever atrasos com antecedência (blocos que passam do prazo ficam destacados).
- Reorganizar a fila (arrastar, "Mais cedo possível", "Pelo prazo") sem perder o plano oficial.

**Não-objetivos (agora)**
- Mudar o terminal de apontamento. A pausa é controlada manualmente na própria agenda (ver 6.7).
- Agendar outros setores (corte, coladeira, usinagem, embalagem). Eles só são lidos para saber se o ambiente está "pronto para montar".
- Usar o campo `tblProjetos`/`tblProducao.tamanho` para estimar tempo — ele mede volume no caminhão e é preenchido só na embalagem.

**Anti-objetivos (seria um fracasso mesmo funcionando)**
- A agenda **gravar** em tabelas de produção. Arrastar um bloco nunca altera `tblProducao` nem `tblProjetos`. A agenda só lê o que a fábrica aponta.
- Uma mudança de um usuário sumir com o trabalho de outro sem aviso (plano oficial é compartilhado — ver 7).
- Expor dados reais de clientes fora do sistema (protótipo, repositório, logs).

## 3. Restrições

- Stack do APPGD: React 19 + TS + Vite / Express + Sequelize / Postgres (Supabase) via `DATABASE_URL`. Camadas `routes → controllers → services → repositories`; nomes de tabela por `backend/src/config/tables.js`; rotas/menu/permissões só em `frontend/src/config/appRoutes.ts`.
- **Teste e produção usam o mesmo banco.** Toda migration vale na hora para a operação. Só tabelas **novas**; nenhuma alteração em tabela existente. Toda tabela nova com **RLS habilitado** (skill `/migration`). O Matheus aplica as migrations.
- Toda rota de escrita protegida com `rp('agenda_editar')`; leitura com `rp('agenda_ver')`.
- Sem dependências novas sem perguntar (arrastar, datas e grade são feitos com o que já existe no projeto).
- Testar no serviço de testes do Render (o Matheus reabilita) antes do merge no `main`.
- Matheus e Elivelton mexem no mesmo código: avisar antes e depois de mexer em `appRoutes.ts`, `tables.js`, `routes/index.js` e `main.tsx`.

## 4. Abordagens consideradas

| | Como | Por que sim / por que não |
|---|---|---|
| **A. Módulo real no APPGD, em etapas** ✅ escolhida | Tela nova em Fábrica → Agenda, lendo dados reais; tabelas próprias para o que é só da agenda | Testa o dia a dia de verdade; o que for aprovado já é o definitivo. Exige migrations e alinhamento com o Elivelton |
| B. Foto dos dados reais no protótipo, só local | Exportar do banco e abrir o protótipo no computador | Rápido, mas não é vivo (apontamentos não andam) e nada é reaproveitado |
| C. Só leitura, sem tabelas | Agenda mostrando pedidos e apontamentos, sem salvar nada | Sem tabela não há como guardar **postos** nem **estimativas** — sem eles a agenda fica praticamente vazia. Virou parte da A (etapa 1 com o mínimo de tabelas) |

**Escolhida: A**, entregue em 2 etapas (seção 10).

## 5. De onde vêm os dados

| Na agenda | No banco | Observação |
|---|---|---|
| Ambiente (um bloco = uma O.C.) | `tblProjetos` (pk `ordemdecompra`) | `ambiente`, `cliente`, `contrato`, `vendedor`, `lote` |
| Prazo de produção | `tblProjetos.dataentrega` | `prazoFabrica` está vazio hoje. Confirmado na planilha (738/753 batem) |
| "nº/total" do ambiente | `tblProjetos.numproj` ("Nº Projeto", ex.: "01/03"), mostrado como está | **Não** contar O.C. pelo `contrato`: o número do contrato vem do sistema de cada loja e se repete entre clientes de lojas diferentes. Campo vazio → não mostra o "· n/total" |
| Par Montagem ↔ Customização | mesma `ordemdecompra` | o par é sempre o mesmo ambiente (mesma O.C.), nunca pelo contrato |
| Entra na agenda | o pedido recebe O.C. quando chega à fábrica → toda linha de `tblProjetos` que é **pedido** (não assistência) e ainda não foi entregue | **Assistências não entram.** Trabalho de assistência num posto é lançado como **Evento** (tipo "Assistência"). O construtor identifica no código o campo que separa pedido de assistência (`tipoProjeto`/`tipo`) e o que marca entregue (`entrega`) |
| Apontamento de **montagem** | `tblProducao.montageminicio / montagemfim / montagemresp` | `*resp` = id de `tblUsuario` |
| Apontamento de **customização** | `tblProducao.paineis*` (Painéis) e `acabamento*` (Acabamento) | A "customização" do sistema (`customizacao*`) é **duplagem** — não entra |
| "Pronto p/ montar/separar" | `corte`, `customizacao` (duplagem), `coladeira` e `usinagem` com `*fim` preenchido | só esses quatro |
| Pendência (⚠) | `tblProjetos.pendencia` | só aviso visual, não controla nada |
| Quem ocupa o posto | `tblUsuario` (mesmo id gravado em `*resp`) | ligação guardada em tabela nova |
| Estimativas, postos, plano, eventos, feriados, motivos de pausa | **tabelas novas** (seção 8) | |

`tblProducao.*pausa` é só um booleano histórico — **não** é usado.

## 6. Como a agenda funciona (regras)

### 6.1 Tempo
- Unidade: **¼ de dia**. Expediente 7h30–17h30 com almoço 12h–13h → cada ¼ = 2h15, começando às 7h30, 9h45, 13h e 15h15.
- Dias sem expediente: sábados, domingos e feriados do Calendário de Feriados (6.10). Um dia parado pode ser marcado como **dia trabalhado** (hora extra).
- Linha = dia; colunas = postos, cada um com manhã/tarde (4 quartos).

### 6.2 Postos
- **Fixos** de Montagem (M1…M7) e de Customização (C1…C4): no máximo **1 pessoa**. Posto sem pessoa = "vago" e não recebe blocos automaticamente.
- **Flexíveis** (à direita da Customização):
  - **Bancada Livre:** várias pessoas. Nunca recebe blocos automáticos, aceita arrastar; o bloco arrastado fica pré-programado nela e fora da otimização dos fixos.
  - **Sem Mont./Custom.:** só lembretes de ambientes com estimativa zerada (peças avulsas), no dia do prazo, ½ dia cada, até 2 por dia (+N "ver lista"). Não aceita arrastar. Fica verde ("Concluído") quando chega o apontamento dessas peças — na Produção, com início = fim e sem responsável (ver 13.2).
- **Cada pessoa tem no máximo 1 posto**; quem está em posto fixo nunca está em flexível. Assim o apontamento de uma pessoa define o posto do bloco sem ambiguidade.
- Cadastro: busca pelo nome ou ID do usuário (`tblUsuario`); fixo mostra a pessoa com "trocar"; flexível mostra etiquetas com "+ adicionar pessoa".

### 6.3 Estimativa
- Por ambiente há **3 tempos**, em quartos de dia: **Montagem**, **Painéis** e **Acabamento**. Zero ou vazio = não tem aquele serviço.
- Customização na fila = **um bloco só** com Painéis + Acabamento somados. Só se divide em dois quando os dois processos são apontados por pessoas de postos diferentes.
- Ambiente sem nenhuma estimativa fica fora da agenda, listado em **"Sem estimativa (n)"**. Salvar tudo zerado pede confirmação (vai para Sem Mont./Custom.).
- Informar estimativa **não** leva para a Simulação: o bloco entra direto no plano oficial, na fila do posto, na posição do seu prazo.

### 6.4 Estados e cores
| Estado | Quando | Cor |
|---|---|---|
| Em agenda | chegou à fábrica, nada iniciado | cinza |
| Em produção | algum processo anterior iniciado | amarelo |
| Pronto p/ montar/separar | corte, duplagem, coladeira e usinagem concluídos | azul |
| Em andamento | montagem/painéis/acabamento iniciado, sem fim | verde claro |
| Em pausa | outro bloco começou no mesmo posto antes do fim deste | verde claro listrado + "⏸ EM PAUSA" |
| Concluído | apontamento de fim | verde escuro (✓) |
| Evento | folga, falta, férias, meio período, recesso… | bege listrado (todos iguais) |
| Passa do prazo | fim previsto depois do prazo | brilho vermelho leve pulsando (2,6 s) por dentro do bloco |

### 6.5 Fila e posicionamento
- **Iniciados e concluídos ficam fixos** onde os apontamentos dizem; só a fila (não iniciados) se move.
- Um bloco **em andamento estica** até o apontamento de fim, ou até outro bloco começar no mesmo posto (aí vira "Em pausa").
- Se um bloco começa **antes do previsto**, os seguintes daquele posto **puxam para trás**.
- **Margem de segurança (X dias úteis):** espaço vazio mantido entre o último bloco iniciado (ou hoje) e a fila de cada posto. Atraso no andamento empurra a fila.
- **Duas visões automáticas** (botões em "Reorganizar"):
  - **Mais cedo possível:** cada bloco no primeiro espaço livre, na ordem do prazo;
  - **Pelo prazo:** cada bloco o mais perto possível do prazo, sem passar dele (mostra semanas apertadas e ociosas).
- O prazo **não** é limite rígido: sem capacidade, o bloco passa do prazo e fica marcado.
- Início apontado por **usuário sem posto** não cai no posto planejado: vai para **"A conferir (n)"** com atalho para ligar a pessoa a um posto.

### 6.6 Arrastar
- Arrastar um bloco da fila para outro posto ou dia, inclusive entre setores (customização num posto de montagem é permitido) e para a Bancada Livre.
- Enquanto arrasta: **barra escura** no ponto de encaixe, **prévia tracejada** do espaço que o bloco vai ocupar e **contorno nos dois vizinhos**. Sem balão de texto.
- Regra de encaixe: soltar na metade esquerda de um bloco = entra antes dele; na metade direita = depois.
- **Os seguintes andam só o necessário** para não sobrepor; espaços vazios absorvem o empurrão (o restante da fila não se move). *(Regra corrigida no teste do protótipo — antes a fila inteira escorregava a cada movimento.)*
- Qualquer arrasto ou reorganização leva para a **Simulação** (seção 7).

### 6.7 Pausa (controle manual, sem mexer no terminal)
- A agenda detecta sozinha: outro bloco começou no mesmo posto antes do fim deste → bloco **Em pausa**.
- Cada pausa nova aparece em **"A conferir" → "Blocos em pausa sem motivo"**; o gestor escreve o motivo ali (ou nos detalhes do bloco). O motivo é só para acompanhamento.
- **Retomada:** quando o bloco pausado volta a ocupar tempo, ele se repete mais adiante (ícone ↻), como dado do pedido (não leva para a Simulação).
- O "Realizado" não desconta o tempo de pausa (o terminal não registra quando a pausa começou/terminou).

### 6.8 Par Montagem ↔ Customização
- Montagem e customização do mesmo ambiente correm **em paralelo**. Clicar num bloco destaca o par no outro setor (pula de leve e fica contornado); ícone ⇄ no bloco que tem par.

### 6.9 Realizado e estimativa estourada
- Realizado = quartos de trabalho do posto desde o início, contando hoje até a hora atual, **arredondando para cima** (um ¼ conta inteiro a partir do seu início).
- Se passar da estimativa: aviso nos detalhes "Passou do tempo estimado. Estimativa: X · Realizado: Y." (sem término previsto).

### 6.10 Calendário de Feriados
- A cada ano o sistema **sugere** os feriados comuns: nacionais fixos, 09/07 (SP), 08/12 (Aniversário de Diadema) e Sexta-feira Santa → **Feriado**; Carnaval (seg/ter), Quarta-feira de Cinzas e Corpus Christi → **Facultativo** (dia normal, só aviso). Datas móveis calculadas pela Páscoa.
- Cada dia pode ser mudado para **Feriado / Facultativo / Dia normal**, com nome. Só as **alterações** são gravadas; o resto vem da sugestão. "Voltar à sugestão" apaga a alteração.
- Editável pela tela **Calendário de Feriados** (menu ☰, ano inteiro em 12 meses + lista dos dias especiais) e clicando na **data** na coluna de dias da agenda.
- **Meio período, recesso, férias e troca de feriado não ficam no calendário:** são lançados como **eventos**.

### 6.11 Eventos
- Bloco livre num posto (ou em todos), com tipo, início, duração em quartos e nota. Ocupa o tempo do posto e empurra a fila.
- Tipos cadastráveis (menu ☰ → Tipos de eventos). Iniciais: Folga geral, Meio período, Recesso, Férias, Troca de feriado, Falta, Atestado, Organização do setor, Filetar peças, Dobra, Assistência, Obra, Manutenção, Treinamento.
- Lançar: menu ☰ → "+ Lançar evento" ou **botão direito num espaço vazio** da agenda.
- **Assistências** (que não entram na agenda como blocos) ocupam o posto como evento do tipo "Assistência", com a nota dizendo qual é.

## 7. Plano oficial e Simulação

- **Plano oficial:** o arranjo salvo, **compartilhado por todos**. É o que abre por padrão.
- **Simulação:** qualquer arrasto ou reorganização cria uma cópia de trabalho de quem está mexendo; mostra "Cópia do plano oficial · não salva" e libera **"Salvar como plano oficial"**.
- **Não** levam para a Simulação (são dados do pedido): estimativas, motivo de pausa, retomadas, postos, eventos, calendário e dia trabalhado — esses gravam direto.
- **Conflito:** se o plano oficial mudou depois que a pessoa começou a simular, ao salvar o sistema avisa ("O plano oficial foi alterado por X às HH:MM") e pergunta se quer substituir. *(Decisão do redator — ver seção 12.)*
- A Simulação fica guardada no navegador de quem simula (não no banco); "Avançar 1 dia" do protótipo **não** existe no sistema real (o dia é o de hoje).

## 8. Dados novos (tabelas)

Proposta de conteúdo; nomes finais seguem o padrão do projeto e ficam registrados em `config/tables.js`. Todas com RLS habilitado.

| Tabela (proposta) | Guarda | Etapa |
|---|---|---|
| `tblAgendaPostos` | id, nome, setor (M / C / F), tipo (fixo, bancada livre, sem mont./custom.), ordem, ativo | 1 |
| `tblAgendaPostoUsuario` | usuário (`tblUsuario.id`, **único**) → posto | 1 |
| `tblAgendaEstimativa` | `ordemdecompra` (único), montagem, painéis, acabamento (em quartos), quem informou, quando | 1 |
| `tblAgendaConfig` | margem de segurança e outros parâmetros | 1 |
| `tblAgendaPlano` | o plano oficial: por posto, a ordem dos blocos e o espaço antes de cada um; versão, quem salvou, quando | 2 |
| `tblAgendaEvento` | tipo, posto (ou todos), início (dia + quarto), duração, nota, quem lançou | 2 |
| `tblAgendaTipoEvento` | nome, ordem | 2 |
| `tblAgendaCalendario` | data (única), tipo (feriado / facultativo / normal), nome — só as alterações da sugestão | 2 |
| `tblAgendaDiaTrabalhado` | data (única) | 2 |
| `tblAgendaPausa` | O.C., setor, início detectado, motivo, quem escreveu | 2 |
| `tblAgendaRetomada` | O.C., setor, posto, duração | 2 |

Permissões: colunas booleanas novas em `tblUsuario` — `agenda_ver` e `agenda_editar` (via migration) + chaves em `appRoutes.ts`. No início, só o Matheus com as duas.

## 9. Telas

Rota **Fábrica → Agenda** (`/fabrica/agenda`). Seguir o protótipo; resumo:

- **Cabeçalho** nas cores do logo (fundo `#06324E`, letras brancas): logo GD branco (volta ao início do sistema) · ☰ · "Agenda de Produção" · Visão: Plano oficial | Simulação · "Salvar como plano oficial" · estado ("Salvo em… · compartilhado por todos" / "não salva") · **busca** · **ícone Atualizar ↻** · 📌 Fixar/Desafixar.
- **Busca no cabeçalho:** campo "Buscar O.C. ou cliente". Ao digitar parte do número da O.C. ou do nome do cliente, mostra até 10 sugestões com O.C. · cliente · ambiente · onde está (dia e período, "sem estimativa" ou "Sem Mont./Custom."). Teclas ↑/↓/Enter/Esc. Ao escolher: a agenda rola até o bloco (vertical e horizontal), seleciona, destaca o par no outro setor e o bloco pisca 2 vezes com contorno amarelo. Se a O.C. está sem estimativa, abre a lista "Sem estimativa". A busca olha só os pedidos que estão na agenda (dados já carregados), sem consulta nova ao servidor.
- **Ícone Atualizar ↻** (ao lado do 📌): busca na hora os apontamentos e pedidos novos; o ícone gira ao clicar e a dica mostra "Atualizado às HH:MM".
- **Painel** (fixo ou solto pelo 📌): legenda; faixa dividida **Sem estimativa (n)** | **A conferir (n)** (clicar abre a janela com itens e ações); "Reorganizar" (Mais cedo possível, Pelo prazo), Margem de segurança, Ir para hoje, contador "N blocos passam do prazo".
- **Agenda** em dois quadros, **Montagem | Customização + Flexíveis**, com divisória arrastável, coluna de dias fixa, rolagem vertical junta, zoom 70–200% ("− 100% +" no canto, também Ctrl + rodinha). Largura base: a 100%, com a divisória toda à direita, cabem 6 postos de montagem.
- **Bloco:** O.C. (marsala, fonte menor) + ícones (somem se não couberem) · cliente em negrito · ambiente · n/total · 📅 prazo · etiquetas (PAINÉIS/ACABAM., ⏸ EM PAUSA, ⚠ pendência). Cliente e ambiente quebram em até 3 linhas sem cortar palavra; letra cresce um pouco com o zoom (máx. +20%).
- **Caixa ao passar o mouse:** tipo (Só Montagem / Só Customização / Mont. + Custom.), O.C. - Contrato (+ ícone M/C), cliente, ambiente n/total, prazo · lote, estado, pendência.
- **1 clique** seleciona e destaca o par; **2 cliques** abrem os detalhes: "O.C. ### - Contrato ### · Vendedor: X", "Cliente · Ambiente · n/total", Lote, Prazo, Apontado por, Posto, Início, Estimativa, Término, aviso de estimativa estourada, motivo da pausa, botão "Ir para o bloco" do par. **Botão direito** no bloco: Abrir detalhes / Ir para o correspondente.
- **Menu ☰:** + Lançar evento · Cadastro de postos · Tipos de eventos · Calendário de Feriados · Ajuda · dicas e tour.
- **Ajuda:** janela com 7 dicas + "Fazer o tour pela tela" (10 passos, destaca cada parte). **O tour nunca abre sozinho.**
- **Avisos do dia:** na primeira entrada do dia, uma janela mostra quantos itens há em Sem estimativa e A conferir (é o único aviso que abre sozinho).

## 10. Etapas de entrega

**Etapa 1 — "ver a fábrica de verdade"**
- Migrations: permissões, postos, posto↔usuário, estimativas, config.
- Agenda lendo pedidos e apontamentos reais; Sem estimativa e A conferir (usuário sem posto) funcionando; Cadastro de postos; estimativa por ambiente.
- Posicionamento **calculado na hora** em "Mais cedo possível" (sem plano salvo), com margem de segurança.
- Feriados pela **sugestão automática** (sem edição ainda).
- Estados, cores, par, detalhes, Realizado, atraso, zoom, divisória, painel, atualização (60 min, ao voltar para a aba, ícone ↻) e busca por O.C./cliente.
- **Sem** arrastar, Simulação, eventos, pausa com motivo e edição de calendário.

**Etapa 2 — "planejar"**
- Plano oficial + Simulação + arrastar + "Pelo prazo"; eventos e tipos; Calendário de Feriados editável e dia trabalhado; pausa com motivo e retomada; Ajuda/tour.

**Depois (fora deste documento):** terminal registrando motivo e horário de cada pausa (decisão do Elivelton/Matheus).

Cada etapa: branch `claude/agenda-producao` → servidor de testes → Pull Request → `main`.

## 11. Atualização dos dados

- Ao abrir a agenda; **a cada 60 minutos** com ela aberta; **ao voltar para a aba** depois de ter ido para outra; e no **ícone Atualizar** (ao lado do 📌).
- A consulta traz só pedidos na fábrica e não entregues (mais os concluídos recentes visíveis na tela), para não pesar.

## 12. Decisões deixadas ao construtor (marcar no plano)

- **Conflito ao salvar o plano oficial** (seção 7): proposta do redator — aviso com quem/quando e confirmação para substituir.
- Nomes finais de tabelas/colunas e índices.
- Onde o cálculo de posicionamento roda (proposta: no navegador, como no protótipo, com os dados vindos de um endpoint único da agenda).
- Quantos dias para trás a agenda mostra (proposta: desde o início do bloco em andamento mais antigo, no máximo 30 dias) e para frente (até o último bloco da fila).

## 13. Pontos confirmados e em aberto antes da Etapa 1

1. ✅ Entrada: todo pedido com O.C. (recebe O.C. ao chegar à fábrica), ainda não entregue. Assistências não entram (viram Evento).
2. ✅ Peças avulsas (ambiente sem montagem e sem customização): são apontadas na Produção com **início = fim e sem responsável** (`*resp` vazio). O lembrete do Sem Mont./Custom. fica verde quando aparece um apontamento assim em montagem, painéis ou acabamento. O construtor confirma em qual dessas etapas ele costuma cair com uma consulta só de contagem (sem nomes de clientes) antes de fixar a regra.
3. ✅ Permissões novas `agenda_ver` / `agenda_editar` em `tblUsuario` — aprovado pelo Matheus.
4. ✅ Aviso combinado: a Etapa 1 mexe em `appRoutes.ts`, `tables.js`, `routes/index.js` e `main.tsx`.

## 14. Segurança

- Escrita só com `rp('agenda_editar')`; leitura com `rp('agenda_ver')`; nada contorna `auth`, Helmet, CORS e rate limit.
- Tabelas novas com RLS. Textos livres (motivo, nota de evento, nome de feriado/posto) com limite de tamanho e validados no backend.
- Nenhum dado real de cliente em testes, exemplos ou commits. Rodar `/security-review` antes do PR de cada etapa (mexe em banco e permissões).

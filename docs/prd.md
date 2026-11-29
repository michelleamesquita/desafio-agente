# PRD — Catraca (MVP)

Catraca vende ingressos para eventos pequenos. Este PRD transforma o brief (regras **R01–R13**) em 8 features que se
conectam por interfaces explícitas (`docs/architecture.md`). Cada critério de aceite tem ID; os critérios
**cross-feature** (prefixo `X-`) provam que o que uma feature provê chega e funciona na que consome.

## Atores

Visitante (sem login) · Participante (cria conta, compra, vê seus ingressos) · Organizador (da seed; opera os próprios eventos) ·
Parceiro (sistema externo com `X-Api-Key`).

## Features

| ID | Feature | Provê | Consome |
|---|---|---|---|
| F01 | Plataforma e acesso | harness (up/down/gates), servidor HTTP, esquema do banco, seed, contas/sessão, guarda por papel, `/health` | — |
| F02 | Eventos e vagas | CRUD de evento do organizador, publicação, página de gestão com ganchos de painéis, `events.*` (incl. `occupiedSeats`/`availableSeats`) | F01 (sessão, guarda, esquema, layout) |
| F03 | Compra e gateway | `purchasing.*`: compra pendente atômica, gateway simulado assíncrono, agendador, códigos, preço congelado | F01 (banco, ciclo de vida), F02 (evento publicado, vagas) |
| F04 | Vitrine e Meus ingressos | `/`, `/events/:id`, compra pela vitrine, `/my-tickets` | F01 (contas), F02 (`listPublished`, `availableSeats`), F03 (`purchase`, `listByUser`) |
| F05 | API de parceiros | 3 rotas do contrato fixo, chave de parceiro | F02 (`listPublished`, `availableSeats`), F03 (`purchase`, `getTicket`) |
| F06 | Check-in | `checkin.attempt`, painel de check-in na gestão | F02 (página de gestão, posse), F03 (ingressos, status) |
| F07 | Cancelamento | `cancellation.cancel`, botão na gestão | F02 (evento, edição bloqueada, posse), F03 (ingressos, agendador), F04 (vitrine), F05 (API) |
| F08 | Painel | `dashboard.compute`, painel na gestão | F02 (gestão, vagas), F03 (status, preço pago), F04 e F05 (vendas por canal), F06 (check-in) |

## Grafo de dependências e waves

```
F01 ──► F02 ──► F03 ──┬──► F04 ──┬──► F07
                      ├──► F05 ──┤
                      └──► F06 ──┴──► F08
```

(F04, F05 e F06 dependem de F02 e F03; F07 depende de F02, F03, F04 e F05; F08 depende de F02, F03, F04, F05 e F06.)

| Wave | Features | Execução |
|---|---|---|
| 1 | F01 | sequencial |
| 2 | F02 | sequencial |
| 3 | F03 | sequencial |
| 4 | **F04, F05, F06** | **paralela** (3 branches/worktrees, 3 PRs) |
| 5 | **F07, F08** | **paralela** (2 branches/worktrees, 2 PRs) |

## Critérios de aceite

Convenção: `Fxx-An` = critério da feature; `X-Fxx-Fyy-n` = cross-feature (consumidora `Fxx`, provedora `Fyy`).
As regras do brief entre parênteses.

### F01 — Plataforma e acesso

- **F01-A1** Em clone limpo, `./scripts/up.sh` deixa o produto acessível em `http://localhost:3000` com a seed carregada, sem outro passo.
- **F01-A2** `./scripts/down.sh` encerra tudo que a subida iniciou (porta 3000 sem resposta, nenhum container do projeto); subir de novo funciona sem erro, inclusive a seed, e as credenciais seguem válidas.
- **F01-A3** `./scripts/gates.sh` roda os testes automatizados e passa na main.
- **F01-A4** O modo padrão usa o gateway simulado e não exige nenhuma chave de pagamento.
- **F01-A5** A seed cria 2 organizadores e 1 participante, e pode rodar de novo sem erro nem duplicar.
- **F01-A6** Visitante cria conta de participante (nome, e-mail, senha), entra e sai; e-mail repetido é rejeitado.
- **F01-A7** (R13) `/organizer*` redireciona o visitante para `/login` e responde 403 ao participante; o organizador acessa.
- **F01-A8** `AGENTS.md` na raiz traz os comandos de subir/derrubar/gates e o mapa dos artefatos; `CLAUDE.md` aponta para ele.

### F02 — Eventos e vagas

- **F02-A1** (R01) O organizador cria evento com nome, data/hora, local, lotação (inteiro ≥ 1) e preço (> 0); valores inválidos são rejeitados com mensagem; data no passado é rejeitada.
- **F02-A2** (R01) Ao editar, data no passado também é rejeitada.
- **F02-A3** (R02) Todo evento nasce `draft`; só o organizador dono o publica; `listPublished()` devolve apenas publicados e não cancelados.
- **F02-A4** (R03) Reduzir a lotação abaixo das vagas ocupadas é rejeitado; aumentar (ou igualar) é aceito; mudar o preço é aceito e só vale para compras futuras.
- **F02-A5** (R04) Cada evento tem página de gestão em `/organizer/events/:id` onde se edita e publica, e que renderiza os painéis registrados em `app.hooks.managePanels`.
- **F02-A6** (R05) `occupiedSeats` = pendentes + confirmados; `availableSeats` = lotação − ocupadas; 0 em evento cancelado.
- **F02-A7** (R13) A lista `/organizer` mostra só os eventos do organizador logado; abrir/editar/publicar o evento de outro responde 404 sem dados do evento.
- **F02-A8** (R11, base) Evento `cancelled` não pode ser editado nem publicado; a página de gestão não oferece o formulário de edição.
- **X-F02-F01-1** O organizador da seed entra pela sessão da F01 e chega a `/organizer`; participante (403) e visitante (302 para `/login`) não chegam, nem nas rotas de gestão por endereço direto.
- **X-F02-F01-2** As tabelas `users`/`events`/`tickets` criadas pela F01 sustentam a F02: o evento criado pertence ao organizador da seed e sobrevive a um ciclo derrubar/subir.

### F03 — Compra e gateway

- **F03-A1** (R06) `purchase` cria ingresso `pending` que já ocupa vaga e responde sem esperar o gateway (< 500 ms, inclusive com cartão final 0003).
- **F03-A2** (R06) Cartão sem 16 dígitos, e-mail malformado ou campo faltando → `invalid_request`, **sem** criar ingresso.
- **F03-A3** (R07) Evento inexistente, rascunho ou cancelado → `event_not_available`; sem vaga → `sold_out` (ordem: corpo, evento, vaga).
- **F03-A4** (R07) Sob compras simultâneas (vários processos no mesmo banco), as vagas ocupadas nunca passam da lotação; em evento com lotação 5 e 30 tentativas simultâneas, exatamente 5 sucessos e 25 `sold_out`, repetido em várias rodadas.
- **F03-A5** (R08) Gateway: finais 0001 → aprova (2–5 s); 0002 → recusa (2–5 s); 0003 → aprova (30–40 s); 0004 → recusa (30–40 s); outros → recusa (2–5 s). `GATEWAY_DELAY_SCALE` escala os atrasos e o padrão é 1.
- **F03-A6** (R08) Aprovação → `confirmed`; recusa → `declined` e a vaga é liberada.
- **F03-A7** (R09) Cada ingresso tem código único de 8 caracteres.
- **F03-A8** (R03, R12) O ingresso guarda o preço vigente no momento da compra; mudar o preço do evento depois não altera ingressos existentes.
- **F03-A9** (R08) A resposta pendente sobrevive a reinício do servidor (retomada por `gateway_due_at`).
- **F03-A10** (R11, base) Uma resposta de gateway só altera ingresso ainda `pending`; ingresso `cancelled`/`refunded`/etc. nunca muda.
- **X-F03-F02-1** `events.availableSeats` reflete a compra pendente, a confirmação e a recusa vindas da F03; reduzir a lotação abaixo das vagas ocupadas por compras pendentes reais é rejeitado (R03/R05).
- **X-F03-F02-2** `purchase` só aceita evento publicado criado/publicado pela F02; rascunho e cancelado respondem `event_not_available`.
- **X-F03-F01-1** O agendador do gateway sobe no boot do servidor da F01 (`app.onStart`) e para no `app.close()`; os tickets usam o esquema da F01.

### F04 — Vitrine e Meus ingressos

- **F04-A1** (R02) A vitrine `/` (sem login) lista só eventos publicados e não cancelados, com nome, data, local, preço e vagas.
- **F04-A2** (R06) Comprar exige login de participante (visitante → `/login`); a compra devolve resposta imediata e o ingresso nasce pendente.
- **F04-A3** (R08, R09) `/my-tickets` mostra, de cada ingresso do participante, evento, rótulo de status e código; com cartão final 0001 passa de pendente a confirmado em até 5 s (recarregando).
- **F04-A4** (R05, R06, R08) A compra pendente reduz as vagas exibidas; a recusa as devolve.
- **F04-A5** (R07) Sem vaga, a vitrine exibe `Ingressos esgotados` no lugar da compra; tentativa de compra em evento esgotado exibe a mesma mensagem.
- **F04-A6** Cartão sem 16 dígitos é rejeitado na vitrine com mensagem, sem ingresso.
- **F04-A7** `/my-tickets` exige login e mostra somente ingressos do próprio participante.
- **X-F04-F01-1** Conta criada pela interface da F01 compra na vitrine e vê o ingresso em `/my-tickets`; a seed do participante também funciona.
- **X-F04-F02-1** Publicar na F02 faz o evento aparecer na vitrine; rascunho não aparece; as vagas exibidas são as de `events.availableSeats`.
- **X-F04-F03-1** A compra da vitrine passa por `purchasing.purchase`; as transições de status (pending → confirmed/declined) feitas pelo gateway da F03 aparecem em `/my-tickets` com os rótulos corretos.

### F05 — API de parceiros

- **F05-A1** As três rotas seguem o contrato fixo: campos, status HTTP e códigos de erro (`GET /api/partner/events`, `POST .../purchases` → 202, `GET .../tickets/:id`).
- **F05-A2** Sem `X-Api-Key` ou com chave inválida, as três rotas respondem 401 `{"error":"unauthorized"}`.
- **F05-A3** Erros da compra na ordem: 422 `invalid_request` → 404 `event_not_available` → 409 `sold_out`; ticket inexistente → 404 `ticket_not_found`.
- **F05-A4** (R02) A listagem traz só eventos publicados e não cancelados, com `availableSeats` (R05) e `priceCents`.
- **F05-A5** (R06, R09) A compra responde 202 com `ticketId`, `code` e `status: "pending"`.
- **F05-A6** (R07) 30 compras simultâneas em evento de lotação 5 → exatamente 5×202 e 25×409, em duas rodadas com eventos novos.
- **X-F05-F03-1** Compra pela API cria ingresso na F03 (ocupa vaga, vira `confirmed`/`declined` pelo gateway) e a consulta `GET /tickets/:id` mostra o status e `checkedIn` corretos, inclusive de ingresso comprado pela vitrine (qualquer canal).
- **X-F05-F02-1** A listagem reflete a F02: evento criado e publicado pelo organizador aparece com `availableSeats` igual a `events.availableSeats`; rascunho não aparece; ao esgotar, `availableSeats` = 0.

### F06 — Check-in

- **F06-A1** (R10) Na página de gestão, o organizador informa o código e a primeira situação verdadeira define a mensagem, na ordem: `Ingresso inválido para este evento` → `Evento cancelado` → `Ingresso não confirmado` → `Ingresso já utilizado` → `Entrada liberada`.
- **F06-A2** (R10) Código de outro evento ou inexistente é inválido; o código é normalizado (trim, maiúsculas).
- **F06-A3** (R10) Check-in é atômico: dois envios do mesmo código liberam a entrada uma única vez.
- **F06-A4** (R13) Só o organizador dono do evento faz check-in; outro organizador/participante/visitante não executa (404/403/302) e nada muda.
- **X-F06-F03-1** Ingresso `confirmed` (pelo gateway da F03, web ou parceiro) libera a entrada e marca `checkedIn`; `pending`, `declined`, `cancelled` e `refunded` respondem `Ingresso não confirmado`.
- **X-F06-F02-1** O campo de check-in aparece na página de gestão da F02 (`/organizer/events/:id`) pelo gancho `managePanels`, do evento certo.

### F07 — Cancelamento

- **F07-A1** (R11) O organizador dono cancela um evento **publicado**; evento em rascunho ou já cancelado não é cancelável.
- **F07-A2** (R11) Em até 10 s, `confirmed` → `refunded` e `pending` → `cancelled`; a resposta tardia do gateway não muda nenhum deles (vale após 45 s).
- **F07-A3** (R11) O cancelamento é irreversível: não edita nem republica.
- **F07-A4** (R05) Evento cancelado tem `availableSeats` = 0.
- **X-F07-F02-1** A página de gestão da F02 deixa de oferecer edição/publicação depois do cancelamento, e `events.update`/`publish` retornam erro.
- **X-F07-F03-1** Pendentes/confirmados criados pela F03 viram `cancelled`/`refunded`; o agendador da F03 não os sobrescreve quando o gateway responde depois.
- **X-F07-F04-1** O evento cancelado sai da vitrine (`/`) e `/events/:id` não oferece compra.
- **X-F07-F05-1** O evento cancelado sai de `GET /api/partner/events` e a compra responde 404 `event_not_available`.

### F08 — Painel

- **F08-A1** (R12) A página de gestão mostra Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita e Estornados, nas definições do brief.
- **F08-A2** (R12, R03) Receita = soma do preço pago (congelado na compra) dos ingressos `confirmed`, mesmo com mudança de preço depois.
- **F08-A3** (R12) Confirmados inclui os que já passaram pelo check-in; Check-ins conta confirmados com `checked_in`.
- **F08-A4** (R12, R05) Vagas disponíveis = lotação − (pendentes + confirmados); 0 se cancelado; Estornados conta `refunded`; refunded/cancelled não somam receita.
- **X-F08-F02-1** O painel aparece na gestão da F02 pelo gancho; só o organizador dono o vê (R13).
- **X-F08-F03-1** Preço congelado e status vindos da F03 alimentam Receita, Confirmados, Pendentes (o painel muda quando o gateway responde).
- **X-F08-F04-1** Vendas da vitrine entram nos números do painel.
- **X-F08-F05-1** Vendas da API de parceiros entram nos mesmos números.
- **X-F08-F06-1** Um check-in feito pela F06 aumenta Check-ins em 1 e mantém Confirmados.

### Integração final (validada pelo Fluxo do avaliador na main)

- **G-1** O Fluxo do avaliador (passos 1–17 do brief) passa de ponta a ponta em clone limpo da main, incluindo painel após cancelamento (Estornados, Receita R$ 0,00) e a rajada de 30 compras.

## Cobertura das regras do brief

| Regra | Critérios |
|---|---|
| R01 | F02-A1, F02-A2 |
| R02 | F02-A3, F04-A1, F05-A4, X-F04-F02-1, X-F05-F02-1 |
| R03 | F02-A4, F03-A8, X-F03-F02-1, F08-A2 |
| R04 | F02-A5, X-F06-F02-1, X-F08-F02-1 |
| R05 | F02-A6, F03-A1, F04-A4, F05-A4, F07-A4, F08-A4 |
| R06 | F03-A1, F03-A2, F04-A2, F05-A5 |
| R07 | F03-A3, F03-A4, F04-A5, F05-A6 |
| R08 | F03-A5, F03-A6, F03-A9, F04-A3, F04-A4 |
| R09 | F03-A7, F04-A3, F05-A5 |
| R10 | F06-A1, F06-A2, F06-A3 |
| R11 | F02-A8, F03-A10, F07-A1, F07-A2, F07-A3 |
| R12 | F08-A1 … F08-A4 |
| R13 | F01-A7, F02-A7, F06-A4, X-F08-F02-1 |

## Fora de escopo

Deploy e ambientes além do local; gateway de pagamento real, e-mail e notificações; app mobile e qualidade visual;
cadastro de organizador pelo produto; mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência de
ingresso pelo participante; atualização em tempo real (recarregar a página basta); tratamento sofisticado de fuso horário
(tudo em `-03:00`); recuperação de senha; paginação.

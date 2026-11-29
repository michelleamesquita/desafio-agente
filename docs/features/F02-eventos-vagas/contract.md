# Contrato — F02 Eventos e vagas

## Pré-requisitos de ambiente

- Node 24, `curl`. Servidor: `PORT=4012 DB_PATH=$(mktemp -d)/c.db GATEWAY_DELAY_SCALE=0.02 node src/server.js &`.
- Login via `curl -c jarA -d "email=organizador.a@catraca.test&password=organizador-a-123" localhost:4012/login` (idem B e participante; credenciais no README).
- Datas dos formulários: campo `startsAt` no formato `AAAA-MM-DDTHH:MM` (uma data futura de pelo menos 30 dias).
- Para simular vagas ocupadas sem F03: `node -e` abrindo o mesmo `DB_PATH` e inserindo linhas em `tickets` (status `pending`/`confirmed`), conforme o esquema de `docs/architecture.md`.

## Itens

| ID | Verificação | Esperado |
|---|---|---|
| C01 | Como A, POST `/organizer/events/new` com nome, local, `startsAt` futuro, `capacity=2`, `price=100,00`; depois com `capacity=0`, `price=0`, nome vazio, `startsAt` de ontem | válido → 302 para `/organizer/events/<id>`; cada inválido → 422 com mensagem do campo e nenhum evento criado |
| C02 | Como A, POST `/organizer/events/<id>/edit` com `startsAt` de ontem | 422 e data do evento inalterada |
| C03 | Evento recém-criado: status exibido "rascunho"; `events.listPublished()` (via `node -e` no mesmo banco) não o inclui; POST `/organizer/events/<id>/publish` como A; listPublished inclui | rascunho fora; após publicar, dentro; B tentando publicar → 404 |
| C04 | Inserir 2 tickets `pending` no evento (lotação 2); editar `capacity=1`; depois `capacity=3` e `price=150,00` | `capacity=1` → 422 com mensagem; `capacity=3`+preço → 302 e valores salvos; ingressos antigos mantêm `price_cents` |
| C05 | `curl -b jarA localhost:4012/organizer/events/<id>` | 200 com formulário de edição, botão publicar (se rascunho) e tem URL própria `/organizer/events/<id>`; registrar um painel de teste em `app.hooks.managePanels` (teste automatizado) aparece na página |
| C06 | `availableSeats` com 0, 1 pending, 1 confirmed, 1 declined (lotação 3); depois `status='cancelled'` | 3, 2, 1, 1 (declined não ocupa) e 0 quando cancelado |
| C07 | Como B: `GET /organizer` não contém o nome do evento de A; `GET /organizer/events/<idA>`, `POST .../edit`, `POST .../publish` | lista sem o evento de A; as 3 requisições → 404 e o corpo não contém nome/local/números do evento de A |
| C08 | Marcar evento como `cancelled` no banco; POST `edit` e `publish` como dono; abrir a gestão | ambos 422; gestão mostra "Evento cancelado" e **não** tem formulário de edição |
| C09 | Sem cookie, com cookie de participante, em `/organizer`, `/organizer/events/new`, `/organizer/events/<id>` | visitante 302 → `/login`; participante 403 |
| C10 | Criar evento como A, reiniciar o servidor com o mesmo `DB_PATH` | evento ainda listado para A; `users`, `events`, `tickets` existem (F01) |
| C11 | `node --test test/events.test.js` | passa |

## Mapeamento critério → itens

| Critério PRD | Itens |
|---|---|
| F02-A1 | C01 |
| F02-A2 | C02 |
| F02-A3 | C03 |
| F02-A4 | C04 |
| F02-A5 | C05 |
| F02-A6 | C06 |
| F02-A7 | C07 |
| F02-A8 | C08 |
| X-F02-F01-1 | C09 |
| X-F02-F01-2 | C10 |
| (testes automatizados) | C11 |

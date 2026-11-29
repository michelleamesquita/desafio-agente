# AGENTS.md — porta de entrada dos agentes (Catraca)

Catraca vende ingressos para eventos pequenos. Este repositório é construído em **modo agente**: PRD → spec/plano/contrato por feature → implementação → avaliação independente.

## Comandos

| Ação | Comando |
|---|---|
| Subir tudo (build, banco, seed) | `./scripts/up.sh` → produto e API em `http://localhost:3000` |
| Derrubar tudo que a subida iniciou | `./scripts/down.sh` |
| Gates (testes automatizados) | `./scripts/gates.sh` (sem Docker: `node --test test/`) |
| Zerar dados (remove o volume) | `./scripts/reset.sh` |
| Rodar sem Docker (dev) | `PORT=3000 DB_PATH=./data/dev.db node src/server.js` (Node 24) |
| Gateway rápido nos testes | `GATEWAY_DELAY_SCALE=0.02` (o padrão, `1`, segue o brief: 2–5 s e 30–40 s) |

Credenciais da seed e chave de parceiro: `README.md`.

## Regras do projeto

1. **Leia primeiro** `docs/prd.md` (regras R01–R13 e critérios), `docs/architecture.md` (interfaces entre features) e a pasta da sua feature em `docs/features/<ID>/` (`spec.md`, `plan.md`, `contract.md`).
2. Sem dependências npm: só Node 24 (`node:http`, `node:sqlite`, `node:test`). Não adicione pacotes.
3. Uma feature mexe só na sua pasta `src/features/<nome>/`, em `test/<nome>*.test.js` e **na sua linha** de `src/features/index.js`. Interfaces entre features só pelas assinaturas de `docs/architecture.md`.
4. Vagas (R05/R07): compra sempre em `app.tx` (`BEGIN IMMEDIATE`). Nunca conte vagas fora da transação de compra.
5. O gateway só pode alterar ingresso `pending` (`UPDATE ... WHERE status='pending'`). Cancelamento vence resposta tardia.
6. Mensagens do brief são exatas (ex.: `Ingresso inválido para este evento`, `Ingressos esgotados`). Status na API: `pending|confirmed|declined|cancelled|refunded`; check-in é o campo `checkedIn`.
7. Quem implementa **não avalia**. Avaliação = outro agente, contexto vazio, contra o `contract.md`, gerando relatório novo em `docs/features/<ID>/reports/` (imutável depois do commit). Reprovou ⇒ corrige ⇒ novo relatório.
8. Atualize `state/project-state.json` quando o status de uma feature mudar. Commits pequenos e frequentes na branch da feature; integração por PR.
9. Nunca commite `AGENT.MD` (enunciado local do desafio, fora do repositório).

## Mapa dos artefatos

| O quê | Onde |
|---|---|
| PRD (features, dependências, waves, critérios, fora de escopo) | `docs/prd.md` |
| Arquitetura e interfaces | `docs/architecture.md` |
| Spec / plano / contrato por feature | `docs/features/<ID>/{spec,plan,contract}.md` |
| Relatórios de avaliação | `docs/features/<ID>/reports/*.md` |
| Relatório do Fluxo do avaliador na main | `docs/reports/final-flow-*.md` |
| Estado do projeto | `state/project-state.json` |
| Código | `src/` · Testes: `test/` · Harness: `scripts/`, `Dockerfile`, `docker-compose.yml` |

Features: F01 plataforma-acesso · F02 eventos-vagas · F03 compra-gateway · F04 vitrine-ingressos · F05 api-parceiros · F06 checkin · F07 cancelamento · F08 painel.

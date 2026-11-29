# Catraca

MVP de venda de ingressos para eventos pequenos, construído **em modo agente** (PRD → specs → implementação por agentes → avaliação independente).

## Como rodar

Pré-requisitos: Docker (com Compose v2) e Git. Nenhuma outra dependência (nem `npm install`).

```bash
git clone https://github.com/michelleamesquita/desafio-agente.git && cd desafio-agente
./scripts/up.sh      # sobe tudo (build, banco, seed)
./scripts/down.sh    # derruba tudo que a subida iniciou
./scripts/gates.sh   # roda os gates (testes automatizados)
```

(`./scripts/reset.sh` derruba e apaga o volume de dados.)

## Endereços

- `$WEB` = http://localhost:3000 (vitrine e área do organizador)
- `$API` = http://localhost:3000 (API de parceiros em `/api/partner/*`)

## Credenciais (seed idempotente)

| Quem | E-mail | Senha |
|---|---|---|
| Organizador A | `organizador.a@catraca.test` | `organizador-a-123` |
| Organizador B | `organizador.b@catraca.test` | `organizador-b-123` |
| Participante | `participante@catraca.test` | `participante-123` |
| Chave de parceiro (`X-Api-Key`) | `catraca-partner-key-dev` | — |

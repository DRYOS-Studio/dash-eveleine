# dash-eveleine — contrato do projeto

## Regras de negócio

- **Só os scores novos 10 e 3 agendam** (definido pelo Rafael em 2026-12-28). O formulário só
  oferece a agenda do Calendly para esses dois scores. Score 0 e 1 terminam o formulário sem
  agendar: ficam com `status = 'complete'` e nunca chegam a `scheduled`. Consequências:
  - **lead qualificado = score novo 10 ou 3;**
  - "score baixo não agendou" é efeito da regra do formulário, não um achado. A métrica útil
    é a **% de leads qualificados**;
  - a regra mora no formulário, fora deste repo. Se aparecer um score novo (5, por exemplo)
    ou o corte mudar, este parágrafo tem de ser revisto junto.

  Conferência no banco em 2026-12-28 (`leads_consolidados`, `score_novo` não nulo, sem
  `teste_dryos`):

  | score_novo | leads | agendaram | desde |
  |---|---|---|---|
  | 0 | 841 | 0 | 2026-12-09 |
  | 1 | 118 | 0 | 2026-12-09 |
  | 2 | 20 | 1 | 2026-08-22 (retroativo, anterior à regra) |
  | 3 | 544 | 202 | 2026-12-09 |
  | 10 | 522 | 161 | 2026-12-09 |

- **`vendas_versalhes`: faturamento e caixa entre 0 e 100 estão em milhares** (confirmado pelo
  Rafael em 2026-12-28): `15` = R$ 15.000. A dash corrige em `emReais` (`src/lib/milhar.ts`,
  PR #16). Em 2026-12-28 eram 116 vendas: 114 pelo faturamento e 2 só pelo caixa. O limite fica
  em 100 porque existe produto real de R$ 397. Se o time passar a digitar em reais, nada quebra;
  um produto que custe de verdade menos de R$ 100 seria lido errado.

- **Venda → lead tem uma regra só** (`src/lib/atribuicao.ts`, ADR 0002, decidido pelo Rafael em
  2026-12-28): e-mail ou telefone, última resposta até o fim do dia da compra. Telefone sem o +55,
  pelos 11 finais; telefone com 5 e-mails diferentes ou mais não liga (é de equipe/teste; esse
  corte é decisão do TLC em 2026-12-29, **a confirmar com o Rafael**). Vendas e Marketing
  usam a mesma ligação (`getLigacoes`); mudar a regra muda as duas telas. Nenhum cache de vendas
  guarda e-mail ou telefone de comprador: o contato só é lido dentro de `getLigacoes`.
- **Marketing usa a Zernio só para leitura** (`ZERNIO_API_KEY`, `permission: read`). O envio de
  WhatsApp do PRD vai precisar de outra key, com escrita.

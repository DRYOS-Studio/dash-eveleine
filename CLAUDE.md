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

- **`vendas_versalhes.faturamento` abaixo de R$ 100 está em milhares** (confirmado pelo
  Rafael em 2026-12-28): `15` = R$ 15.000. Em 2026-12-28 eram 114 de 360 vendas, com os
  valores, sobretudo 7, 15 e 5, e alguns avulsos como 2, 4,4, 13,8 e 19 (a mediana dos produtos é Black ≈ 15 mil, Versalhes 5–7 mil e
  Anual 20 mil). Hoje `VALOR_MIN = 100` (`src/lib/vendas.ts:39`) tira essas vendas da
  receita, do ticket e dos rankings. O docblock de lá ainda atribui o corte a placeholders
  de R$ 2, causa que já não vale. O `caixa` mistura valor em reais (parcela de 352,77) com
  valor em milhares (4,50), então não leva a mesma regra sem análise.

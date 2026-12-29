# ADR 0002 — Venda → lead: e-mail ou telefone, último toque até o dia da compra

Status: aceito (2026-12-29). Origem: PRD RF5 (decisão do Rafael, 2026-12-28).

## Contexto
A tela Vendas ligava a venda ao lead só pelo e-mail, usando a resposta mais recente de todas, mesmo que
fosse posterior à compra. A Marketing precisa ligar a venda ao anúncio. Duas regras diferentes
fariam as duas telas discordarem sobre a mesma venda.

## Decisão
Uma regra só (`src/lib/atribuicao.ts`), usada pelas duas telas:
- casa por e-mail ou por telefone (só dígitos, sem o +55, 11 finais, piso de 10 dígitos). Telefone que
  aparece com 5 e-mails diferentes ou mais não identifica ninguém e não liga (em 29/12, a venda 1 casava
  pelo telefone com 20 e-mails);
- vale a resposta mais recente com `submitted_at` antes de 00:00 SP do dia seguinte à compra.

Como o `whatsapp` vem com máscara, casar pelo telefone exige varrer toda a view. A varredura tem
cache único, não por janela.

## Consequências
- Números da tela Vendas mudam (origem, score, "com lead", ciclo). O relatório da feature traz o antes × depois.
- A Agenda continua comparando todos os dígitos do telefone. Unificar fica para depois.

Critérios: AC10 e AC11 do spec `marketing-anuncios`.

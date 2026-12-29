# ADR 0001 — Gasto da Zernio: cache por bloco de 3 h, sem warm

Status: aceito (2026-12-29, Rafael aprovou a espera de 8–12 s).

## Contexto
A chamada que dá o gasto por anúncio e por dia leva de 8 a 12 s e devolve 35 MB (90 dias). O plano Vercel
é Hobby: cron no máximo 1 vez por dia. O `unstable_cache` com `revalidate` serve o valor velho
quando a renovação falha, e só loga o erro (`node_modules/next/dist/server/web/spec-extension/unstable-cache.js:166-181`).

## Decisão
Chave `[versão, hoje, bloco de 3 h]`, sem a janela; `revalidate` de 900 s dentro do bloco. O valor
guarda `geradoEm` e `syncedAt`, e a página os mostra. Valor lido há mais de 3 h nunca é exibido.
Sem warm do gasto.

## Consequências
- A 1ª visita de cada bloco espera a Zernio (8–12 s), em streaming.
- Com a Zernio fora: na virada do bloco aparece `—`; dentro do bloco, o último valor bom, com carimbo (no máximo 3 h).
- Rejeitado: warm por hora (Hobby não permite); SWR puro (a falha nunca chegaria à tela); chave por meia hora (espera a cada 30 min).

Critérios: AC7, AC8, AC9 e AC16 do spec `marketing-anuncios`.

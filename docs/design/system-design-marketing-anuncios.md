# System design — página Marketing, parte de anúncios (Meta via Zernio)

Status: implementado em `feat-marketing-anuncios` (2026-12-29); onde o spec (`.tlc`) e o código divergem deste doc, valem eles. Herda o PRD
([prd-dash-marketing.md](../prd/prd-dash-marketing.md)) e a fase 0 de
[system-design-zernio.md](system-design-zernio.md); onde este doc diverge daquele, a divergência
está escrita aqui com o porquê. Fora: Instagram orgânico (espera a conexão), relatório diário no
WhatsApp (design próprio), devolução de vendas ao Meta.

## O que a página responde

Uma decisão por bloco: **qual criativo escalar, pausar ou trocar**, e **quanto custa cada etapa**.

1. **Faixa de topo**: investimento total Meta; investimento em campanhas de lead; e, sobre este
   segundo, CPL, custo por qualificado, CAC e ROAS.
2. **Ranking de criativos** (campanhas de lead): uma linha por nome de anúncio (`utm_content`),
   somada entre campanhas e conjuntos, com investimento, impressões, cliques no link, CTR, leads,
   % qualificado, custo por qualificado, agendamentos, vendas, faturamento, CAC, ROAS. Ordenável.
   Anúncio com gasto e 0 leads **fica no ranking** (CPL `—`, marcado "gastou sem gerar lead"): é o
   candidato a pausar. (O detalhe campanha → conjunto por linha ficou fora da 1ª versão.)
3. **Campanhas** (todas, inclusive tráfego/engajamento/seguidores): investimento, impressões,
   alcance, frequência, CPM, cliques.
4. **Conciliação**: linha "(lead fora do ranking)" (lead Meta-Ads cuja tupla não é de campanha de lead conhecida pela chamada A nos 90 dias; tupla de lead sem gasto na janela fica no ranking, spec D2) e
   linha "(gasto fora de campanhas de lead)" = total do bloco 3 menos o do ranking. Atende RF6.

## Requisitos não-funcionais

| NFR | Valor | Fonte |
|---|---|---|
| Usuários / tráfego | ≤ 10 pessoas, < 1 req/min de página | **premissa** (senha única, `src/middleware.ts`) |
| Latência | blocos sem custo: igual às telas atuais. Blocos de custo: rápidos dentro de um bloco de 3 h; a 1ª visita de cada bloco de 3 h espera a chamada A (8–12 s medidos), em streaming. **Diverge do PRD** ("até ~7 s frio"): decisão minha, reversível, porque a resposta da Zernio sozinha já leva 8–12 s | medido abaixo |
| Frescor do gasto | até 3 h do nosso lado (renovação só com visita, e < 1 req/min) + ~1 h da Zernio, sempre com o carimbo "gasto de HH:MM" | ver "Frescor e falha" |
| Consistência | busca com chave nova que falha, gasto parcial (202) ou `syncedAt` > 5 h → `—` com motivo, nunca `0`. Renovação que falha dentro do bloco → último valor bom do bloco, com carimbo, no máximo 3 h | regra do repo, RF7 |
| Disponibilidade | Zernio fora não afeta Captação, Agenda, Vendas, nem os blocos sem custo | RF7 |
| Orçamento | sem infra nova. Plano Vercel **Hobby** (`vercel api /v2/teams/dryos-studio` → `billing.plan = hobby`): cron no máximo 1×/dia | medido |

## Back-of-envelope (medido em 2026-12-29, `GET /v1/ads/tree`, `hasDelivery=true`)

| Chamada | Resposta | Tempo |
|---|---|---|
| 7 dias, `depth=ad` | 1,3 MB | 4,0 s |
| 30 dias, `depth=ad` | 2,2 MB | 4,7 s |
| 90 dias, `depth=ad` | 8,1 MB | 11,5 s |
| **90 dias, `depth=ad`, série diária por anúncio** (`timeIncrement=1&dailyLevel=ad`) | **35 MB**, 1.131 anúncios, 6.253 linhas diárias | **8,3 s** |
| desde 01/01, `depth=campaign` | 0,4 MB, **HTTP 202 `backfillPending`** | 9,8 s |

- **Uma chamada serve as 5 janelas pré-definidas** (hoje, ontem, 7, 30, 90): a série diária por
  anúncio de 90 dias soma exatamente o total da janela (R$ 290.326 nas duas contas). Qualquer
  sub-janela e qualquer recorte (27/10, 10/12) saem da soma local dos dias. Reduzida a
  (tupla, dia, gasto, impressões, cliques no link) ≈ 6.253 × ~80 B ≈ 0,5 MB: cabe no limite de
  2 MB por entrada do Data Cache (`node_modules/next/dist/server/lib/incremental-cache/index.js:427`).
- **Alcance não se soma entre dias** (campanha de 7 dias: 6.747 na janela × 9.778 somando os dias),
  então vem de outra chamada, por janela, `depth=campaign` sem série (≤ 0,4 MB).
- **Chamadas:** A: 1 a cada 15 min no máximo, para todas as janelas juntas (só com visita). B: 1 por janela visitada a cada 15 min. < 1 req/min de página → < 10 chamadas/h.
  Limite da Zernio 600 req/min. Folga > 1.000×.
- **Memória:** parse de 35 MB de JSON ≈ algumas centenas de MB de heap; função Vercel com 2 GB.
  Premissa: tráfego de entrada de 35 MB a cada renovação da chamada A (no máximo a cada 15 min, só com visita) não é cobrado no Hobby (a validar).
- **Leituras novas do banco** (não existiam no design r1):
  - Leads por tupla da janela: a agregação atual não serve (`byUtm` é por dimensão isolada e
    cortada no top 10, `src/lib/data.ts:45`, `:108`). Entra uma agregação nova; o spec decide se
    no mesmo passe paginado de `lerLeads` (com troca da versão da chave) ou numa leitura própria
    das colunas de UTM, score e status. Custo frio de referência: leitura de "Tudo" da Captação,
    7,1 s (`src/app/api/warm/route.ts`, comentário).
  - Vendas por tupla com RF5: ligar pelo telefone exige varrer a view inteira, porque `whatsapp`
    vem com máscara (`src/lib/data.ts:594-596`). Uma varredura de todo o histórico de leads
    (e-mail, telefone normalizado, `submitted_at`, UTMs), mantendo só as linhas que casam com as
    ~360 vendas. Custo frio ≈ o de "Tudo" (~7 s); entra no warm diário e em SWR de 60 s, como as
    outras telas. A varredura tem **cache próprio e único** (não por janela; `getVendas` tem uma
    chave por janela, `src/lib/vendas.ts:295`). **Superado no design de implementação:** o cache
    guarda só a venda já resolvida (id → form, UTMs, score), **sem e-mail nem telefone**, e
    `getLeadsPorEmail` sai (fool-gate r2 B1).

## Arquitetura

```
Vercel Hobby (Next 15, server components)
 ├─ src/lib/zernio.ts     fetch (cache "no-store", timeout 25 s no total, paginação dentro dele)
 │                        A: /v1/ads/tree depth=ad + série diária, 90 dias → GastoDia[] reduzido
 │                        B: /v1/ads/tree depth=campaign, por janela → alcance/frequência
 ├─ src/lib/marketing.ts  A: unstable_cache [versão, hoje, bloco3h(agora)], revalidate 900 (SWR)
 │                        B: unstable_cache [versão, janela, bloco3h(agora)], revalidate 900
 │                        join com leads por tupla e vendas por tupla → blocos
 ├─ app/(app)/marketing   <Suspense> separados: ranking/faixa (A) e campanhas/alcance (B);
 │                        erro capturado fora do cache
 └─ /api/warm             aquece só as leituras de banco novas (não o gasto: ver "Frescor")
```

### Frescor e falha (corrige B1/B2 de r1 e B1/B2 de r2)

`unstable_cache` com `revalidate` devolve o valor velho e renova em segundo plano; se a renovação
falha, ele só loga e continua servindo o velho
(`node_modules/next/dist/server/web/spec-extension/unstable-cache.js:166-181`). Com chave nova, a
busca roda em primeiro plano e um erro não grava nada (`unstable-cache.js:203-211`, conferido pelo
fool-gate r2). O desenho usa os dois comportamentos:

- **Chave por bloco de 3 h** (`floor(agora / 3 h)`), sem a janela na chave da chamada A: as 5
  janelas pré-definidas saem do mesmo valor reduzido. Na virada do bloco, a 1ª visita busca em
  primeiro plano (8–12 s); se falhar → `—` "Zernio indisponível".
- **Dentro do bloco, SWR com `revalidate: 900`**: página rápida; renovação a cada 15 min de
  visita. Se a renovação falhar, segue o valor do último sucesso **do mesmo bloco** (no máximo
  3 h), sempre com o carimbo "gasto de HH:MM" (`geradoEm` gravado dentro do valor). Nunca passa de
  3 h, porque a chave do bloco seguinte é nova.
- `syncedAt` da Zernio comparado com `agora` **na renderização**: mais de 5 h (spec: bloco de 3 h + ~1 h de atraso normal da Zernio) → `—` "gasto
  desatualizado (última sincronização HH:MM)". Premissa a confirmar no spec: `syncedAt` para de
  andar quando a sincronização da conta falha; senão, vale a detecção por dados do design
  anterior (`system-design-zernio.md`, "Gasto velho").
- **Dia incompleto:** "hoje" mostra só o investimento ("até HH:MM"), sem CPL/CAC/ROAS. "Ontem" só
  mostra custos por resultado se `syncedAt` ≥ meia-noite SP de hoje (a Zernio já leu o dia
  fechado). 7/30/90 incluem o dia corrente (`resolvePeriod`, `src/lib/data.ts:198-206`): gasto de
  até ~4 h atrás contra leads ao vivo dá viés ≤ 4 h / 168 h ≈ 2,4% no CPL de 7 dias. Aceito.
- Warm diário do gasto não entra (aquecido às 00:05, o bloco vence às 03:00).
- Critério de aceite: `revalidate` da chamada A = 900 e chave com bloco; teste "busca lança com
  chave nova → `—`"; teste "valor com `geradoEm` > 3 h nunca é exibido".

### Decisões

| Item | Decisão | Por quê |
|---|---|---|
| Endpoint | `GET /v1/ads/tree` | `GET /v1/ads` lista os 8.795 anúncios da conta em 18 páginas, com ou sem entrega (medido) |
| Uma chamada A (série diária de 90 dias) para as janelas pré-definidas | sim, chave sem a janela | 1 × 8,3 s em vez de 5; recortes saem da soma local |
| Janela "Tudo" e intervalo personalizado fora dos 90 dias | **Superado pelo spec (D1):** sem custo, `—` "gasto disponível só para os últimos 90 dias"; sem universo, o ranking agrupa os leads pelo nome do anúncio (D7). Desenho original: chamada A própria com chave `[versão, from, to, bloco3h]` (teste: não colide com a entrada de 90 dias); 202 → `—` "histórico de gasto ainda importando" | hoje a Zernio só tem 90 dias. "Tudo" com `depth=ad` ainda não foi medido (estimativa por proporção: ~20 MB a mais e perto do timeout); o spec mede depois da importação |
| Chave do join | tupla exata (trim) de `utm_campaign`, `utm_medium`, `utm_content` | fase 0: exato e `chaveNome` casam igual; exato não funde nomes distintos |
| Campanha de lead | `platformObjective = OUTCOME_LEADS` | 90 dias: 9.218 dos 9.247 leads Meta caem em tupla `OUTCOME_LEADS`, 0 em outro objetivo, 29 sem gasto (medido) |
| Leads | os do dash (`utm_source = 'Meta-Ads'`), nunca a ação `lead` do Meta | é o número da Captação |
| Fuso | sem ajuste | conta em `America/Sao_Paulo` (fase 0) |
| Redis, tabela própria, fila, webhook, cron por hora | não entram | < 10 chamadas/h; reduzido ≤ 0,5 MB cabe no Data Cache; Hobby não tem cron por hora |

### Definições (o spec herda como critério de aceite)

Base dos custos por resultado = **investimento em campanhas de lead** (linhas do ranking).

| Métrica | Conta | Recorte / quando vira `—` |
|---|---|---|
| Investimento total | soma do gasto Meta na janela | gasto indisponível, incompleto ou velho |
| Investimento em campanhas de lead | idem, só `OUTCOME_LEADS` | idem |
| CPL | invest. lead ÷ leads Meta-Ads | 0 leads; janela "hoje"; anúncio sem gasto na janela |
| % qualificado | qualificados (`score_novo` 10 ou 3) ÷ leads Meta-Ads com `submitted_at` ≥ 10/12/2026 | janela que acaba antes de 10/12. Janela que começa antes: recorta em 10/12, escrito no subtítulo **da coluna**. Por que 10/12 e não 09/12 (`CLAUDE.md`): no dia 09/12, 86 dos 153 leads Meta não têm score; desde 10/12, 0 |
| Custo por qualificado | invest. lead **desde 10/12** ÷ qualificados | mesmo recorte; "hoje" |
| % agendou entre qualificados | qualificados com `status = 'scheduled'` ÷ qualificados | mesmo recorte |
| CAC | invest. lead **desde 27/10** ÷ vendas atribuídas a Meta | início de `vendas_versalhes` (`src/lib/vendas.ts:19-20`); recorte escrito no subtítulo; 0 vendas; investimento 0; "hoje" |
| ROAS | faturamento atribuído ÷ invest. lead desde 27/10 | investimento 0; "hoje" |
| Alcance, frequência | por campanha e janela, prontos da Zernio (chamada B) | nunca somados entre campanhas nem na linha de criativo |
| Cliques no link, CTR, CPM | `inlineLinkClicks`; cliques ÷ impressões; gasto ÷ impressões × 1000 | — |

- **Venda atribuída**: venda da janela (data da compra), `faturamento ≥ VALOR_MIN` depois de
  `emReais`, ligada ao lead por e-mail **ou** telefone (RF5, só dígitos, sem o +55, 11 finais; telefone com ≥ 5 e-mails não liga, ADR 0002), ao último
  toque **com `submitted_at` < meia-noite SP do dia seguinte à compra** (`spMidnight`,
  `src/lib/data.ts:143`; `data_compra` não tem hora). Antes desta feature, `getLeadsPorEmail` pegava a resposta mais
  recente sem esse limite (`src/lib/data.ts:599-600`); a mudança vale também para a tela Vendas
  (doc-sync de README e manual; o spec mede quantas vendas mudam de origem).
- **CAC/ROAS por janela de venda não é coorte**: a venda de hoje pode vir de lead de semanas atrás,
  e um criativo pausado antes da janela pode ter vendas com investimento 0 na janela. Essas linhas
  aparecem com CAC/ROAS `—` e "sem gasto na janela". O subtítulo diz isso.

### Marca relativa à média

- **Média = agregado das linhas do ranking** (soma do invest. lead ÷ soma dos leads, etc.), não
  média das razões, e sem o gasto de tráfego/engajamento.
- r = métrica do anúncio ÷ média. "Maior é melhor" (ROAS, % qualificado): verde r ≥ 1,5,
  vermelho r ≤ 0,5. Custo (CPL, custo por qualificado, CAC): verde r ≤ 0,67, vermelho r ≥ 1,5.
- Sem marca abaixo da amostra: < 20 leads (`N_BAIXO`, `src/app/(app)/page.tsx:33`) para CPL e
  % qualificado; < 5 vendas para CAC e ROAS → `*` "amostra pequena".

Cortes e amostras são decisão minha, reversível (constante).

## Modos de falha

| Falha | Efeito |
|---|---|
| Zernio fora / timeout / 5xx / 429 | na virada do bloco de 3 h: `—` "Zernio indisponível". Dentro do bloco: último valor bom do bloco, com carimbo "gasto de HH:MM" (≤ 3 h); leads, qualificados, agendamentos e vendas por criativo continuam |
| Sincronização da Zernio parada | `syncedAt` > 5 h → `—` "gasto desatualizado" (premissa acima) |
| Nome de campanha trocado no meio da janela | gasto e leads em tuplas diferentes → anúncio com 0 leads no ranking e leads em "(lead fora do ranking)"; nada some |
| Macro crua nas UTMs (`{{ad.name}}`) | "(lead fora do ranking)"; 7 leads em 30 dias (fase 0) |
| Conta nova de anúncio no mesmo Business | provavelmente entra sem configurar (a árvore trouxe a BM1CA02 sem `adAccountId`). Leitura, não testado |
| Mais de 100 campanhas na janela | paginação dentro dos 25 s; hoje 90 dias = 77 |

## Observabilidade

Indicador de saúde do casamento: **% dos leads Meta-Ads da janela que caem no ranking** (fase 0:
99,8% em 30 dias). Abaixo de 95% em janela de 7+ dias = UTM quebrada em anúncio novo; aparece como
aviso na página, ao lado da linha "(lead fora do ranking)". O % do gasto casado deixa de ser o alarme:
sobre o gasto total dá 86% por construção (campanhas sem formulário e anúncios sem lead).

**Troca de critério registrada:** o critério de saída da fase 0 (`system-design-zernio.md`, "≥ 90%
do gasto Meta casado no nível") é substituído por este, pelo mesmo motivo.

## Riscos registrados (WARNs aceitos)

- **Criativo = nome do anúncio.** Criativos distintos com o mesmo nome em campanhas diferentes
  viram uma linha. O spec mede quantos `utm_content` têm mais de um criativo (`creative` da árvore).
- **Alcance deduplicado é inferência** (janela < soma diária). Critério de aceite: uma campanha
  confere com o gerenciador do Meta antes de ir ao ar.
- **"Tudo" com `depth=ad`** não medido; pode passar do timeout quando a importação terminar.
- **Recortes diferentes na mesma linha** (CPL na janela, custo por qualificado desde 10/12, CAC
  desde 27/10): cada coluna leva o seu recorte no subtítulo.
- **"Ontem" por `syncedAt`** prova que a Zernio leu depois da virada, não que o Meta fechou o
  gasto do dia. O spec compara o gasto de "ontem" às 01:00 e às 09:00 em alguns dias.
- **Entradas de cache por bloco** nunca são apagadas (8/dia × ~0,5 MB na A, mais as da B). Limite de
  armazenamento do Data Cache no Hobby não conferido: verificar antes de ir ao ar.
- **Para o spec (doc-sync):** RF5 e a regra de último toque invalidam o docblock
  `src/lib/data.ts:593-600` ("Só e-mail", "MAIS RECENTE") e `system-design-zernio.md` (seção
  Vendas). O critério de aceite 5 do PRD ("gasto sem lead") vira "anúncio com gasto e 0 leads
  aparece no ranking".

## Fora, e por quê

- **Total de alcance da página:** não se soma; exigiria consulta ao vivo no nível da conta.
- **Custo por seguidor:** o Meta não devolve a ação (fase 0). Vai para a parte orgânica, "misto".
- **Custo por comparecimento:** janela da Agenda é por data da reunião; sem definição (PRD RF4).
- **Google/TikTok:** 0 leads com essas UTMs; nenhuma conta conectada.
- **Ids nas UTMs:** o casamento por nome já dá 99,8% dos leads.

## Handoff

Pronto para `/dryos-pipeline marketing-anuncios`. O Specify herda as definições e recortes, a
regra de `—` (busca com chave nova que falha → `—`; renovação que falha no bloco → último valor bom, com carimbo, ≤ 3 h), os cortes da marca e o
indicador de saúde como critérios de aceite.

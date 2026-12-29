# System design — integração com a Zernio

Status: proposta (2026-12-28). A parte de anúncios foi implementada em `feat-marketing-anuncios` ([system-design-marketing-anuncios.md](system-design-marketing-anuncios.md)). Fatos da Zernio vieram da documentação, sem chamada autenticada. **A fase 0 rodou em 2026-12-29 com a key** (resultado na seção "Fase 0"): a API real é `https://api.zernio.com/v1` (OpenAPI `1.20261229`), e os caminhos `/v2/...` citados nas fases 2 e 3 deste doc não existem nela. Fases 2 e 3 precisam ter os endpoints refeitos antes do spec.

## Objetivo (escolha do Rafael, 2026-12-28)
1. **Custo no dash** (só leitura): gasto de anúncio → custo por lead, por agendamento e por venda, CAC e ROAS, por campanha / conjunto / anúncio.
2. **Devolver conversões** (escrita): vendas (e agendamentos) para Meta/Google/TikTok via Conversions API.
3. **Social orgânico**: seguidores e métricas de posts do Instagram.
Plataformas de anúncio: Meta + Google + TikTok.

**Prioridade (Rafael, 2026-12-28: "queremos os indicadores de marketing"):** fase 1 passa a ser o painel de indicadores de marketing (abaixo). Fase 2 (conversões) fica em espera.

## O que o dash tem hoje (medido em 2026-12-28)
| Fato | Número | Fonte |
|---|---|---|
| Leads em 90 dias | 10.552 | `leads_consolidados` |
| `utm_source = 'Meta-Ads'` | 9.174 (87%) | idem |
| Leads com `utm_source` de Google ou TikTok | 0 (fontes: Meta-Ads, organico, vazio, teste_dryos, Instagram, instagramversalhes, ig, youtube) | idem |
| Leads com `utm_campaign` | 9.933 (94%) | idem |
| Vendas | 357 entre 27/10 e 27/12 (~6/dia) | `vendas_versalhes` |
| Campos de match para CAPI no lead | `email`, `whatsapp`, `fbp`, `ip_address` | colunas da view |
| Dado de gasto | nenhum | `grep` em `src/` |

As UTMs do Meta carregam **nomes**, não ids: `utm_campaign` = nome da campanha (`APD \| E2-CAP \| P2-FRIO \| …`), `utm_medium` = nome do conjunto, `utm_content` = nome do anúncio.

## Requisitos não-funcionais (premissas, não medidas)
| NFR | Premissa | Por quê |
|---|---|---|
| Tráfego | ≤10 usuários internos, < 1 req/min de página | dash interno com senha única (`middleware.ts`) |
| Latência | igual à de hoje: cache quente 0,3–0,55 s; frio até ~7 s | memória de performance (medida 2026-11-03) |
| Frescor do gasto | ~1 h (Google ~3 h) | limite da Zernio (`/products/ads`) — o dash não melhora isso |
| Consistência | "Info errada é pior que nenhuma": falha da Zernio vira `—`, nunca `0` | regra do repo |
| Disponibilidade | a Zernio cair não pode derrubar Captação/Agenda/Vendas | o gasto é um enfeite sobre dado que já existe |
| Orçamento | ~US$ 12/mês *[validar]* | 4 conexões (Meta Ads, Google Ads, TikTok Ads, Instagram): 2 grátis + 2 × US$ 6 (`/pricing/social`). Anúncios ativos > 500 → US$ 0,01/anúncio/mês (`/pricing/ads`) |

## Back-of-envelope
- **Chamadas à Zernio:** 1 leitura por (janela × página) a cada 60 s no pior caso, com SWR. 6 janelas × 3 telas ÷ 60 s = 0,3 req/s **teto teórico**; real ≪ 1 req/min. Limite da Zernio: 600 req/min por workspace com ≥3 contas (`/guides/rate-limits`). Folga > 1.000×.
- **Payload (medido na fase 0):** `GET /v1/ads/tree?accountId=…&fromDate&toDate&hasDelivery=true&limit=100`, 30 dias, sem série diária: 24 campanhas, 346 anúncios, **2,2 MB, 4,7 s**. Já passa do limite com 30 dias; 90 dias e série diária só aumentam. O Data Cache do Next tem limite de 2 MB por entrada (`node_modules/next/dist/server/lib/incremental-cache/index.js:427`) e, em produção, acima disso só avisa e **não cacheia**. Por isso é obrigatório cachear só o agregado (gasto por dia × campanha/conjunto/anúncio já somado), nunca o JSON cru.
- **Armazenamento:** zero no nosso lado (fase 1). A Zernio guarda 730 dias de Meta/Google e 365 de TikTok (doc da Zernio; na API v1, `GET /v1/ads` aceita até 730 dias).
- **CAPI:** ~6 vendas/dia + agendamentos (~dezenas/dia). Limite: 6.000 eventos/min, lote de 1.000 (números da doc da Zernio; endpoint v1 a definir na fase 2). Um lote por dia resolve.

## Arquitetura

```
Vercel (Next 15, server components)
 ├─ src/lib/zernio.ts  ── fetch Bearer ZERNIO_API_KEY ──▶ api.zernio.com/v1  (leitura, cache 60 s SWR)
 │      └─ cache próprio do gasto; join por nome com os agregados de leads/vendas na página (fora das funções calcular*)
 ├─ /api/warm (cron 03:05) ── aquece também o gasto
 └─ /api/conversoes (cron diário, fase 2) ── ZERNIO_KEY_WRITE ──▶ POST /v2/tracking/events
Supabase (outra org): só leitura, inalterado
```

### Origem dos leads (pedido do Rafael, 2026-12-28: "metrificar de onde estão vindo os leads")
Medido em 2026-12-28, 90 dias (10.552 leads):
- `utm_source`: Meta-Ads 9.174; `organico` 727 (`utm_medium` Instagram 484, InstagramVersalhes 243); vazio 528; `teste_dryos` 88; variantes de stories (`Instagram`/`instagramversalhes` + `storys`) 26; resto < 5 cada.
- `utm_term` do Meta já é o **posicionamento**: Instagram_Feed 3.996, Instagram_Reels 2.397, Instagram_Stories 1.367, Facebook_Mobile_Reels 806, Facebook_Mobile_Feed 358, Facebook_Stories 163, Facebook_Instream_Video 35, `{{placement}}` literal 28 (macro não expandida).
- Leads sem `form_name`: 771 no total (477 complete, 165 partial, 129 scheduled; 07/07–25/12), quase todos sem UTM.
- Hoje a Captação mostra cada UTM cru num card (`Termo — utm_term`, `src/app/(app)/page.tsx:552`).

**Parte A — sem Zernio (dá para fazer já):**
- **Canal** (agrupamento das variantes): Meta pago (`Meta-Ads`) · Instagram orgânico (`organico`, `Instagram`, `instagramversalhes`, `ig`) · YouTube · Outros · Sem origem (sem UTM) · Teste (`teste_dryos`, fora dos totais ou à parte). Regra numa tabela única no código; valor novo não mapeado cai em "Outros" e aparece.
- **Posicionamento**: `utm_term` do Meta renomeado e agrupado (Instagram Feed/Reels/Stories, Facebook Feed/Reels/Stories/Vídeo); `{{placement}}` vira "(macro não preenchida)".
- **Funil por origem**: leads → agendaram → vendas (e faturamento) por canal, posicionamento e anúncio. Vendas ligadas pelo e-mail ou telefone do lead (último toque até o dia da compra, mesma regra da Vendas; ADR 0002).

- **Ranking de anúncios** (pedido do Rafael: "quais ads estão funcionando mais"): por anúncio, leads, agendamentos, % agendou, vendas, faturamento e % lead → venda; ordenável. Amostra pequena marcada com `*` (mesma regra das outras quebras). Retrato de 2026-12-28 (leads Meta de 90 dias; vendas desde 27/10 pelo último toque Meta do e-mail): `[AD10] [VERSALHES] [BNR] [LD]` 702 leads → 25 vendas, R$ 164 mil; `AD46_VIDEO_APD-BR_CAP` 1.765 leads → 9 vendas, R$ 49 mil.

**Parte B — com Zernio:** custo por canal, por posicionamento (breakdown de placement do Meta *[validar]*) e por anúncio, com os indicadores acima.

### Fase 0 — descoberta com a key (pré-requisito de tudo)
Script local (fora do app) que lista e mede:
1. `GET /v1/ads/accounts?accountId=…` (feito): contas, plataforma, **moeda e fuso** de cada uma.
2. Contagem de anúncios ativos (custo acima de 500).
3. **Taxa de casamento por nível**, 30 dias: % do gasto Meta casado por campanha, por (campanha, conjunto) e por (campanha, conjunto, anúncio); % dos leads Meta casados; nomes repetidos. Medir com match exato e com `chaveNome` (`src/lib/nomes.ts:11-17`, tira acento, caixa e pontuação) e ver se a normalização funde campanhas distintas.
4. **Frescor:** se a Zernio expõe a última sincronização por conta de anúncio (campo e endpoint). Sem isso, ver "Gasto velho" na fase 1.
5. **Conversões (para a fase 2):** semântica e retenção de `GET /v2/tracking/events/{eventId}` (por quanto tempo responde; 404 para evento inexistente?) e qual `actionSource` o Meta aceita via Zernio para venda lançada tarde.
6. Latência e tamanho da resposta da chamada da fase 1.

**Resultado (2026-12-29, key `permission: read`):**
- Conexão: 1 Business Meta (`metaads`). As campanhas com entrega nos 30 dias estão todas na conta **BM1CA02** (`act_1298650631043487`), não na BM1CA01 que aparece em `GET /v1/accounts`. Moeda **BRL**, fuso **America/Sao_Paulo** (`GET /v1/ads/accounts?accountId=…`). Sem conversão de moeda nem recorte de fuso.
- Instagram e WhatsApp ainda não conectados.
- 30 dias (29/11–28/12): R$ 66.560 de gasto, 346 anúncios com entrega, objetivos `OUTCOME_LEADS` (R$ 57.993), `OUTCOME_TRAFFIC`, `OUTCOME_ENGAGEMENT`, `LINK_CLICKS`.
- Mapeamento das UTMs: campanha = `utm_campaign`, conjunto = `utm_medium`, anúncio = `utm_content`.
- Casamento com os 3.295 leads `Meta-Ads` do período:

  | nível | gasto total casado | gasto de campanhas de lead casado | leads casados |
  |---|---|---|---|
  | campanha | 87,1% | 100% | 99,8% |
  | campanha + conjunto | 86,3% | 99,0% | 99,8% |
  | campanha + conjunto + anúncio | 86,0% | 98,7% | 99,8% |

  Exato e `chaveNome` dão o mesmo número. O gasto que não casa é de campanhas sem formulário (tráfego, engajamento, seguidores) e de anúncios de lead que não geraram lead no período. Os leads que não casam (7) têm a macro crua `{{campaign.name}}`. Há 9 tuplas (campanha, conjunto, anúncio) repetidas entre anúncios distintos: o join soma por tupla.
- Frescor: a resposta traz `syncedAt`; a doc diz releitura ~1×/h.
- `actions` do Meta trazem `like` (curtida da página), `video_view`, ThruPlay (`videoThruplayWatchedActions`) e `lead`. Nenhuma das 24 campanhas traz ação de seguir o perfil; as de seguidores otimizam `PROFILE_VISIT`/`VISIT_INSTAGRAM_PROFILE`. Custo por seguidor só existe como "misto".
- Itens 5 (conversões) e 6 (latência da chamada final) ficam para quando a fase for desenhada.

**Critério de saída:** cada nível só aparece na tela se ≥ 90% do gasto Meta casar **naquele nível**. Nível abaixo disso não é exibido; corrigir as UTMs antes (ver "Ids nas UTMs").

### Fase 1 — indicadores de marketing (só leitura)

> **Substituída** para a página Marketing por [system-design-marketing-anuncios.md](system-design-marketing-anuncios.md) (2026-12-29): base de custo, recortes, cache, falha e critério de saída de lá prevalecem sobre esta seção.

**Indicadores**, por plataforma → campanha → conjunto → anúncio:
| Etapa | Indicador | Fonte |
|---|---|---|
| Entrega | Investimento, impressões, alcance, frequência, CPM | Zernio (`metrics` do anúncio) |
| Clique | Cliques, CTR, CPC | Zernio |
| Lead | Leads, taxa clique → lead (leads ÷ cliques), CPL | leads do dash ÷ métricas da Zernio |
| Agendamento | Agendamentos, taxa lead → agendamento, custo por agendamento | leads do dash (`status = 'scheduled'`) |
| Venda | Vendas, CAC, ROAS, ROAS de caixa | `vendas_versalhes` + gasto |
| Orgânico (fase 3) | Seguidores, crescimento, alcance e engajamento por post | Zernio `/metrics/accounts`, `/metrics/posts` |

**Custo por resultado de marca** (pedido do Rafael, 2026-12-28: "custo por seguidor, etc"):
| Indicador | Conta | Leitura |
|---|---|---|
| Custo por seguidor (misto) | investimento total ÷ novos seguidores do Instagram na janela | inclui seguidor orgânico → subestima o custo real; rotulado "misto" |
| Custo por seguidor (atribuído) | investimento ÷ seguidores que o Meta atribui ao anúncio | **fora**: nenhuma das 24 campanhas com entrega nos 30 dias da fase 0 traz ação de seguir em `actions` |
| Custo por visita ao perfil, por engajamento, por visualização de vídeo (ThruPlay/CPV) | investimento ÷ ação correspondente | idem: depende das ações que o Meta devolve via Zernio |
- Seguidores só existem a partir do dia em que a conta do Instagram for conectada na Zernio (snapshots diários dela). Antes disso, `—`.
- A fase 0 lista os objetivos das campanhas e as chaves de `actions` que vêm de verdade; só entra na tela o indicador cuja ação existe.

- **Alcance e frequência não se somam** (entre dias nem entre anúncios: a mesma pessoa conta duas vezes). Só valem se vierem da plataforma já calculados para a janela e o nível exatos *[validar na fase 0 se o rollup da Zernio entrega isso]*; senão, `—`.
- Taxa clique → lead só no nível que casar (fase 0) e só para Meta; o clique do Meta não é sessão no site, então a taxa é indicativa.

**Custo e funil:**
- **Fonte:** `GET /v1/ads/tree` (campanha → conjunto → anúncio, com `metrics` somadas na janela; `timeIncrement=1` + `dailyLevel` para série diária), paginado por `page` no nível da campanha (`limit` ≤ 100). Lê o que a Zernio guardou; ela relê a conta ~1×/h.
- **Cache e isolamento:** `unstable_cache` **própria** para o gasto (não dentro das funções de leads/vendas), com a chave de janela das telas e `CACHE_S`; erro capturado **fora** do cache (para não cachear `null`) e card em `Suspense`, no padrão de `getPresencaClosers` (`src/lib/vendas.ts:301-323`). Timeout de 5 s no **total** da paginação, não por página.
- **Join:** pela tupla (campanha, conjunto, anúncio), com a normalização que a fase 0 escolher. Dia do gasto = dia no fuso da conta de anúncio; o dash usa SP (UTC-3). Se a conta não estiver em `America/Sao_Paulo`, o recorte diário diverge — a fase 0 decide.
- **Telas:**
  - Captação: tile "Investimento" e "Custo por lead"; colunas Custo e CPL no card de campanha (e conjunto/anúncio, quando existir card).
  - Agenda: nada. As janelas dela são por data da reunião e incluem futuro (`AGENDA_KEYS`, `src/lib/agenda.ts:87`); gasto não tem par ali. O custo por agendamento fica na Captação.
  - Vendas: CAC e ROAS. **Feito em `marketing-anuncios`:** ligação por e-mail ou telefone, último toque até o dia da compra (`src/lib/atribuicao.ts`, ADR 0002); o texto a seguir é o retrato anterior. **Trabalho novo:** hoje a venda só chega à *fonte* do lead (`getLeadsPorEmail` seleciona `utm_source`, `src/lib/data.ts:609`; `LeadDaVenda` não tem campanha, `data.ts:582-589`). Acrescentar `utm_campaign/medium/content` ao select e ao tipo. Regra de atribuição herdada: resposta **mais recente** do e-mail = último toque (`data.ts:599-600`).
  - Linha **"(gasto sem lead)"** sempre visível: gasto cujo nome não casou. Nunca descartar em silêncio.

**Definições (o spec herda como critério de aceite):**
| Métrica | Numerador | Denominador | Janela |
|---|---|---|---|
| Investimento | gasto Meta (BRL) na janela | — | dia do gasto |
| CPL | gasto Meta | leads com `utm_source = 'Meta-Ads'` | ambos na janela |
| Custo por agendamento (Captação) | gasto Meta | leads Meta-Ads da janela com `status = 'scheduled'` (o mesmo "agendou" da Captação) | ambos na janela da Captação |
| CAC | gasto Meta | vendas com lead Meta-Ads e `faturamento ≥ VALOR_MIN` (só essas buscam lead hoje, `vendas.ts:170-171`) | vendas e gasto na janela |
| ROAS / ROAS de caixa | faturamento / caixa de vendas com lead Meta-Ads e `faturamento ≥ VALOR_MIN` | gasto Meta | idem |

- Google/TikTok **não** entram em nenhum denominador (só "gasto por plataforma").
- CPL em "Tudo": o lead mais antigo é de 18/05/2026 (consulta de 2026-12-28), dentro dos 730 dias de gasto do Meta. Se um dia passar disso, recortar pelo início do gasto disponível.
- Janela "Tudo" e qualquer janela que comece antes de 27/10/2026 (início de `vendas_versalhes`, `vendas.ts:18-19`): CAC e ROAS recortam o gasto a partir de 27/10, com o recorte escrito no subtítulo.
- CAC/ROAS por janela de venda **não é coorte**: venda de hoje pode vir de lead de semanas atrás. O subtítulo diz isso; coorte fica para depois, se pedirem.
- **Moeda:** linhas em moeda diferente de BRL não se somam (a Zernio não converte). Se houver conta em USD (campanhas `MUNDO`?), mostrar separado ou converter com cotação explícita — decisão na fase 0.
- **Google/TikTok:** hoje nenhum lead tem UTM dessas fontes. Entram só como **gasto total por plataforma**, sem CPL, até as UTMs existirem.
- **Falha:** erro, timeout, 429 ou `meta.stale` → `—` e "gasto indisponível"; o resto da tela segue. `meta.backfillPending` → `—` com "importando histórico".
- **Gasto velho:** o card mostra o horário real da última sincronização da conta (se a fase 0 achar o campo). Mais de 6 h → `—` "gasto desatualizado", porque leads ao vivo contra gasto congelado (token do Meta expirado) dão CPL falsamente baixo. **Sem o campo, detecção pelos dados:** último dia com gasto Meta > 0; se existe dia posterior (já fechado) com leads Meta-Ads > 0 e gasto 0, toda janela que cobre esse dia mostra `—` "gasto desatualizado". O dia corrente (parcial) não mostra CPL/CAC. Com mais de uma conta Meta, a regra roda por conta (leads ligados à conta pelo casamento de campanha); sync parado no meio de um dia passa batido (erro de até ~1 dia, aceito).

### Fase 2 — devolver conversões (escrita)
- **Rota** `/api/conversoes`, protegida como `/api/warm` (Bearer `CRON_SECRET`), num cron diário.
- **Pré-requisitos de entrada (não começa sem):** respostas do Rafael sobre LGPD e sobre Purchase já chegando ao Meta (itens 1 e 2 abaixo); fase 0 itens 5; confirmação, com quem opera o espelho do board, de que o `id` de `vendas_versalhes` é estável (nunca truncate + reinsert).
- **Eventos:** `Purchase` por venda com `faturamento ≥ VALOR_MIN` (`vendas.ts:33-39`: abaixo disso é placeholder de R$ 2). Campos: `data_compra`, `faturamento`, `email`, `telefone` (coluna existe em `information_schema.columns` de `vendas_versalhes`, consulta de 2026-12-28; é leitura de PII nova) + `fbp`/`ip` do lead do mesmo e-mail. Sem `fbc` (o lead não grava click id), o casamento no Meta fica abaixo do ideal. `Schedule` por agendamento: opcional.
- **Chamada:** `POST /v2/tracking/events`, lote único, header `Idempotency-Key`, `eventId = venda-<id>`. A Zernio faz o hash de e-mail/telefone.
- **Sem tabela de estado:** a Zernio só deduplica por 48 h. Antes de enviar, `GET /v2/tracking/events/{eventId}` por candidato; **envia só com 404 explícito**. Qualquer outra resposta (timeout, 5xx, 429) → pula e conta como "não verificado". Se a retenção desse GET for menor que a janela de reenvio, este desenho cai e a fase 2 precisa de estado — decisão volta ao Rafael.
- **Janela:** igual à do `actionSource` aceito (Meta: 7 dias web, 62 `offline`), para pegar venda lançada ou com valor preenchido tarde. Edição de valor **depois** do envio não é corrigida (o Meta não apaga conversão).
- **Middleware:** incluir `/api/conversoes` em `isPublic` (`src/middleware.ts:43-47`); sem isso o cron leva 307 para `/login` sem erro visível. Resposta ≠ 200 aparece no log do cron — log não é alerta; conversão perdida em silêncio é risco aceito.
- **Teste:** `testCode` primeiro (Meta Test Events). TikTok offline não tem modo de teste.
- **Key separada** (`permission: write`, escopo do profile); a de leitura continua read-only. Ganho limitado: as duas ficam nas envs do mesmo projeto Vercel e qualquer código de servidor lê ambas. Aceito.

### Fase 3 — social orgânico
- `GET /v1/metrics/accounts` e `GET /v1/metrics/posts` (caminhos conferidos no OpenAPI v1; parâmetros a conferir). Atualização diária/~90 min.
- Histórico de seguidores do Instagram só a partir da conexão (snapshots da Zernio) — o card nasce vazio e enche com o tempo.
- Tela nova ou seção na Captação: decidir no spec.

## Decisões
| Decisão | Escolha | Por quê | Recusado |
|---|---|---|---|
| Onde mora o gasto | lido ao vivo da Zernio, cacheado no Next | volume ínfimo (< 1 req/min); a Zernio já é o armazém sincronizado e grátis para leitura; o Supabase é de outra org e é só leitura | espelhar em tabela no Supabase: estado novo, cron (Hobby = 1x/dia) e escrita no banco alheio sem ganho medido |
| SDK | `fetch` puro | 3–4 endpoints; o projeto tem 4 dependências | `@zernio/node`: dependência a mais para pouco uso |
| API | v2 | v1 só recebe correção até 07/03/2027 | v1 |
| Fila/worker | nenhum | 1 lote/dia de < 100 eventos | QStash/filas: over-engineering para esse volume |
| Rate limit/circuit breaker próprio | não | folga > 1.000× no limite; timeout + `—` cobre a falha | breaker: sem volume que justifique |
| Estado de envio da CAPI | consultar a própria Zernio por `eventId` | evita escrever no banco | tabela `conversoes_enviadas` (precisaria DDL no banco alheio) |

## Ids nas UTMs (recomendação para depois da fase 0)
Casar por nome quebra em renomeação e nome repetido. A própria Zernio recomenda ids na URL (`utm_content={{ad.id}}`, `/products/conversions-api/tie-sales-to-campaigns`). Custa: mudar os parâmetros de URL nos anúncios **e** fazer o formulário gravar o id — `process_yay_lead` e `get_all_leads_v2` listam colunas à mão (mesma armadilha do `score_novo`). Só vale se a fase 0 medir casamento ruim.

## Observabilidade
- Carimbo "Atualizado em" já existe; acrescentar o horário real da sincronização do gasto (ver "Gasto velho"); texto fixo "Meta atualiza em ~1 h" só se a fase 0 não achar o campo.
- `/api/warm` registra status da chamada à Zernio; `/api/conversoes` devolve contagem enviados/pulados/recusados.
- Webhook `account.ads.sync_failed` existe (`/webhooks/ads`) — não entra agora (precisaria endpoint público e estado); a detecção de gasto velho na tela cobre o caso.

## Decisões que são do Rafael (1-way door / fora do código)
1. **LGPD (fase 2):** enviar e-mail/telefone de comprador à Zernio (EUA) e às plataformas exige base legal e menção na política de privacidade do formulário.
2. **Duplicidade de Purchase:** se o Meta já recebe compra (Hotmart/pixel), a CAPI dobra a conversão e engana o algoritmo. Confirmar o que chega hoje no Events Manager.
3. **Google/TikTok sem UTM:** estão rodando? Se sim, os links precisam de UTM para entrar no CPL.
4. **API key:** onde está; criar uma de leitura (`permission: read`) para o dash.

## Handoff (fase 1 = indicadores de marketing)
Fase 0 é um script de descoberta (sem código de produção). Depois: `/dryos-pipeline zernio-custo` herda estes NFRs como critérios de aceite (falha → `—`, gasto sem lead visível, moeda não somada, taxa de casamento medida).

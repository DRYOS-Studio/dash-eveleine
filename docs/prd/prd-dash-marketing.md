# PRD — dash de marketing completa (Versalhes)

Rascunho de 2026-12-28. É insumo: quem aprova é o Rafael. O design técnico vem depois, via
`/dryos-arch`, e parte do que já existe em [system-design-zernio.md](../design/system-design-zernio.md)
(integração de custo). Números marcados "medido" saíram do banco em 2026-12-28.

## 1. Problema

Hoje a dash mostra só **o meio e o fim do funil**: Captação (respostas de formulário), Agenda
(reuniões, presença, no-show) e Vendas (receita, time comercial). O que vem **antes do lead**
fica de fora: investimento, alcance, cliques e Instagram orgânico. Também fica de fora
**quanto custa** cada etapa.

Evidência (pedidos do Rafael em 2026-12-28):
- "queremos os indicadores de marketing"
- "saber por exemplo custo por seguidor, etc"
- "metrificar de onde estão vindo os leads"
- "quais ads estão funcionando mais"
- "precisa ser uma dashboard de marketing completa, vamos incrementar as etapas"

Consequências:
- Não dá para dizer qual anúncio **se paga**. O ranking de 2026-12-28 mostra a qualidade do
  lead por anúncio, mas não mostra o custo.
- Não há visão de canal. Medido: 87% dos leads são Meta-Ads, e 0 vêm de Google ou TikTok.
  O orgânico está espalhado em vários rótulos (`organico`, `Instagram`,
  `InstagramVersalhes`, `ig`).
- Lixo entra nas contas. Medido: 88 leads de `teste_dryos` e 528 sem fonte em 90 dias.

## 2. Personas e cenários

- **Rafael e o time com a senha da dash.** Decidem onde pôr verba e qual criativo escalar
  ou pausar.
  - Cenário 1: na segunda-feira, abre a dash e vê o funil da semana, do investimento à
    venda, e em qual etapa a conversão caiu.
  - Cenário 2: antes de mexer em verba, ordena os anúncios por CAC e ROAS.
  - Cenário 3: avalia o Instagram (seguidores, custo por seguidor, posts que mais engajam).

Se houver outras personas (gestor de tráfego, social media, sócios), elas são pergunta aberta.

## 3. Escopo

O funil passa de 3 para 7 etapas. Das 7, as etapas 1, 2 e 7 são novas, a 3 cresce, e a 4,
a 5 e a 6 já existem e ganham o custo.

| # | Etapa | Status | Pronto quando… |
|---|---|---|---|
| 1 | **Exposição**: investimento, impressões, alcance, frequência, CPM; seguidores | nova | os números por plataforma e por campanha batem com o gerenciador de anúncios na mesma janela (tolerância a definir) |
| 2 | **Interesse**: cliques, CTR, CPC; visitas ao perfil, engajamento, ThruPlay | nova | idem, para o nível que a plataforma entrega |
| 3 | **Lead**: Captação atual + origem (canal, posicionamento) + CPL | cresce | cada lead cai em exatamente um canal, e `teste_dryos` fica fora dos totais |
| 4 | **Agendamento**: + custo por agendamento | existe | o custo aparece ao lado da taxa lead → agendamento |
| 5 | **Comparecimento**: presença e no-show + custo por reunião realizada | existe | idem |
| 6 | **Venda**: + CAC, ROAS e venda por campanha e anúncio | cresce | a venda chega até o anúncio, não só até a fonte |
| 7 | **Marca (orgânico)**: seguidores, crescimento, alcance e engajamento por post, custo por seguidor | nova | os seguidores batem com o Instagram a partir do dia em que a conta for conectada |

**Página nova "Marketing"** (decisão do Rafael, 2026-12-28). Fica antes da Captação no
menu, e a fonte do tráfego é a Zernio. Ela reúne as etapas 1, 2 e 7, mais:
- **Perfis do Instagram da marca** (decisão do Rafael, 2026-12-28: só Instagram). Seguidores,
  crescimento, alcance e engajamento de cada perfil. Quais perfis exatamente: pergunta aberta.
- **Conteúdos que mais performaram.** Ranking de posts e reels **ordenado pela taxa de
  engajamento** (decisão do Rafael, 2026-12-28). Alcance, seguidores ganhos e leads aparecem
  como colunas de apoio. Cada linha traz a miniatura e o link do post.
- **Criativos × vendas.** Por anúncio: investimento, leads, agendamentos, vendas,
  faturamento, CPL, CAC e ROAS, ordenável. Amostra pequena vem sinalizada. Depende dos dados
  de venda da seção abaixo.

**Princípio da página (Rafael, 2026-12-28: "quero números claros e que facilitem a tomada de
decisão"):** cada bloco responde a uma decisão (escalar, pausar ou trocar um criativo; mudar
verba de canal). Isso quer dizer:
- o número principal fica em destaque, e o contexto (taxa, comparação) vem logo ao lado;
- um anúncio que se destaca, para o bem ou para o mal, aparece marcado **em relação à média
  dos outros anúncios da mesma janela** (decisão do Rafael, 2026-12-28). Isso dispensa meta
  fixa. Os cortes da marca (ex.: acima de 1,5× a média = verde, abaixo de 0,5× = vermelho)
  ficam para o design;
- amostra pequena vem sinalizada, para ninguém decidir em cima de 3 vendas.

**Qualidade do lead por anúncio.** Por anúncio:
- leads e % de lead qualificado (score novo 10 ou 3, regra em `CLAUDE.md`);
- % que agendou entre os qualificados;
- vendas e % de lead que vira venda;
- com a Zernio, custo por lead qualificado.

Medido em 20 dias (até 2026-12-28): score 0 e 1 nunca agendam, porque nenhum lead de
score ≥ 3 está como `complete`. Isso indica que o formulário só oferece a agenda para score
alto. Por isso a métrica útil é a % de leads qualificados, e não "score baixo não agendou".
O significado de `partial` precisa ser verificado: 702 leads de score ≥ 3 estão nesse
status.

As etapas 3 a 6 continuam nas telas atuais (Captação, Agenda, Vendas), que ganham os custos.

### Estado dos dados de venda (medido em 2026-12-28, `vendas_versalhes`)

**A venda está chegando do Monday.** A tabela tem 360 linhas, todas de 1 board, a última
recebida às 16:43 de 28/12, e houve vendas em todos os dias úteis das últimas duas semanas.
Medi só o lado do banco: não comparei com a contagem do Monday, porque o conector do Monday
não está autorizado aqui.

Dois problemas atrapalham o cruzamento com os criativos:

| Problema | Medido | Efeito |
|---|---|---|
| **Faturamento digitado em milhares** (15 em vez de 15.000) | 114 vendas com valor entre R$ 1 e R$ 99: 47 com 7, 32 com 15, 23 com 5 e 5 com 20. Esses valores batem com a mediana dos produtos (Black ≈ 15 mil, Versalhes 5–7 mil, Anual 20 mil) | **resolvido no PR #16:** a dash lê como milhares todo faturamento ou caixa entre 0 e 100 (`src/lib/milhar.ts`). Antes, essas vendas ficavam fora da receita (~R$ 1,09 mi) |
| **Venda sem lead** | das 355 vendas com data, 243 casam com um lead pelo e-mail e 256 pelo e-mail ou pelo telefone. 149 (42%) têm algum anúncio Meta no histórico | em 2026-12-28 a dash casava só pelo e-mail (já mudou: e-mail ou telefone, ADR 0002). Usar também o telefone ganha 13 vendas. 99 vendas não têm lead nenhum: comprador que não passou pelo formulário, ou que usou outro e-mail ou telefone |

**Relatório diário por WhatsApp** (decisão do Rafael, 2026-12-28). Todo dia sai uma
mensagem com os indicadores do dia, enviada pela Zernio. O formato fica para depois.
- Já confirmado no conteúdo: os leads captados e a quantidade por score. Usa o score novo; o
  lead sem ele aparece como "Score antigo", igual à Captação.
- Pronto quando: a mensagem chega todo dia no horário combinado aos números cadastrados,
  com os mesmos números que a dash mostra para "Ontem" (ou "Hoje", a definir).
- Restrição da Meta: mensagem que a empresa inicia fora da janela de 24 h só pode sair como
  **template aprovado** (fonte: docs.zernio.com/platforms/whatsapp/templates). O template
  tem texto fixo e variáveis. Mudar o formato depois exige nova aprovação da Meta, então o
  formato tem de ser definido antes de construir.

**Fora desta versão:**
- Devolver vendas ao Meta (CAPI). Está em espera por decisão de 2026-12-28 e depende de LGPD.
- Edição de campanha ou verba pela dash. A dash só lê.
- Coorte (o CAC de quem *entrou* na semana). A primeira versão é por janela de venda.
- Atribuição multi-toque. Fica o último toque, como hoje.

## 4. Requisitos funcionais

- **RF1.** Toda etapa aceita as mesmas janelas e o intervalo personalizado das telas atuais.
- **RF2.** Os indicadores de custo descem por plataforma → campanha → conjunto → anúncio.
- **RF3.** Todo lead é classificado em um canal: Meta pago, Instagram orgânico, Google,
  TikTok, YouTube, sem origem ou teste. Teste nunca entra em total.
- **RF4.** CPL, custo por agendamento, CAC e ROAS seguem as definições da tabela de
  [system-design-zernio.md](../design/system-design-zernio.md) (numerador, denominador e
  janela). O custo por comparecimento ainda não tem definição: o design precisa decidir
  qual janela usar, porque a Agenda filtra pela data da reunião.
- **RF5.** A venda é ligada ao lead pelo e-mail **ou** pelo telefone (decisão do Rafael,
  2026-12-28). O telefone é comparado só pelos dígitos, nos 11 finais. A venda é atribuída a
  campanha, conjunto e anúncio pelo último toque desse lead. Medido: 243 vendas casam pelo
  e-mail, 256 pelo e-mail ou pelo telefone.
- **RF6.** Gasto que não casa com nenhum lead aparece numa linha "(gasto sem lead)". Nunca
  é descartado.
- **RF7.** Quando o dado de custo falta, atrasa ou falha, aparece `—` com o motivo. Nunca
  aparece `0`. As etapas 3 a 6 continuam funcionando sem o custo.
- **RF8.** Alcance e frequência não são somados entre dias nem entre anúncios. Só aparecem
  se a plataforma entregar o valor já calculado para aquela janela.
- **RF9.** O custo por seguidor aparece como "misto" (investimento ÷ novos seguidores).
  A versão "atribuído" só entra se a plataforma devolver essa ação.
- **RF10.** Cada indicador novo ganha uma entrada no `manual-do-produto.md`.
- **RF11.** O relatório diário usa as mesmas definições e os mesmos dados da dash. Nunca um
  cálculo paralelo.
- **RF12.** Se o dado estiver indisponível ou atrasado, o relatório diz isso no lugar do
  número (mesma regra do `—`). Nunca manda `0`.
- **RF13.** O envio não se repete: se o disparo rodar duas vezes no mesmo dia, sai uma
  mensagem só.

## 5. NFRs

| NFR | Valor | Fonte |
|---|---|---|
| Usuários / req por minuto | ≤10 usuários, < 1 req/min | **premissa** (dash interna, senha única), a confirmar |
| Pico | sem pico conhecido | pergunta aberta |
| Latência p95 | igual à de hoje: 0,3–0,55 s com cache quente, até ~7 s frio | medido em 2026-11-03 (memória de performance) |
| Frescor do custo | ~1 h (Google ~3 h) | limite da Zernio, que a dash não melhora |
| Volume | ~10,5 mil leads por 90 dias (medido); anúncios ativos ainda desconhecidos | fase 0 da Zernio |
| Orçamento mensal | ~US$ 12 (4 conexões Zernio) | **premissa**, a validar |
| Horário do relatório diário | a definir | pergunta aberta |
| Custo do WhatsApp | Meta cobra por template entregue; a categoria (utilidade ou marketing) muda o preço | **premissa**, a validar com a Zernio/Meta |
| Disponibilidade | a Zernio cair não derruba as etapas 3 a 6 | regra do repo ("info errada é pior que nenhuma") |

## 6. Critérios de aceite macro

1. Dada a janela "7 dias", quando abro a página Marketing, então vejo o investimento, o
   alcance, os cliques e os perfis sociais, e o investimento bate com o gerenciador do Meta.
2. Dado um anúncio com vendas, quando ordeno o ranking por ROAS, então o faturamento dele é
   igual à soma das vendas atribuídas pelo último toque.
3. Dada a Zernio fora do ar, quando abro qualquer tela, então custo e exposição mostram `—`
   com o motivo, e Captação, Agenda e Vendas mostram os mesmos números de antes.
4. Dados leads de `teste_dryos` na janela, quando vejo os totais, então eles não estão lá e
   aparecem só na linha "teste".
5. Dado um gasto cujo nome de anúncio não casa com nenhum lead, quando vejo o ranking, então
   ele aparece em "(gasto sem lead)".

## 7. Premissas a verificar

| Premissa | Como verificar |
|---|---|
| A Zernio entrega gasto por anúncio com nomes que casam com as UTMs | fase 0 do design doc (taxa de casamento por nível) |
| O Meta devolve, via Zernio, as ações de seguir, visita ao perfil e ThruPlay | fase 0: listar as chaves de `actions` |
| Google e TikTok têm campanha rodando | perguntar; hoje 0 leads com essas UTMs |
| O Instagram orgânico pode ser conectado na Zernio, e o histórico de seguidores começa só na conexão | fase 0 |
| O número do Rafael pode ser conectado à Zernio como remetente e enviar para ele mesmo | fase 0: conectar e mandar uma mensagem de teste |
| O template do relatório é aprovado como "utilidade" (não "marketing") | submeter o template e ver a categoria que a Meta dá |
| Todas as contas de anúncio estão em BRL e no fuso de SP | fase 0 |

## 8. Perguntas abertas (bloqueiam o `/dryos-arch`)

1. ~~Faturamento < R$ 100~~: resolvido. São milhares, e a dash corrige desde o PR #16 (faturamento e caixa).
2. **Quais perfis do Instagram** (@)? O Rafael conecta os perfis na Zernio (2026-12-28); a fase 0
   lista quais vieram. Os leads orgânicos chegam com duas fontes, `Instagram` (484 em 90 dias)
   e `InstagramVersalhes` (243), o que sugere dois perfis.
3. ~~"Melhor conteúdo"~~: decidido, é a taxa de engajamento.
4. **Quem mais usa a dash?** Isso define se há permissão por pessoa ou se continua a senha
   única.
5. ~~Metas~~: decidido, a marca é relativa à média dos outros anúncios.
6. **Google/TikTok:** rodam hoje? Se rodam sem UTM, a etapa de lead deles fica sem custo.
7. **API key de leitura da Zernio:** o Rafael vai enviar (2026-12-28); ainda não chegou. Sem ela, a página Marketing e
   todo indicador de custo esperam.
8. **Tolerância** aceita entre a dash e o gerenciador de anúncios (ex.: ±2%).
9. **Relatório diário:** por enquanto só o Rafael recebe (decisão de 2026-12-28). Falta
   definir o horário e se o relatório cobre o dia anterior fechado ou o dia em curso. Observação: a API oficial do WhatsApp não envia para
   grupos comuns, só para números. Isso é leitura minha, ainda a confirmar na Zernio.
10. **Número remetente:** o número do Rafael (decisão de 2026-12-28), conectado à Zernio.
    Ponto a confirmar na Zernio (leitura minha, não verificada): o Rafael também é o único
    destinatário, e não sei se a API envia do número para ele mesmo. Se não enviar, o
    destinatário passa a ser outro número, ou o remetente passa a ser um número da empresa.

// Contas da página Marketing (parte de anúncios). Funções puras, sem import: os testes rodam
// este arquivo direto no node. Definições e porquês: docs/design/system-design-marketing-anuncios.md.
//
// `null` em qualquer número = a tela mostra `—`. Nunca `0` no lugar de "não sei".

/** Gasto de uma tupla (campanha, conjunto, anúncio) num dia, como a Zernio devolve. */
export type GastoLinha = {
  c: string;
  s: string;
  a: string;
  /** campanha com objetivo `OUTCOME_LEADS` */
  lead: boolean;
  dia: string; // YYYY-MM-DD, fuso da conta (SP)
  gasto: number;
  impr: number;
  cliques: number;
};

/** Carimbos de uma resposta da Zernio (chamada A ou B). */
export type Carimbo = {
  /** última leitura da conta pela Zernio (ISO) */
  syncedAt: string;
  /** false quando a Zernio respondeu 202 (histórico ainda importando) */
  completo: boolean;
  /** quando NÓS lemos a Zernio (ISO); vai dentro do valor cacheado */
  geradoEm: string;
};

export type Gasto = Carimbo & {
  linhas: GastoLinha[];
};

/** Leads Meta-Ads de uma tupla na janela. */
export type LeadTupla = {
  c: string;
  s: string;
  a: string;
  leads: number;
  /** leads com `submitted_at` ≥ CORTE_SCORE */
  leadsCorte: number;
  /** score novo 10 ou 3, entre os `leadsCorte` */
  qual: number;
  qualAgendou: number;
  agendou: number;
};

/** Venda da janela já ligada ao lead (atribuicao.ts). `tupla` null = último toque não é Meta-Ads. */
export type VendaAtrib = { tupla: { c: string; s: string; a: string } | null; fat: number };

export type Periodo = { key: string; fromDate: string | null; toDate: string | null };

export type Contexto = {
  /** dia de hoje em SP, YYYY-MM-DD */
  hoje: string;
  /** agora, ISO */
  agora: string;
};

export const CORTE_SCORE = "2026-12-10"; // todo lead Meta tem score novo desde então (09/12: 86 de 153 sem)
export const CORTE_VENDAS = "2026-10-27"; // início de `vendas_versalhes`
export const DIAS_GASTO = 90; // a chamada A cobre hoje−89 … hoje
// > bloco de cache (3 h) + atraso normal da Zernio (~1 h): dado lido no início do bloco e visto no
// fim dele não pode cair aqui com a Zernio funcionando. `agora` = hora da renderização.
export const SYNC_MAX_H = 5;
/** idade máxima do nosso cache: o bloco de 3 h garante isso pela chave; aqui é a rede */
export const CACHE_MAX_H = 3;
export const AMOSTRA_LEADS = 20;
export const AMOSTRA_VENDAS = 5;
export const SAUDE_MIN = 0.95;

export type Marca = "verde" | "vermelho";
type Metrica = "cpl" | "pctQual" | "custoQual" | "cac" | "roas";

export type Linha = {
  anuncio: string;
  inv: number | null;
  impr: number | null;
  cliques: number | null;
  ctr: number | null;
  /** alcance não se soma entre tuplas: sempre null na linha de criativo */
  alcance: null;
  leads: number;
  leadsCorte: number;
  qual: number;
  agendou: number;
  qualAgendou: number;
  vendas: number;
  faturamento: number;
  cpl: number | null;
  pctQual: number | null;
  custoQual: number | null;
  cac: number | null;
  roas: number | null;
  marcas: Partial<Record<Metrica, Marca>>;
  /** < AMOSTRA_LEADS leads: CPL sem marca */
  amostraPequena: boolean;
  /** < AMOSTRA_LEADS leads de corte (score novo): % e custo por qualificado sem marca */
  poucosCorte: boolean;
  /** < AMOSTRA_VENDAS vendas: CAC e ROAS sem marca */
  poucasVendas: boolean;
  /** gastou e não gerou lead na janela */
  semLead: boolean;
};

export type Marketing = {
  /** motivo de o custo estar indisponível; null = custo disponível */
  semCusto: string | null;
  /** motivo de os custos por resultado estarem ocultos (dia em curso, ontem ainda não lido) */
  semPorResultado: string | null;
  syncedAt: string | null;
  faixa: {
    invTotal: number | null;
    invLead: number | null;
    leads: number;
    qual: number;
    leadsCorte: number;
    vendas: number;
    faturamento: number;
    cpl: number | null;
    pctQual: number | null;
    custoQual: number | null;
    cac: number | null;
    roas: number | null;
  };
  ranking: Linha[];
  fora: { leads: number; vendas: number; faturamento: number };
  saude: { pct: number | null; aviso: boolean };
};

const chave = (t: { c: string; s: string; a: string }) => `${t.c.trim()}\u0000${t.s.trim()}\u0000${t.a.trim()}`;
const div = (n: number, d: number) => (d > 0 ? n / d : null);
const maxStr = (a: string, b: string) => (a > b ? a : b);

/** `YYYY-MM-DD` ± n dias. */
export const somaDias = (dia: string, n: number) => {
  const [y, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

/** 00:00 SP do dia `hoje`, ISO. */
const meiaNoiteSP = (hoje: string) => {
  const [y, m, d] = hoje.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 3)).toISOString();
};

function diasDaJanela(p: Periodo, hoje: string): number {
  if (!p.fromDate) return Infinity;
  const fim = p.toDate ?? hoje;
  return Math.round((Date.parse(fim) - Date.parse(p.fromDate)) / 86_400_000) + 1;
}

/** Motivo de o custo não poder ser mostrado nesta janela; null = pode. A cobertura vem antes da
 *  ausência de dado: fora dos 90 dias a chamada nem é feita, e o motivo é a janela, não a Zernio. */
export function motivoSemCusto(gasto: Carimbo | null, p: Periodo, ctx: Contexto): string | null {
  if (!p.fromDate || p.fromDate < somaDias(ctx.hoje, -(DIAS_GASTO - 1)))
    return `gasto disponível só para os últimos ${DIAS_GASTO} dias`;
  if (!gasto) return "Zernio indisponível";
  if (!gasto.completo) return "histórico de gasto ainda importando";
  const agora = Date.parse(ctx.agora);
  const sync = Date.parse(gasto.syncedAt);
  const lido = Date.parse(gasto.geradoEm);
  // carimbo ausente ou inválido também é "não sei se está fresco"
  if (!Number.isFinite(sync) || agora - sync > SYNC_MAX_H * 3600_000) return "gasto desatualizado";
  if (!Number.isFinite(lido) || agora - lido > CACHE_MAX_H * 3600_000) return "gasto desatualizado";
  return null;
}

/** Dia incompleto: janela de 1 dia que é hoje, ou que é ontem antes de a Zernio ler o dia fechado. */
function motivoSemPorResultado(gasto: Gasto, p: Periodo, ctx: Contexto): string | null {
  const fim = p.toDate ?? ctx.hoje;
  if (fim === ctx.hoje && diasDaJanela(p, ctx.hoje) === 1) return "dia em curso";
  if (fim === somaDias(ctx.hoje, -1) && Date.parse(gasto.syncedAt) < Date.parse(meiaNoiteSP(ctx.hoje)))
    return "ontem ainda não lido pela Zernio";
  return null;
}

type Acc = {
  inv: number;
  invQ: number;
  invV: number;
  impr: number;
  cliques: number;
  leads: number;
  leadsCorte: number;
  qual: number;
  qualAgendou: number;
  agendou: number;
  vendas: number;
  faturamento: number;
};
const novoAcc = (): Acc => ({
  inv: 0, invQ: 0, invV: 0, impr: 0, cliques: 0,
  leads: 0, leadsCorte: 0, qual: 0, qualAgendou: 0, agendou: 0, vendas: 0, faturamento: 0,
});

export function montarMarketing(
  gasto: Gasto | null,
  leads: LeadTupla[],
  vendas: VendaAtrib[],
  p: Periodo,
  ctx: Contexto,
): Marketing {
  const semCusto = motivoSemCusto(gasto, p, ctx);
  const comCusto = semCusto === null && gasto !== null;
  const semPorResultado = comCusto ? motivoSemPorResultado(gasto, p, ctx) : null;
  const porResultado = comCusto && semPorResultado === null;

  const de = p.fromDate ?? "0000-00-00";
  const ate = p.toDate ?? ctx.hoje;
  const deQ = maxStr(de, CORTE_SCORE);
  const deV = maxStr(de, CORTE_VENDAS);
  const qualPossivel = ate >= CORTE_SCORE;
  const vendasPossivel = ate >= CORTE_VENDAS;

  // universo: tuplas de campanha de lead conhecidas pela chamada A (90 dias), com ou sem gasto
  // na janela. Sem a Zernio, ou com janela além dos 90 dias da chamada A, não há universo: o
  // ranking agrupa os leads Meta só pelo nome do anúncio e a saúde fica `—`.
  const cobre = !!p.fromDate && p.fromDate >= somaDias(ctx.hoje, -(DIAS_GASTO - 1));
  const universo = gasto && cobre && gasto.completo ? new Set(gasto.linhas.filter((l) => l.lead).map(chave)) : null;
  const noRanking = (t: { c: string; s: string; a: string }) => (universo ? universo.has(chave(t)) : true);

  const porAnuncio = new Map<string, Acc>();
  const acc = (a: string) => {
    const k = a.trim();
    let x = porAnuncio.get(k);
    if (!x) porAnuncio.set(k, (x = novoAcc()));
    return x;
  };

  let invTotal = 0;
  let invLead = 0;
  let invLeadQ = 0;
  let invLeadV = 0;
  for (const g of gasto?.linhas ?? []) {
    if (g.dia < de || g.dia > ate) continue;
    invTotal += g.gasto;
    if (!g.lead) continue;
    invLead += g.gasto;
    const x = acc(g.a);
    x.inv += g.gasto;
    x.impr += g.impr;
    x.cliques += g.cliques;
    if (g.dia >= deQ) {
      invLeadQ += g.gasto;
      x.invQ += g.gasto;
    }
    if (g.dia >= deV) {
      invLeadV += g.gasto;
      x.invV += g.gasto;
    }
  }

  const tot = novoAcc();
  const fora = { leads: 0, vendas: 0, faturamento: 0 };
  for (const l of leads) {
    tot.leads += l.leads;
    tot.leadsCorte += l.leadsCorte;
    tot.qual += l.qual;
    if (!noRanking(l)) {
      fora.leads += l.leads;
      continue;
    }
    const x = acc(l.a);
    x.leads += l.leads;
    x.leadsCorte += l.leadsCorte;
    x.qual += l.qual;
    x.qualAgendou += l.qualAgendou;
    x.agendou += l.agendou;
  }
  for (const v of vendas) {
    if (!v.tupla) continue; // último toque não é Meta
    tot.vendas++;
    tot.faturamento += v.fat;
    if (!noRanking(v.tupla)) {
      fora.vendas++;
      fora.faturamento += v.fat;
      continue;
    }
    const x = acc(v.tupla.a);
    x.vendas++;
    x.faturamento += v.fat;
  }

  const custo = (n: number | null) => (comCusto ? n : null);
  const resultado = (n: number | null) => (porResultado ? n : null);

  const ranking: Linha[] = [...porAnuncio.entries()]
    // sem custo (Zernio fora, velha, 202 ou fora dos 90 dias) a linha só de gasto seria só "—"
    .filter(([, x]) => (comCusto && x.inv > 0) || x.leads > 0 || x.vendas > 0)
    .map(([anuncio, x]) => ({
      anuncio,
      inv: custo(x.inv),
      impr: custo(x.impr),
      cliques: custo(x.cliques),
      ctr: custo(div(x.cliques, x.impr)),
      alcance: null,
      leads: x.leads,
      leadsCorte: x.leadsCorte,
      qual: x.qual,
      agendou: x.agendou,
      qualAgendou: x.qualAgendou,
      vendas: x.vendas,
      faturamento: x.faturamento,
      // sem gasto na janela (gastou antes, lead chegou agora) o custo é desconhecido, não R$ 0
      cpl: x.inv > 0 ? resultado(div(x.inv, x.leads)) : null,
      pctQual: qualPossivel ? div(x.qual, x.leadsCorte) : null,
      custoQual: qualPossivel && x.invQ > 0 ? resultado(div(x.invQ, x.qual)) : null,
      cac: vendasPossivel && x.invV > 0 ? resultado(div(x.invV, x.vendas)) : null,
      roas: vendasPossivel && x.invV > 0 ? resultado(x.faturamento / x.invV) : null,
      marcas: {},
      amostraPequena: x.leads < AMOSTRA_LEADS,
      poucosCorte: x.leadsCorte < AMOSTRA_LEADS,
      poucasVendas: x.vendas < AMOSTRA_VENDAS,
      semLead: comCusto && x.inv > 0 && x.leads === 0,
    }))
    .sort((a, b) => (b.inv ?? 0) - (a.inv ?? 0) || b.leads - a.leads || a.anuncio.localeCompare(b.anuncio));

  marcar(ranking, porAnuncio);

  const noRank = ranking.reduce((s, l) => s + l.leads, 0);
  const saudePct = universo ? div(noRank, tot.leads) : null;

  return {
    semCusto,
    semPorResultado,
    syncedAt: gasto?.syncedAt ?? null,
    faixa: {
      invTotal: custo(invTotal),
      invLead: custo(invLead),
      leads: tot.leads,
      qual: tot.qual,
      leadsCorte: tot.leadsCorte,
      vendas: tot.vendas,
      faturamento: tot.faturamento,
      cpl: invLead > 0 ? resultado(div(invLead, tot.leads)) : null,
      pctQual: qualPossivel ? div(tot.qual, tot.leadsCorte) : null,
      custoQual: qualPossivel && invLeadQ > 0 ? resultado(div(invLeadQ, tot.qual)) : null,
      cac: vendasPossivel && invLeadV > 0 ? resultado(div(invLeadV, tot.vendas)) : null,
      roas: vendasPossivel && invLeadV > 0 ? resultado(tot.faturamento / invLeadV) : null,
    },
    ranking,
    fora,
    saude: {
      pct: saudePct,
      aviso: saudePct !== null && diasDaJanela(p, ctx.hoje) >= 7 && saudePct < SAUDE_MIN,
    },
  };
}

/** Marca verde/vermelho em relação à média agregada das linhas com amostra suficiente. */
function marcar(ranking: Linha[], acc: Map<string, Acc>) {
  const defs: { m: Metrica; num: (x: Acc) => number; den: (x: Acc) => number; ok: (x: Acc) => boolean; custo: boolean }[] = [
    { m: "cpl", num: (x) => x.inv, den: (x) => x.leads, ok: (x) => x.leads >= AMOSTRA_LEADS, custo: true },
    { m: "pctQual", num: (x) => x.qual, den: (x) => x.leadsCorte, ok: (x) => x.leadsCorte >= AMOSTRA_LEADS, custo: false },
    { m: "custoQual", num: (x) => x.invQ, den: (x) => x.qual, ok: (x) => x.leadsCorte >= AMOSTRA_LEADS, custo: true },
    { m: "cac", num: (x) => x.invV, den: (x) => x.vendas, ok: (x) => x.vendas >= AMOSTRA_VENDAS, custo: true },
    { m: "roas", num: (x) => x.faturamento, den: (x) => x.invV, ok: (x) => x.vendas >= AMOSTRA_VENDAS, custo: false },
  ];
  for (const d of defs) {
    const elegiveis = ranking.filter((l) => l[d.m] !== null && d.ok(acc.get(l.anuncio)!));
    let n = 0;
    let den = 0;
    for (const l of elegiveis) {
      const x = acc.get(l.anuncio)!;
      n += d.num(x);
      den += d.den(x);
    }
    const media = div(n, den);
    if (!media) continue;
    for (const l of elegiveis) {
      const r = (l[d.m] as number) / media;
      const bom = d.custo ? r <= 0.67 : r >= 1.5;
      const ruim = d.custo ? r >= 1.5 : r <= 0.5;
      if (bom) l.marcas[d.m] = "verde";
      else if (ruim) l.marcas[d.m] = "vermelho";
    }
  }
}

// ── leads → tupla ────────────────────────────────────────────────────────────

/** Linha de `leads_consolidados` como a leitura da Marketing traz. */
export type LinhaLead = {
  utm_source: string | null;
  utm_campaign: string | null;
  utm_medium: string | null;
  utm_content: string | null;
  score_novo: number | null;
  status: string | null;
  submitted_at: string;
};

export const FONTE_META = "Meta-Ads";
/** 00:00 SP de CORTE_SCORE, em ms */
const CORTE_SCORE_MS = Date.parse(`${CORTE_SCORE}T03:00:00Z`);
const QUALIFICADO = new Set([10, 3]); // CLAUDE.md: só os scores novos 10 e 3 agendam

/** Agrupa as linhas de lead Meta por tupla (campanha, conjunto, anúncio). Outras fontes ficam fora. */
export function agregarLeads(linhas: LinhaLead[]): LeadTupla[] {
  const m = new Map<string, LeadTupla>();
  for (const r of linhas) {
    if ((r.utm_source ?? "").trim() !== FONTE_META) continue;
    const t = { c: (r.utm_campaign ?? "").trim(), s: (r.utm_medium ?? "").trim(), a: (r.utm_content ?? "").trim() };
    const k = chave(t);
    let x = m.get(k);
    if (!x) m.set(k, (x = { ...t, leads: 0, leadsCorte: 0, qual: 0, qualAgendou: 0, agendou: 0 }));
    const agendou = r.status === "scheduled";
    x.leads++;
    if (agendou) x.agendou++;
    if (Date.parse(r.submitted_at) >= CORTE_SCORE_MS) {
      x.leadsCorte++;
      if (r.score_novo != null && QUALIFICADO.has(r.score_novo)) {
        x.qual++;
        if (agendou) x.qualAgendou++;
      }
    }
  }
  return [...m.values()];
}

// ── campanhas (chamada B) ────────────────────────────────────────────────────

export type CampanhaB = { nome: string; objetivo: string; gasto: number; impr: number; alcance: number; cliques: number };
export type LinhaCampanha = CampanhaB & { frequencia: number | null; cpm: number | null };

/** Bloco de campanhas: mesmas regras de frescor e cobertura do custo; null nas linhas = `—`. */
export function montarCampanhas(
  b: (Carimbo & { campanhas: CampanhaB[] }) | null,
  p: Periodo,
  ctx: Contexto,
): { semCusto: string | null; linhas: LinhaCampanha[] } {
  const semCusto = motivoSemCusto(b, p, ctx);
  if (semCusto || !b) return { semCusto, linhas: [] };
  return {
    semCusto: null,
    linhas: b.campanhas
      .map((c) => ({ ...c, frequencia: div(c.impr, c.alcance), cpm: c.impr > 0 ? (c.gasto / c.impr) * 1000 : null }))
      .sort((x, y) => y.gasto - x.gasto || x.nome.localeCompare(y.nome)),
  };
}

// ── ordenação do ranking ─────────────────────────────────────────────────────

export const ORDENS = { inv: "desc", cpl: "asc", custoQual: "asc", cac: "asc", roas: "desc" } as const;
export type Ordem = keyof typeof ORDENS;

/** Ordena pela métrica pedida; `null` sempre no fim. Ordem desconhecida = investimento. */
export function ordenar(ranking: Linha[], ordem: string | undefined): Linha[] {
  const k: Ordem = ordem && Object.hasOwn(ORDENS, ordem) ? (ordem as Ordem) : "inv";
  const sinal = ORDENS[k] === "desc" ? -1 : 1;
  return [...ranking].sort((a, b) => {
    const x = a[k];
    const y = b[k];
    if (x === null && y === null) return a.anuncio.localeCompare(b.anuncio);
    if (x === null) return 1;
    if (y === null) return -1;
    return (x - y) * sinal || a.anuncio.localeCompare(b.anuncio);
  });
}

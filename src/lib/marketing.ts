import "server-only";
import { unstable_cache } from "next/cache";
import { supabaseAdmin } from "./supabase";
import { CACHE_S, COL, SOURCE, type Period } from "./data";
import { getVendasRows, VALOR_MIN } from "./vendas-tabela";
import { getLigacoes } from "./lead-da-venda";
import { emReais } from "./milhar";
import { lerCampanhasB, lerGastoA, type EnvelopeA } from "./zernio";
import {
  agregarLeads,
  DIAS_GASTO,
  FONTE_META,
  montarCampanhas,
  montarMarketing,
  type Contexto,
  type Gasto,
  type LeadTupla,
  type LinhaLead,
  type VendaAtrib,
} from "./marketing-calc";

// Página Marketing: composição. Cada leitura tem o seu cache e a junção acontece AQUI, fora de
// todos (cache dentro de cache faz o de dentro ser ignorado, unstable-cache.js:131-143). Erro da
// Zernio lança dentro da função cacheada (não grava) e vira `null` aqui fora.
//
// A e B: chave com o bloco de 3 h, `revalidate` 900 (SWR). Valor velho servido por falha de
// renovação é barrado por `geradoEm` > 3 h em motivoSemCusto (ADR 0001).

const PAGE = 1000;
const BLOCO_MS = 3 * 3600_000;
const REVALIDATE_ZERNIO = 900;

const hojeSP = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const bloco3h = () => String(Math.floor(Date.now() / BLOCO_MS));
const somaDias = (dia: string, d: number) => {
  const [y, m, dd] = dia.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, dd + d)).toISOString().slice(0, 10);
};
const cobre = (p: Period, hoje: string) => !!p.fromDate && p.fromDate >= somaDias(hoje, -(DIAS_GASTO - 1));

const getGastoA = (hoje: string) =>
  unstable_cache(() => lerGastoA(hoje), ["zernio-a-v1", hoje, bloco3h()], { revalidate: REVALIDATE_ZERNIO })();

const getCampanhasB = (de: string, ate: string) =>
  unstable_cache(() => lerCampanhasB(de, ate), ["zernio-b-v1", de, ate, bloco3h()], { revalidate: REVALIDATE_ZERNIO })();

async function lerLeadsMeta(p: Period): Promise<{ geradoEm: string; tuplas: LeadTupla[] }> {
  const linhas: LinhaLead[] = [];
  for (let page = 0; ; page++) {
    let q = supabaseAdmin
      .from(SOURCE)
      .select(`utm_source, utm_campaign, utm_medium, utm_content, score_novo, ${COL.status}, ${COL.submittedAt}`)
      .eq("utm_source", FONTE_META);
    if (p.from) q = q.gte(COL.submittedAt, p.from);
    if (p.to) q = q.lt(COL.submittedAt, p.to);
    const { data, error } = await q
      .order(COL.formId, { ascending: true })
      .order(COL.id, { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as unknown as LinhaLead[];
    linhas.push(...batch);
    if (batch.length < PAGE) break;
  }
  return { geradoEm: new Date().toISOString(), tuplas: agregarLeads(linhas) };
}

const getLeadsMeta = (p: Period) =>
  unstable_cache(() => lerLeadsMeta(p), ["mkt-leads-v1", p.fromDate ?? "", p.toDate ?? ""], { revalidate: CACHE_S })();

function expandir(env: EnvelopeA): Gasto {
  return {
    linhas: env.dias.map(([i, dia, gasto, impr, cliques]) => {
      const [c, s, a, lead] = env.tuplas[i];
      return { c, s, a, lead, dia, gasto, impr, cliques };
    }),
    syncedAt: env.syncedAt,
    geradoEm: env.geradoEm,
    completo: env.completo,
  };
}

const contexto = (): Contexto => ({ hoje: hojeSP(), agora: new Date().toISOString() });

/** Faixa, ranking, conciliação e saúde. */
export async function getMarketing(p: Period) {
  const ctx = contexto();
  const [env, leads, vrows, lig] = await Promise.all([
    cobre(p, ctx.hoje)
      ? getGastoA(ctx.hoje).catch((e) => {
          console.error("[marketing] Zernio A:", e instanceof Error ? e.message : e);
          return null;
        })
      : null, // fora da cobertura a A nem é chamada; motivoSemCusto dá o motivo da janela
    getLeadsMeta(p),
    getVendasRows(p),
    getLigacoes(),
  ]);

  // D8: vendas da janela com valor; a origem é a mesma ligação da tela Vendas
  const vistas = new Set(lig.ids);
  const porVenda = new Map(lig.entradas);
  const vendas: VendaAtrib[] = [];
  let pendentes = 0;
  for (const r of vrows.rows) {
    const fat = emReais(r.faturamento);
    if (fat < VALOR_MIN) continue;
    if (!vistas.has(r.id)) {
      pendentes++; // venda mais nova que a ligação: fora do CAC/ROAS, avisada na página
      continue;
    }
    const l = porVenda.get(r.id);
    vendas.push({ tupla: l && l.utmSource === FONTE_META ? { c: l.utmCampaign, s: l.utmMedium, a: l.utmContent } : null, fat });
  }

  const m = montarMarketing(env ? expandir(env) : null, leads.tuplas, vendas, p, ctx);
  const maisVelho = [vrows.geradoEm, lig.geradoEm].sort()[0];
  return {
    ...m,
    pendentes,
    gastoGeradoEm: env?.geradoEm ?? null,
    leadsGeradoEm: leads.geradoEm,
    vendasGeradoEm: maisVelho,
  };
}

/** Bloco de campanhas (chamada B): mesma régua de frescor e cobertura do custo. */
export async function getCampanhas(p: Period) {
  const ctx = contexto();
  const b =
    cobre(p, ctx.hoje) && p.fromDate
      ? await getCampanhasB(p.fromDate, p.toDate ?? ctx.hoje).catch((e) => {
          console.error("[marketing] Zernio B:", e instanceof Error ? e.message : e);
          return null;
        })
      : null;
  return { ...montarCampanhas(b, p, ctx), geradoEm: b?.geradoEm ?? null, syncedAt: b?.syncedAt ?? null };
}

/** Para o warm: só a leitura de leads (a Zernio fica de fora do warm). */
export const aquecerLeadsMeta = (p: Period) => getLeadsMeta(p);

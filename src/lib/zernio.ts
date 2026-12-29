import "server-only";
import type { CampanhaB } from "./marketing-calc";

// Adaptador da Zernio (gasto do Meta Ads). Só leitura: `GET /v1/ads/tree`. Quem cacheia é
// marketing.ts; aqui o fetch é `no-store` e todo erro LANÇA (a função cacheada não grava erro).
//
// A Zernio relê a conta ~1×/h e devolve `syncedAt`; 202 = histórico ainda importando (`completo`
// false). UTMs do Meta carregam NOMES: campanha = `utm_campaign`, conjunto = `utm_medium`, anúncio =
// `utm_content` (docs/design/system-design-zernio.md).

const BASE = "https://api.zernio.com";
/** Conexão Business Meta na Zernio: identificador, não segredo. */
const ACCOUNT_ID = "6b32636d488fbda17d7f0870";
const LIMIT = 100;
const TIMEOUT_MS = 25_000; // no total da paginação
const AVISO_BYTES = 1_500_000; // Data Cache do Next não grava acima de 2 MB
const OBJETIVO_LEAD = "OUTCOME_LEADS";

/** Base da API. `ZERNIO_BASE_URL` só fora da Vercel (testes locais com a Zernio falsa; em preview a
 *  key iria para o host da env) e só https ou localhost. */
function base(): string {
  const alt = process.env.ZERNIO_BASE_URL;
  if (!alt || process.env.VERCEL_ENV) return BASE;
  let u: URL;
  try {
    u = new URL(alt);
  } catch {
    throw new Error("Zernio: ZERNIO_BASE_URL inválida");
  }
  if (u.protocol === "https:" || u.hostname === "127.0.0.1" || u.hostname === "localhost") return u.origin;
  return BASE;
}

type Metricas = { spend?: number; impressions?: number; reach?: number; inlineLinkClicks?: number };
type Dia = Metricas & { date: string };
type Arvore = {
  syncedAt?: string;
  pagination?: { pages?: number };
  campaigns?: {
    campaignName?: string;
    platformObjective?: string;
    metrics?: Metricas;
    adSets?: { adSetName?: string; ads?: { name?: string; daily?: Dia[] }[] }[];
  }[];
};

/** Lê todas as páginas da árvore. Página seguinte = `page=n` sobre a base fixa, nunca URL vinda da API. */
async function lerArvore(params: Record<string, string>): Promise<{ paginas: Arvore[]; completo: boolean }> {
  const key = process.env.ZERNIO_API_KEY;
  if (!key) throw new Error("Zernio: falta ZERNIO_API_KEY");
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const paginas: Arvore[] = [];
    let completo = true;
    for (let page = 1; ; page++) {
      const q = new URLSearchParams({ accountId: ACCOUNT_ID, hasDelivery: "true", limit: String(LIMIT), ...params, page: String(page) });
      const res = await fetch(`${base()}/v1/ads/tree?${q}`, {
        headers: { Authorization: `Bearer ${key}` },
        cache: "no-store",
        signal: ctl.signal,
      });
      if (res.status === 202) completo = false;
      else if (!res.ok) throw new Error(`Zernio: HTTP ${res.status}`); // sem header nem corpo na mensagem
      // 202 pode vir sem corpo útil: conta como página vazia, não como Zernio fora
      const corpo = (res.status === 202 ? await res.json().catch(() => ({})) : await res.json()) as Arvore;
      paginas.push(corpo);
      if (page >= (corpo.pagination?.pages ?? 1)) break;
    }
    return { paginas, completo };
  } catch (e) {
    if (ctl.signal.aborted) throw new Error(`Zernio: mais de ${TIMEOUT_MS / 1000} s`);
    throw e;
  } finally {
    clearTimeout(t);
  }
}

const n = (v: number | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const s = (v: string | undefined) => (v ?? "").trim();
const hojeMenos = (hoje: string, d: number) => {
  const [y, m, dd] = hoje.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, dd - d)).toISOString().slice(0, 10);
};

/** Envelope compacto da chamada A (364 KB contra 1,5 MB por linha, captura de 29/12). */
export type EnvelopeA = {
  /** [campanha, conjunto, anúncio, é campanha de lead] */
  tuplas: [string, string, string, boolean][];
  /** [índice em `tuplas`, dia, gasto, impressões, cliques no link] */
  dias: [number, string, number, number, number][];
  syncedAt: string;
  geradoEm: string;
  completo: boolean;
};

/** Chamada A: gasto diário por anúncio dos últimos 90 dias (hoje incluído). */
export async function lerGastoA(hoje: string): Promise<EnvelopeA> {
  const { paginas, completo } = await lerArvore({
    fromDate: hojeMenos(hoje, 89),
    toDate: hoje,
    depth: "ad",
    timeIncrement: "1",
    dailyLevel: "ad",
  });
  const idx = new Map<string, number>();
  const env: EnvelopeA = { tuplas: [], dias: [], syncedAt: paginas[0]?.syncedAt ?? "", geradoEm: new Date().toISOString(), completo };
  for (const pg of paginas) {
    for (const c of pg.campaigns ?? []) {
      const lead = c.platformObjective === OBJETIVO_LEAD;
      for (const st of c.adSets ?? []) {
        for (const ad of st.ads ?? []) {
          const t: [string, string, string, boolean] = [s(c.campaignName), s(st.adSetName), s(ad.name), lead];
          const k = JSON.stringify(t);
          let i = idx.get(k);
          if (i === undefined) idx.set(k, (i = env.tuplas.push(t) - 1));
          for (const d of ad.daily ?? []) env.dias.push([i, d.date, n(d.spend), n(d.impressions), n(d.inlineLinkClicks)]);
        }
      }
    }
  }
  const bytes = JSON.stringify(env).length;
  if (bytes > AVISO_BYTES) console.warn(`[zernio] envelope A com ${bytes} bytes (limite do Data Cache: 2 MB)`);
  return env;
}

/** Chamada B: totais por campanha na janela (alcance deduplicado só existe por janela). */
export async function lerCampanhasB(de: string, ate: string): Promise<{ campanhas: CampanhaB[]; syncedAt: string; geradoEm: string; completo: boolean }> {
  const { paginas, completo } = await lerArvore({ fromDate: de, toDate: ate, depth: "campaign" });
  return {
    campanhas: paginas.flatMap((pg) =>
      (pg.campaigns ?? []).map((c) => ({
        nome: s(c.campaignName),
        objetivo: s(c.platformObjective),
        gasto: n(c.metrics?.spend),
        impr: n(c.metrics?.impressions),
        alcance: n(c.metrics?.reach),
        cliques: n(c.metrics?.inlineLinkClicks),
      })),
    ),
    syncedAt: paginas[0]?.syncedAt ?? "",
    geradoEm: new Date().toISOString(),
    completo,
  };
}

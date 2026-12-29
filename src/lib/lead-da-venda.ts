import "server-only";
import { unstable_cache } from "next/cache";
import { supabaseAdmin } from "./supabase";
import { CACHE_S, COL, SOURCE, rotuloForm } from "./data";
import { lerContatosDasVendas } from "./vendas-tabela";
import { chaveEmail, chaveFone, indexar, primeiroContato, respostasDaVenda, ultimoToque } from "./atribuicao";

// Venda → lead, para TODAS as vendas, numa varredura só de `leads_consolidados` (o `whatsapp` vem
// com máscara, então casar pelo telefone não cabe num `.in()`). Regra em atribuicao.ts e ADR 0002.
//
// O valor cacheado leva só a venda já resolvida (id → form, UTMs, score), sem e-mail nem telefone.
// Fica em array porque o Data Cache grava `Map` como `{}`.
//
// Não chamar `getLigacoes` de dentro de outro `unstable_cache`: o de dentro é ignorado e a varredura
// roda uma vez por chave de fora (unstable-cache.js:131-143).

const PAGE = 1000; // PostgREST corta em 1000 linhas/request

export type LeadDaVenda = {
  form: string;
  utmSource: string;
  /** UTMs com trim, "" quando vazio: a tupla (campanha, conjunto, anúncio) da Marketing. */
  utmCampaign: string;
  utmMedium: string;
  utmContent: string;
  score: number | null;
  scoreNovo: number | null;
  /** submitted_at da resposta mais antiga até o fim do dia da compra — início do ciclo. */
  primeiroContato: string;
};

export type Ligacoes = {
  geradoEm: string;
  /** Todas as vendas vistas na varredura. Id fora daqui = venda nova, "ligação pendente". */
  ids: number[];
  /** Só as vendas que acharam lead. */
  entradas: [number, LeadDaVenda][];
};

type Resp = {
  email: string;
  fone: string;
  submittedAt: string;
  form_id: string | null;
  form_name: string | null;
  utm_source: string | null;
  utm_campaign: string | null;
  utm_medium: string | null;
  utm_content: string | null;
  score: number | null;
  score_novo: number | null;
};

const COLS = `${COL.formId}, ${COL.id}, ${COL.formName}, email, whatsapp, utm_source, utm_campaign, utm_medium, utm_content, score, score_novo, ${COL.submittedAt}`;

async function lerLigacoes(): Promise<Ligacoes> {
  console.info("[ligacoes] varredura de leads_consolidados");
  const vendas = await lerContatosDasVendas();
  const emails = new Set(vendas.map((v) => chaveEmail(v.email)).filter(Boolean));
  const fones = new Set(vendas.map((v) => chaveFone(v.telefone)).filter(Boolean));

  // guarda só as respostas que casam com alguma venda
  const casam: Resp[] = [];
  for (let page = 0; ; page++) {
    const { data, error } = await supabaseAdmin
      .from(SOURCE)
      .select(COLS)
      .order(COL.formId, { ascending: true })
      .order(COL.id, { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as unknown as (Omit<Resp, "email" | "fone" | "submittedAt"> & {
      email: string | null;
      whatsapp: string | null;
      submitted_at: string;
    })[];
    for (const r of batch) {
      const email = chaveEmail(r.email);
      const fone = chaveFone(r.whatsapp);
      if (!emails.has(email) && !fones.has(fone)) continue;
      casam.push({ ...r, email, fone, submittedAt: r.submitted_at });
    }
    if (batch.length < PAGE) break;
  }

  const idx = indexar(casam);
  const entradas: [number, LeadDaVenda][] = [];
  for (const v of vendas) {
    const cand = respostasDaVenda(idx, v.email, v.telefone);
    const ult = ultimoToque(cand, v.data_compra);
    if (!ult) continue;
    const prim = primeiroContato(cand, v.data_compra) ?? ult; // ult existe ⇒ prim existe
    entradas.push([
      v.id,
      {
        form: rotuloForm(ult.form_id, ult.form_name),
        utmSource: (ult.utm_source ?? "").trim() || "(não informado)",
        utmCampaign: (ult.utm_campaign ?? "").trim(),
        utmMedium: (ult.utm_medium ?? "").trim(),
        utmContent: (ult.utm_content ?? "").trim(),
        score: typeof ult.score === "number" ? ult.score : null,
        scoreNovo: typeof ult.score_novo === "number" ? ult.score_novo : null,
        primeiroContato: prim.submittedAt,
      },
    ]);
  }

  return { geradoEm: new Date().toISOString(), ids: vendas.map((v) => v.id), entradas };
}

/** Cache único (não por janela) de CACHE_S. */
export const getLigacoes = unstable_cache(lerLigacoes, ["ligacoes-v1"], { revalidate: CACHE_S });

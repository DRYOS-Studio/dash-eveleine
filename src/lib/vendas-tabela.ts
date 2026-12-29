import "server-only";
import { unstable_cache } from "next/cache";
import { supabaseAdmin } from "./supabase";
import { CACHE_S, type Period } from "./data";

// Dono de `vendas_versalhes` (espelho do board de vendas, com dados desde 27/10/2026). A tabela
// tem PII (documento, endereço, nascimento, comprovantes) e nada disso é selecionado aqui.
// E-mail e telefone só saem por `lerContatosDasVendas`, que não tem cache: ligar a venda ao lead
// acontece dentro de `getLigacoes` (lead-da-venda.ts), e o valor cacheado de lá não leva contato.
//
// RLS ligado e sem policy para anon: só a service_role lê. Com chave anon a resposta é 200 com
// lista vazia, sem erro — daí `naTabela`.

const TABELA = "vendas_versalhes";
const PAGE = 1000;

/**
 * Abaixo disto, depois de `emReais` (milhar.ts), a venda não tem valor de contrato utilizável
 * (na prática: campo vazio ou zero no board). Conta como venda, mas fica fora de receita,
 * ticket e rankings. Decisão do Rafael.
 */
export const VALOR_MIN = 100;

const COLS = [
  "id",
  "data_compra",
  "faturamento",
  "caixa",
  "produto",
  "forma_pagamento",
  "funil",
  "closer",
  "agendado_por",
  "contrato_assinado",
  "pais",
].join(", ");

export type Row = {
  id: number;
  data_compra: string | null;
  faturamento: number | string | null;
  caixa: number | string | null;
  produto: string | null;
  forma_pagamento: string | null;
  funil: string | null;
  closer: string | null;
  agendado_por: string | null;
  contrato_assinado: string | null;
  pais: string | null;
};

export type VendasRows = {
  /** ISO-UTC da leitura (vem dentro do cache). */
  geradoEm: string;
  rows: Row[];
  /** Linhas na tabela inteira (não só na janela): 0 = chave sem acesso ou tabela vazia. */
  naTabela: number;
};

async function lerJanela(p: Period): Promise<Row[]> {
  const out: Row[] = [];
  for (let page = 0; ; page++) {
    let q = supabaseAdmin.from(TABELA).select(COLS);
    if (p.fromDate) q = q.gte("data_compra", p.fromDate);
    if (p.toDate) q = q.lte("data_compra", p.toDate);
    const { data, error } = await q
      .order("id", { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as unknown as Row[];
    out.push(...batch);
    if (batch.length < PAGE) break;
  }
  return out;
}

async function totalNaTabela(): Promise<number> {
  const { count, error } = await supabaseAdmin
    .from(TABELA)
    .select("id", { count: "exact", head: true });
  if (error) throw new Error(error.message);
  return count ?? 0;
}

async function lerVendasRows(p: Period): Promise<VendasRows> {
  const [rows, naTabela] = await Promise.all([lerJanela(p), totalNaTabela()]);
  return { geradoEm: new Date().toISOString(), rows, naTabela };
}

/** Vendas da janela, sem contato. Cache de CACHE_S por janela de datas. */
export const getVendasRows = (p: Period): Promise<VendasRows> =>
  unstable_cache(() => lerVendasRows(p), ["vendas-rows-v1", p.fromDate ?? "", p.toDate ?? ""], {
    revalidate: CACHE_S,
  })();

export type ContatoVenda = { id: number; data_compra: string | null; email: string | null; telefone: string | null };

/** Todas as vendas com contato. SEM cache de propósito: só `getLigacoes` chama, e resolve lá dentro. */
export async function lerContatosDasVendas(): Promise<ContatoVenda[]> {
  const out: ContatoVenda[] = [];
  for (let page = 0; ; page++) {
    const { data, error } = await supabaseAdmin
      .from(TABELA)
      .select("id, data_compra, email, telefone")
      .order("id", { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as unknown as ContatoVenda[];
    out.push(...batch);
    if (batch.length < PAGE) break;
  }
  return out;
}

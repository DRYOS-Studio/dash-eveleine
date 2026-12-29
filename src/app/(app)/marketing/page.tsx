import Link from "next/link";
import { Suspense } from "react";
import { RANGE_KEYS, RANGE_LABEL, resolvePeriod } from "@/lib/data";
import { getCampanhas, getMarketing } from "@/lib/marketing";
import { AMOSTRA_LEADS, AMOSTRA_VENDAS, CORTE_SCORE, CORTE_VENDAS, ORDENS, SAUDE_MIN, ordenar, type Linha, type Marca } from "@/lib/marketing-calc";
import { Atualizado, Card, FiltroPeriodo, Tile, brl, fmtDate, nf, pf } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Marketing · Versalhes" };

type SP = { range?: string; from?: string; to?: string; ordem?: string };

const TZ_SP_MS = 3 * 3600_000;
const hora = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t - TZ_SP_MS).toISOString().slice(11, 16) : "—";
};
const DESDE_SCORE = fmtDate(CORTE_SCORE).slice(0, 5);
const DESDE_VENDAS = fmtDate(CORTE_VENDAS).slice(0, 5);
const din = (v: number | null) => (v === null ? "—" : brl(v));
const pct = (v: number | null) => (v === null ? "—" : pf(v * 100));
const vezes = (v: number | null) =>
  v === null ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}x`;
const num = (v: number | null) => (v === null ? "—" : nf(v));

function MarcaTxt({ m }: { m?: Marca }) {
  if (!m) return null;
  const bom = m === "verde";
  return (
    <span className={`ml-1 text-[10px] ${bom ? "text-[var(--color-positive)]" : "text-[var(--color-negative)]"}`}>
      <span aria-hidden>{bom ? "▲" : "▼"}</span>
      <span className="sr-only">{bom ? " melhor que a média" : " pior que a média"}</span>
    </span>
  );
}

/** AC6: diz qual amostra faltou nas métricas que têm valor e ficaram sem ▲/▼. */
function Amostra({ l }: { l: Linha }) {
  const falta = [
    l.cpl !== null && l.amostraPequena && `CPL (< ${AMOSTRA_LEADS} leads)`,
    (l.pctQual !== null || l.custoQual !== null) && l.poucosCorte && `qualificados (< ${AMOSTRA_LEADS} leads desde ${DESDE_SCORE})`,
    (l.cac !== null || l.roas !== null) && l.poucasVendas && `CAC/ROAS (< ${AMOSTRA_VENDAS} vendas)`,
  ].filter(Boolean);
  if (!falta.length) return null;
  return <span className="block text-[11px] text-[var(--color-muted-2)]">amostra pequena: {falta.join(" · ")}</span>;
}

function Aviso({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="rounded-lg border border-[var(--color-accent)] px-4 py-2 text-sm">
      {children}
    </p>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const period = resolvePeriod(sp);
  const filtro = `${sp.range}|${sp.from}|${sp.to}`;
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div>
          <h1 className="text-2xl">Marketing</h1>
          <p className="text-sm text-[var(--color-muted)]">
            Anúncios do Meta: quanto custou, quantos leads qualificados trouxe e quanto vendeu.
          </p>
        </div>
        <FiltroPeriodo
          action="/marketing"
          keys={RANGE_KEYS}
          labels={RANGE_LABEL}
          activeKey={period.key}
          fromDate={period.fromDate}
          toDate={period.toDate}
        />
      </header>

      <Suspense key={filtro} fallback={<EsqueletoPainel />}>
        <Painel sp={sp} />
      </Suspense>
      <Suspense
        key={filtro}
        fallback={
          <div className="rounded-xl border bg-[var(--color-surface)] p-5 text-sm text-[var(--color-muted)] motion-safe:animate-pulse" aria-busy="true" role="status">
            Carregando campanhas…
          </div>
        }
      >
        <Campanhas sp={sp} />
      </Suspense>
    </div>
  );
}

function EsqueletoPainel() {
  const b = "rounded-xl border bg-[var(--color-surface)] motion-safe:animate-pulse";
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <p role="status" className="text-sm text-[var(--color-muted)]">Carregando gasto da Zernio…</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className={`${b} h-24`} />
        ))}
      </div>
      <div className={`${b} h-96`} />
    </div>
  );
}

const ORDENAVEIS: { k: string; rotulo: string }[] = [
  { k: "inv", rotulo: "Investimento" },
  { k: "cpl", rotulo: "CPL" },
  { k: "custoQual", rotulo: "Custo por qualificado" },
  { k: "cac", rotulo: "CAC" },
  { k: "roas", rotulo: "ROAS" },
];

function linkOrdem(sp: SP, k: string) {
  const q = new URLSearchParams();
  if (sp.range) q.set("range", sp.range);
  if (sp.from) q.set("from", sp.from);
  if (sp.to) q.set("to", sp.to);
  q.set("ordem", k);
  return `/marketing?${q}`;
}

async function Painel({ sp }: { sp: SP }) {
  const period = resolvePeriod(sp);
  const m = await getMarketing(period);
  const f = m.faixa;
  // só ordena pelo que está à vista: sem custo, por leads; custo por resultado oculto, só investimento
  const ordenaveis = m.semCusto ? [] : m.semPorResultado ? ["inv"] : ORDENAVEIS.map((o) => o.k);
  const ordem = ordenaveis.includes(sp.ordem ?? "") ? sp.ordem! : ordenaveis.length ? "inv" : null;
  const ranking = ordem
    ? ordenar(m.ranking, ordem)
    : [...m.ranking].sort((a, b) => b.leads - a.leads || a.anuncio.localeCompare(b.anuncio));

  const th = (k: string, rotulo: string) => {
    if (!ordenaveis.includes(k)) return <th key={k} className="px-2 py-1.5 text-right font-semibold">{rotulo}</th>;
    const ativo = ordem === k;
    const desc = ORDENS[k as keyof typeof ORDENS] === "desc";
    return (
      <th key={k} className="px-2 py-1.5 text-right font-semibold" aria-sort={ativo ? (desc ? "descending" : "ascending") : undefined}>
        <Link
          href={linkOrdem(sp, k)}
          className={`underline decoration-dotted underline-offset-2 ${ativo ? "text-[var(--color-text)] decoration-solid" : "hover:text-[var(--color-text)]"}`}
        >
          {rotulo}
          {ativo && <span aria-hidden>{desc ? " ↓" : " ↑"}</span>}
        </Link>
      </th>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      {m.semCusto && <Aviso>Custo indisponível: {m.semCusto}. Leads, qualificados e vendas por anúncio continuam abaixo.</Aviso>}
      {!m.semCusto && m.semPorResultado && (
        <Aviso>Custos por resultado ocultos: {m.semPorResultado}. Investimento e contagens aparecem; CPL, CAC e ROAS não.</Aviso>
      )}
      {m.pendentes > 0 && (
        <Aviso>{nf(m.pendentes)} vendas novas ainda sem ligação ao lead: ficam fora do CAC e do ROAS até a próxima atualização.</Aviso>
      )}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Resumo do período">
        <Tile label="Investimento" valor={din(f.invTotal)}>
          {f.invTotal !== null && f.invLead !== null && (
            <span className="text-xs text-[var(--color-muted)]">
              {brl(f.invLead)} em campanhas de lead · {brl(f.invTotal - f.invLead)} em outras
            </span>
          )}
        </Tile>
        <Tile label="Leads do Meta" valor={nf(f.leads)}>
          <span className="text-xs text-[var(--color-muted)]">
            {f.pctQual === null ? "qualificados: —" : `${pct(f.pctQual)} qualificados (score novo 10 ou 3)`}
          </span>
        </Tile>
        <Tile label="CPL" valor={din(f.cpl)}>
          <span className="text-xs text-[var(--color-muted)]">investimento em campanhas de lead ÷ leads</span>
        </Tile>
        <Tile label="Custo por qualificado" valor={din(f.custoQual)}>
          <span className="text-xs text-[var(--color-muted)]">{nf(f.qual)} qualificados desde {DESDE_SCORE}</span>
        </Tile>
        <Tile label="CAC" valor={din(f.cac)}>
          <span className="text-xs text-[var(--color-muted)]">{nf(f.vendas)} vendas de leads do Meta</span>
        </Tile>
        <Tile label="ROAS" valor={vezes(f.roas)}>
          <span className="text-xs text-[var(--color-muted)]">{brl(f.faturamento)} faturados</span>
        </Tile>
      </section>

      <Card
        title="Anúncios"
        sub={`Por nome do anúncio. ▲/▼ = melhor/pior que a média dos outros anúncios (sem marca com amostra pequena: < ${AMOSTRA_LEADS} leads no CPL, < ${AMOSTRA_LEADS} leads desde ${DESDE_SCORE} nos qualificados, < ${AMOSTRA_VENDAS} vendas no CAC/ROAS). Qualificado = score novo 10 ou 3, medido desde ${DESDE_SCORE}; CAC e ROAS desde ${DESDE_VENDAS}. Alcance só por campanha (pessoas únicas não se somam entre anúncios).`}
      >
        {ranking.length === 0 ? (
          <p className="text-sm text-[var(--color-muted)]">Nenhum anúncio com gasto, lead ou venda no período.</p>
        ) : (
          // relative: o sr-only das marcas é absolute; sem ancestral posicionado ele escapa do
          // overflow e alarga a página no celular
          <div className="relative overflow-x-auto" role="region" aria-label="Tabela de anúncios" tabIndex={0}>
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-[var(--color-muted-2)]">
                  <th scope="col" className="py-1.5 pr-3 text-left font-semibold">Anúncio</th>
                  {th("inv", "Investimento")}
                  <th className="px-2 py-1.5 text-right font-semibold">Alcance</th>
                  <th className="px-2 py-1.5 text-right font-semibold">CTR</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Leads</th>
                  {th("cpl", "CPL")}
                  <th className="px-2 py-1.5 text-right font-semibold">% qualif.</th>
                  {th("custoQual", "Custo/qualif.")}
                  <th className="px-2 py-1.5 text-right font-semibold">Agend.</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Vendas</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Faturamento</th>
                  {th("cac", "CAC")}
                  {th("roas", "ROAS")}
                </tr>
              </thead>
              <tbody>
                {ranking.map((l: Linha) => (
                  <tr key={l.anuncio} className="border-t">
                    <th scope="row" className="max-w-[18rem] py-2 pr-3 text-left font-normal">
                      <span className="block truncate" title={l.anuncio}>
                        {l.anuncio || "(sem nome)"}
                      </span>
                      {l.semLead && <span className="block text-[11px] text-[var(--color-negative)]">gastou sem gerar lead</span>}
                      <Amostra l={l} />
                    </th>
                    <td className="px-2 py-2 text-right tabular-nums">{din(l.inv)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">—</td>
                    <td className="px-2 py-2 text-right tabular-nums">{pct(l.ctr)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{nf(l.leads)}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                      {din(l.cpl)}
                      <MarcaTxt m={l.marcas.cpl} />
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                      {pct(l.pctQual)}
                      <MarcaTxt m={l.marcas.pctQual} />
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                      {din(l.custoQual)}
                      <MarcaTxt m={l.marcas.custoQual} />
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{nf(l.agendou)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{nf(l.vendas)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{brl(l.faturamento)}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                      {din(l.cac)}
                      <MarcaTxt m={l.marcas.cac} />
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                      {vezes(l.roas)}
                      <MarcaTxt m={l.marcas.roas} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-3 flex flex-col gap-1 text-xs text-[var(--color-muted)]">
          {(m.fora.leads > 0 || m.fora.vendas > 0) && (
            <p>
              (fora do ranking): {nf(m.fora.leads)} leads e {nf(m.fora.vendas)} vendas ({brl(m.fora.faturamento)}) de
              anúncios que a Zernio não conhece como campanha de lead.
            </p>
          )}
          <p className={m.saude.aviso ? "text-[var(--color-negative)]" : ""}>
            Leads do Meta no ranking: {pct(m.saude.pct)}
            {m.saude.aviso ? ` — abaixo de ${pf(SAUDE_MIN * 100)}: nome de anúncio nas UTMs não bate com a Zernio` : ""}
          </p>
          {m.gastoGeradoEm && m.syncedAt && (
            <p>
              gasto de {hora(m.gastoGeradoEm)} · Zernio leu às {hora(m.syncedAt)}
            </p>
          )}
          <Atualizado geradoEm={m.leadsGeradoEm} rotulo="Leads lidos" />
          <Atualizado geradoEm={m.vendasGeradoEm} rotulo="Vendas lidas" />
        </div>
      </Card>
    </div>
  );
}

async function Campanhas({ sp }: { sp: SP }) {
  const c = await getCampanhas(resolvePeriod(sp));
  return (
    <Card title="Campanhas" sub="Todas as campanhas com entrega no período, de qualquer objetivo. Alcance é de pessoas únicas na janela.">
      {c.semCusto ? (
        <p className="text-sm text-[var(--color-muted)]">— {c.semCusto}</p>
      ) : c.linhas.length === 0 ? (
        <p className="text-sm text-[var(--color-muted)]">Nenhuma campanha com entrega no período.</p>
      ) : (
        <div className="overflow-x-auto" role="region" aria-label="Tabela de campanhas" tabIndex={0}>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-[var(--color-muted-2)]">
                <th scope="col" className="py-1.5 pr-3 text-left font-semibold">Campanha</th>
                <th className="px-2 py-1.5 text-left font-semibold">Objetivo</th>
                <th className="px-2 py-1.5 text-right font-semibold">Investimento</th>
                <th className="px-2 py-1.5 text-right font-semibold">Impressões</th>
                <th className="px-2 py-1.5 text-right font-semibold">Alcance</th>
                <th className="px-2 py-1.5 text-right font-semibold">Frequência</th>
                <th className="px-2 py-1.5 text-right font-semibold">CPM</th>
                <th className="py-1.5 pl-2 text-right font-semibold">Cliques no link</th>
              </tr>
            </thead>
            <tbody>
              {c.linhas.map((l, i) => (
                <tr key={`${l.nome}|${i}`} className="border-t">
                  <th scope="row" className="max-w-[18rem] truncate py-2 pr-3 text-left font-normal" title={l.nome}>
                    {l.nome}
                  </th>
                  <td className="px-2 py-2 text-[var(--color-muted)]">{l.objetivo}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{brl(l.gasto)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{nf(l.impr)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{nf(l.alcance)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">
                    {l.frequencia === null ? "—" : l.frequencia.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">{din(l.cpm)}</td>
                  <td className="py-2 pl-2 text-right tabular-nums">{num(l.cliques)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {c.geradoEm && c.syncedAt && (
        <p className="mt-3 text-xs text-[var(--color-muted)]">
          gasto de {hora(c.geradoEm)} · Zernio leu às {hora(c.syncedAt)}
        </p>
      )}
    </Card>
  );
}

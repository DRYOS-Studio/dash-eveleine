// Venda → lead. Uma regra só, usada pela tela Vendas e pela Marketing.
//
// A venda casa com as respostas de formulário do mesmo e-mail OU do mesmo telefone (decisão do
// Rafael, 2026-12-28). Entre elas vale a mais recente ATÉ o dia da compra: `data_compra` não tem
// hora, então o limite é 00:00 de São Paulo do dia seguinte. Resposta posterior (o comprador
// preencheu outro formulário depois) não muda a origem da venda.
//
// Sem import de propósito: roda direto no node, sem o bundler do Next.

/** Telefone com menos dígitos que isto não identifica ninguém (mesmo piso de `FONE_MIN` em data.ts). */
const FONE_MIN = 10;

/** Telefone que aparece com este número de e-mails diferentes ou mais é de equipe/teste, não de uma
 *  pessoa (em 29/12 a venda 1 casava pelo telefone com 20 e-mails distintos). */
export const FONE_COMPARTILHADO = 5;

/** Só dígitos, sem o +55 (12–13 dígitos começando em 55), comparados pelos 11 finais (DDD + número). */
export const chaveFone = (v: string | null | undefined): string => {
  let d = (v ?? "").replace(/\D/g, "");
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  return d.length >= FONE_MIN ? d.slice(-11) : "";
};

export const chaveEmail = (v: string | null | undefined): string => (v ?? "").trim().toLowerCase();

/** `YYYY-MM-DD` (dia SP) → instante (ms) de 00:00 SP do dia seguinte. SP = UTC−3, sem DST. */
export const limiteDoDia = (data: string): number => {
  const [y, m, d] = data.split("-").map(Number);
  return Date.UTC(y, m - 1, d + 1, 3);
};

/** A resposta mais recente com `submittedAt` antes do fim do dia da compra; null se nenhuma. */
export function ultimoToque<T extends { submittedAt: string }>(respostas: T[], dataCompra: string | null): T | null {
  if (!dataCompra) return null; // sem data não há limite possível (D10)
  const limite = limiteDoDia(dataCompra);
  let melhor: T | null = null;
  for (const r of respostas) {
    const t = Date.parse(r.submittedAt);
    if (!(t < limite)) continue;
    if (!melhor || t > Date.parse(melhor.submittedAt)) melhor = r;
  }
  return melhor;
}

/** A resposta mais antiga com `submittedAt` antes do fim do dia da compra (início do ciclo); null se nenhuma. */
export function primeiroContato<T extends { submittedAt: string }>(respostas: T[], dataCompra: string | null): T | null {
  if (!dataCompra) return null; // mesma regra do último toque (D10)
  const limite = limiteDoDia(dataCompra);
  let melhor: T | null = null;
  for (const r of respostas) {
    const t = Date.parse(r.submittedAt);
    if (!(t < limite)) continue;
    if (!melhor || t < Date.parse(melhor.submittedAt)) melhor = r;
  }
  return melhor;
}

/** Índices por e-mail e por telefone das respostas que podem ligar a uma venda. Telefone com
 *  `FONE_COMPARTILHADO` e-mails diferentes ou mais sai do índice. Recebe TODAS as respostas daquele
 *  telefone (lead-da-venda.ts guarda toda resposta que casa por telefone), senão a contagem mente. */
export function indexar<T extends { email: string; fone: string }>(respostas: T[]) {
  const porEmail = new Map<string, T[]>();
  const porFone = new Map<string, T[]>();
  for (const r of respostas) {
    const e = chaveEmail(r.email);
    const f = chaveFone(r.fone);
    if (e) porEmail.set(e, [...(porEmail.get(e) ?? []), r]);
    if (f) porFone.set(f, [...(porFone.get(f) ?? []), r]);
  }
  for (const [f, rs] of porFone) {
    if (new Set(rs.map((r) => chaveEmail(r.email)).filter(Boolean)).size >= FONE_COMPARTILHADO) porFone.delete(f);
  }
  return { porEmail, porFone };
}

/** Respostas que casam com a venda por e-mail ou telefone, sem repetir a mesma resposta. */
export function respostasDaVenda<T>(
  idx: { porEmail: Map<string, T[]>; porFone: Map<string, T[]> },
  email: string | null,
  fone: string | null,
): T[] {
  const e = chaveEmail(email);
  const f = chaveFone(fone);
  const out = new Set<T>(e ? (idx.porEmail.get(e) ?? []) : []);
  for (const r of f ? (idx.porFone.get(f) ?? []) : []) out.add(r);
  return [...out];
}

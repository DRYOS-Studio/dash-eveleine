/**
 * Valor entre 0 e este limite está digitado em milhares no board de vendas (`15` = R$ 15.000;
 * confirmado pelo Rafael em 2026-12-28). Vale para faturamento e caixa: em 2026-12-28, 114 de
 * 360 vendas tinham o faturamento nessa faixa e 48 delas também o caixa (ex.: "7 / 7, à vista").
 * Parcela em reais fica acima do limite (352,77) e não é tocada. Produto barato de verdade
 * (R$ 397) também, por isso o limite não sobe para 1000.
 */
export const MILHAR_ABAIXO_DE = 100;

export function emReais(v: number | string | null): number {
  const n = v === null || v === "" ? 0 : Number(v);
  return n > 0 && n < MILHAR_ABAIXO_DE ? n * 1000 : n;
}

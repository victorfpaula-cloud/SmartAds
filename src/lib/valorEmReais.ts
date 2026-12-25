/** Converte o que a pessoa digitou ("1.000", "1.234,56", "500", "500,5") em centavos. Aceita ponto como
 * separador de milhar e vírgula como decimal (formato brasileiro); devolve null se não for número. */
export function reaisDigitadosParaCentavos(texto: string): number | null {
  const limpo = texto.trim().replace(/[R$\s]/g, "");
  if (!limpo) return null;
  // Só dígitos, ponto e vírgula: "1e3" ou "0x10" não são valores em reais.
  if (!/^[\d.,]+$/.test(limpo)) return null;
  let normalizado: string;
  if (limpo.includes(",")) {
    normalizado = limpo.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(limpo)) {
    normalizado = limpo.replace(/\./g, ""); // "1.000" = mil, não 1
  } else {
    normalizado = limpo;
  }
  const n = Number(normalizado);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

const comCentavos = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const semCentavos = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

/** "R$ 10" ou "R$ 7,50": os centavos só aparecem quando existem. */
export function reaisCurto(centavos: number): string {
  return (centavos % 100 === 0 ? semCentavos : comCentavos).format(centavos / 100);
}

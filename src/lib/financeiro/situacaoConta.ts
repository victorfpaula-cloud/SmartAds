export type TomSituacao = "ok" | "atencao" | "critico" | "neutro";

export interface SituacaoLegivel {
  texto: string;
  detalhe: string | null;
  tom: TomSituacao;
}

const MOTIVOS_DESATIVACAO: Record<number, string> = {
  1: "política de anúncios",
  2: "revisão de propriedade intelectual",
  3: "pagamento em atraso",
  4: "conta de teste/cliente desativada",
  5: "revisão de integridade da conta",
  6: "fim do ciclo de cobrança",
  7: "atividade incomum",
  8: "conta desativada pela Meta",
};

/** account_status da Meta traduzido pra uma linha que a pessoa entende — e se pede ação. */
export function descreverSituacaoConta(status: number | null, motivo: number | null): SituacaoLegivel {
  switch (status) {
    case null:
      return { texto: "Situação desconhecida", detalhe: null, tom: "neutro" };
    case 1:
      return { texto: "Ativa", detalhe: null, tom: "ok" };
    case 2:
      return {
        texto: "Desativada",
        detalhe: motivo && MOTIVOS_DESATIVACAO[motivo] ? `Motivo: ${MOTIVOS_DESATIVACAO[motivo]}` : null,
        tom: "critico",
      };
    case 3:
      return { texto: "Pagamento pendente", detalhe: "A Meta bloqueou os anúncios até regularizar o pagamento.", tom: "critico" };
    case 7:
      return { texto: "Em análise de risco", detalhe: "A Meta está revisando a conta; anúncios podem ficar parados.", tom: "atencao" };
    case 8:
      return { texto: "Acerto pendente", detalhe: "Há uma cobrança aguardando confirmação.", tom: "atencao" };
    case 9:
      return { texto: "Período de carência", detalhe: "Pagamento atrasado, ainda dentro do prazo da Meta.", tom: "atencao" };
    case 100:
    case 101:
      return { texto: "Em encerramento", detalhe: null, tom: "critico" };
    case 201:
      return { texto: "Encerrada", detalhe: null, tom: "critico" };
    default:
      return { texto: `Status ${status}`, detalhe: null, tom: "atencao" };
  }
}

/** Com menos de R$ 1 a Meta para de entregar, mesmo sobrando centavos. */
export const SALDO_MINIMO_CENTAVOS = 100;
/** Saldo no fim: R$ 20 ou menos. */
export const SALDO_BAIXO_CENTAVOS = 2000;
/** Média de centavos por dia é conta praticamente parada, não "estava gastando". */
export const GASTANDO_CENTAVOS = 100;

/** Conta pré-paga (Pix/boleto, "Fundos") sem dinheiro: a Meta continua devolvendo as campanhas como
 * ACTIVE, mas nenhuma entrega acontece, então elas NÃO estão no ar. Regra única: Início, unidade,
 * campanhas, boost, alertas e agentes perguntam aqui. Só vale com saldo conhecido (cache do Financeiro)
 * e conta que não é de cartão. */
export function contaSemSaldo(saldoCentavos: number | null | undefined, prePaga: boolean | null | undefined): boolean {
  return typeof saldoCentavos === "number" && saldoCentavos < SALDO_MINIMO_CENTAVOS && prePaga !== false;
}

/** Ainda roda, mas já está no fim (e a conta está gastando). */
export function saldoNoFim(
  saldoCentavos: number | null | undefined,
  prePaga: boolean | null | undefined,
  mediaDiariaCentavos: number | null | undefined
): boolean {
  return (
    typeof saldoCentavos === "number" &&
    prePaga !== false &&
    saldoCentavos >= SALDO_MINIMO_CENTAVOS &&
    saldoCentavos <= SALDO_BAIXO_CENTAVOS &&
    (mediaDiariaCentavos ?? 0) >= GASTANDO_CENTAVOS
  );
}

/** Conta no cartão não tem saldo que acaba: a Meta cobra depois (a não ser que haja crédito guardado nela). */
export function cobradaDepois(saldoCentavos: number | null | undefined, prePaga: boolean | null | undefined): boolean {
  return prePaga === false && (saldoCentavos ?? 0) < SALDO_MINIMO_CENTAVOS;
}

const formatoReal = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** O saldo como aparece nas telas. */
export function textoDoSaldo(saldoCentavos: number | null | undefined, prePaga: boolean | null | undefined): string {
  if (cobradaDepois(saldoCentavos, prePaga)) return "Cartão";
  return typeof saldoCentavos === "number" ? formatoReal.format(Math.max(saldoCentavos, 0) / 100) : "—";
}

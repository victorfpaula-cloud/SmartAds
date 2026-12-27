import type { AcaoInsight } from "@/lib/meta/api";

/** As mensagens e os cliques que um anúncio trouxe, como a Meta conta.
 *
 * "Mensagem" é a CONVERSA que começou pelo anúncio, no WhatsApp, no Direct ou no Messenger. Quantas mensagens
 * foram trocadas dentro dela a Meta não informa. */
export const O_QUE_E_MENSAGEM = "Mensagem é cada conversa que começou pelo anúncio, no WhatsApp, Direct ou Messenger.";

interface Linha {
  inline_link_clicks?: string;
  actions?: AcaoInsight[];
}

function acao(l: Linha | undefined, tipo: string): number {
  return (l?.actions ?? []).reduce((t, a) => t + (a.action_type === tipo ? Number(a.value) || 0 : 0), 0);
}

export const conversasDe = (l: Linha | undefined): number => acao(l, "onsite_conversion.messaging_conversation_started_7d");

export const cliquesNoLinkDe = (l: Linha | undefined): number => Number(l?.inline_link_clicks) || acao(l, "link_click");

/** Quanto custou cada um, em reais. null = não houve nenhum (ou o gasto não chegou). */
export function custoDeCada(gastoReais: number | null, quantos: number | null | undefined): number | null {
  return gastoReais !== null && quantos ? gastoReais / quantos : null;
}
